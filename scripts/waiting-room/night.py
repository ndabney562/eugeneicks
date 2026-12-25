"""The view outside the Waiting Room's west windows: a wet car park at night. Run:
  blender -b --factory-startup -P scripts/waiting-room/night.py -- <work dir>
Writes <work dir>/night.png, which textures.py turns into public/assets/waiting-room/night.webp."""
import bpy, math, os, random, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1]
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
SC.render.engine = 'CYCLES'
try:
    if os.environ.get('CPU'):
        raise RuntimeError('asked for')
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    SC.cycles.device = 'GPU'
except Exception as e:
    print('CPU', e)


def mat(name, colour, rough=0.6, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if glow:
        b.inputs['Emission Color'].default_value = (*colour, 1)
        b.inputs['Emission Strength'].default_value = glow
    return m


def box(size, at, m, bevel=0.0, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=(0, 0, rot))
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments = bevel, 4
        for f in o.data.polygons:
            f.use_smooth = True
    o.data.materials.append(m)
    return o


# Wet asphalt: puddles where the noise dips
ground = mat('asphalt', (0.025, 0.025, 0.028), 0.5)
nt = ground.node_tree
b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
noise = nt.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 0.55
noise.inputs['Detail'].default_value = 5
coord = nt.nodes.new('ShaderNodeNewGeometry')
nt.links.new(coord.outputs['Position'], noise.inputs['Vector'])
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.44, 0.58
ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.05, 0.05, 0.05, 1), (0.55, 0.55, 0.55, 1)
nt.links.new(noise.outputs[0], ramp.inputs[0])
nt.links.new(ramp.outputs[0], b.inputs['Roughness'])
fine = nt.nodes.new('ShaderNodeTexNoise')
fine.inputs['Scale'].default_value = 60
nt.links.new(coord.outputs['Position'], fine.inputs['Vector'])
bump = nt.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.25
bump.inputs['Distance'].default_value = 0.02
nt.links.new(fine.outputs[0], bump.inputs['Height'])
nt.links.new(bump.outputs[0], b.inputs['Normal'])
box((90, 90, 0.1), (0, 30, -0.05), ground)
paint = mat('paint', (0.45, 0.43, 0.36), 0.6)
for i in range(-5, 6):
    box((0.1, 4.6, 0.01), (i * 2.7 + 0.6, 10.5, 0.006), paint)
box((30, 0.35, 0.16), (0, 13.4, 0.08), mat('kerb', (0.3, 0.3, 0.28), 0.8), 0.02)

# Cars, nose in
glass = mat('glass', (0.01, 0.012, 0.015), 0.06)
tyre = mat('tyre', (0.01, 0.01, 0.01), 0.8)
tail = mat('tail', (1, 0.03, 0.012), 0.3, glow=5)
plate = mat('plate', (0.6, 0.6, 0.55), 0.5)


lens = mat('lens', (0.25, 0.004, 0.003), 0.08, glow=0.12)
clear = mat('clear', (0.5, 0.5, 0.48), 0.1)
trim = mat('trim', (0.012, 0.012, 0.013), 0.55)
chrome = mat('chrome', (0.6, 0.6, 0.6), 0.15, 1.0)


def loft(x, sections, mats, pick):
    """Skin over half profiles [(half width, z), ...] set along y; `pick(section, strip)` names the material."""
    pts, faces, slots = [], [], []
    n = len(sections[0][1])
    ring = 2 * n - 1
    for y, prof in sections:
        pts += [(-w, y, z) for w, z in prof] + [(w, y, z) for w, z in reversed(prof[:-1])]
    for i in range(len(sections) - 1):
        for j in range(ring - 1):
            k = i * ring + j
            faces.append((k, k + 1, k + ring + 1, k + ring))
            slots.append(pick(i, min(j, ring - 2 - j)))
    for i, s in ((0, 0), (len(sections) - 1, len(sections) - 2)):
        faces.append([i * ring + j for j in range(ring)][::1 if i else -1])
        slots.append(pick(s, 0))
    me = bpy.data.meshes.new('loft')
    me.from_pydata(pts, [], faces)
    for m in mats:
        me.materials.append(m)
    for f, s in zip(me.polygons, slots):
        f.material_index, f.use_smooth = s, True
    o = bpy.data.objects.new('loft', me)
    o.location.x = x
    SC.collection.objects.link(o)
    for kind in ('BEVEL', 'SUBSURF'):
        mod = o.modifiers.new(kind, kind)
        if kind == 'BEVEL':
            mod.width, mod.segments, mod.limit_method, mod.angle_limit = 0.03, 2, 'ANGLE', 0.5
        else:
            mod.levels = mod.render_levels = 2
    return o


def car(x, y, colour, tall=0.0):
    paint_ = mat('car', colour, 0.16, 0.35)
    belt, roof = 0.93 + tall * 0.25, 1.43 + tall * 0.6
    body = []
    for dy, w, low, top in ((-2.2, 0.8, 0.42, -0.1), (-2.12, 0.87, 0.3, -0.03), (-1.7, 0.9, 0.22, 0), (0, 0.91, 0.2, 0.0), (1.5, 0.89, 0.22, -0.06), (2.1, 0.8, 0.3, -0.2)):
        z = belt + top
        body.append((y + dy, [(w * 0.9, low), (w * 0.99, low + 0.1), (w, low + (z - low) * 0.55), (w * 0.985, z - 0.09), (w * 0.9, z), (0.0, z + 0.03)]))
    loft(x, body, [paint_], lambda i, j: 0)
    back = -2.02 if tall else -1.75
    cab = []
    for dy, h, w in ((back, 0.0, 0.8), (back + (0.28 if tall else 0.72), 0.94, 0.8), (0.35, 1.0, 0.8), (1.35, 0.0, 0.78)):
        z = belt - 0.03 + (roof - belt) * h
        cab.append((y + dy, [(w, belt - 0.04), (w * (1 - 0.1 * h), belt + (z - belt) * 0.5), (w * (1 - 0.2 * h), z - 0.05 * h), (w * (1 - 0.3 * h), z), (0.0, z + 0.03 * h)]))
    # Glass sides and back light between painted pillars and roof
    loft(x, cab, [paint_, glass], lambda i, j: (1 if j == 3 else 0) if i != 1 else (1 if j < 2 else 0))
    zl = 0.72 + tall * 0.42
    for sx in (-1, 1):
        box((0.36, 0.1, 0.17 + tall * 0.2), (x + sx * 0.66, y - 2.15, zl), lens, 0.035)
        box((0.26, 0.02, 0.035), (x + sx * 0.67, y - 2.205, zl + 0.04), tail, 0.008)
        box((0.09, 0.02, 0.05), (x + sx * 0.53, y - 2.203, zl - 0.045), clear, 0.01)
        box((0.16, 0.1, 0.12), (x + sx * 1.0, y + 0.75, belt + 0.06), paint_, 0.03)
        box((0.05, 0.02, 0.03), (x + sx * 0.55, y - 2.24, 0.42), lens, 0.004)
        for sy in (-1.35, 1.35):
            for r, d, m in ((0.33, 0.24, tyre), (0.21, 0.25, chrome), (0.39, 0.225, trim)):
                bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, vertices=40, location=(x + sx * (0.8 if m is not trim else 0.79), y + sy, 0.33), rotation=(0, math.pi / 2, 0))
                bpy.context.object.data.materials.append(m)
    # Bumper, plate recess and its lamp, boot badge, screen wiper, exhaust
    box((1.62, 0.14, 0.2), (x, y - 2.17, 0.42), trim, 0.05)
    box((0.62, 0.03, 0.2), (x, y - 2.2, zl - 0.02), trim, 0.02)
    box((0.42, 0.02, 0.13), (x, y - 2.225, zl - 0.03), plate, 0.006)
    box((0.2, 0.02, 0.012), (x, y - 2.23, zl + 0.05), mat('platelamp', (1, 0.85, 0.6), glow=3), 0.0)
    box((0.12, 0.015, 0.05), (x, y - 2.2, zl + 0.15), chrome, 0.01)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.035, depth=0.16, location=(x + 0.5, y - 2.2, 0.27), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.data.materials.append(chrome)


car(-0.75, 10.9, (0.16, 0.17, 0.19))
car(2.0, 11.2, (0.2, 0.02, 0.018), 0.55)
car(-6.2, 11.0, (0.4, 0.4, 0.38))

# The block across the road, a few rooms still lit
wall = mat('brick', (0.09, 0.055, 0.045), 0.9)
box((26, 8, 9.5), (-7, 33, 4.75), wall)
box((14, 8, 6.4), (15, 35, 3.2), mat('render', (0.12, 0.12, 0.12), 0.9))
lit = [mat('lit', (1, 0.62, 0.3), glow=2.2), mat('tele', (0.45, 0.6, 1), glow=0.9), mat('dim', (0.9, 0.55, 0.3), glow=0.5)]
off = mat('off', (0.01, 0.012, 0.018), 0.08)
for fl in range(3):
    for i in range(9):
        r = random.random()
        box((1.1, 0.08, 1.5), (-18 + i * 2.5, 28.97, 1.9 + fl * 2.9), lit[0] if r > 0.86 else lit[1] if r > 0.8 else lit[2] if r > 0.66 else off)

# Trees: a trunk and a scatter of leaf clumps
bark, leaf = mat('bark', (0.05, 0.035, 0.025), 0.9), mat('leaf', (0.022, 0.035, 0.015), 0.7)
for tx, ty, h in ((-4.2, 16.5, 5.5), (5.4, 17.5, 6.5), (9.5, 16, 5)):
    bpy.ops.mesh.primitive_cone_add(radius1=0.16, radius2=0.07, depth=h, location=(tx, ty, h / 2))
    bpy.context.object.data.materials.append(bark)
    pts = []
    faces = []
    for _ in range(2600):
        u = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 0.8)))
        c = Vector((tx, ty, h)) + u.normalized() * (random.random() ** 0.45) * 2.1
        a, d_ = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized() * 0.1, Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized() * 0.07
        k = len(pts)
        pts += [c - a, c + d_, c + a, c - d_]
        faces.append((k, k + 1, k + 2, k + 3))
    me = bpy.data.meshes.new('leaves')
    me.from_pydata(pts, [], faces)
    me.materials.append(leaf)
    SC.collection.objects.link(bpy.data.objects.new('leaves', me))

# Sodium lamps
steel = mat('steel', (0.2, 0.2, 0.2), 0.5, 0.8)
for lx, ly, power in ((1.1, 14.2, 900), (-9, 15, 700), (12, 22, 700)):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=5.4, location=(lx, ly, 2.7))
    bpy.context.object.data.materials.append(steel)
    box((0.09, 1.3, 0.07), (lx, ly - 0.6, 5.4), steel)
    box((0.26, 0.6, 0.1), (lx, ly - 1.1, 5.36), steel, 0.03)
    box((0.2, 0.5, 0.03), (lx, ly - 1.1, 5.3), mat('sodium', (1, 0.55, 0.2), glow=60))
    l = bpy.data.lights.new('s', 'SPOT')
    l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = power, (1, 0.6, 0.28), 2.5, 0.6, 0.12
    o = bpy.data.objects.new('s', l)
    o.location = (lx, ly - 1.1, 5.25)
    SC.collection.objects.link(o)

# Night sky glow and mist
w = bpy.data.worlds.new('w')
SC.world = w
w.use_nodes = True
next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.02, 0.027, 0.045, 1)
fog = bpy.data.materials.new('fog')
fog.use_nodes = True
fog.node_tree.nodes.clear()
vol = fog.node_tree.nodes.new('ShaderNodeVolumeScatter')
vol.inputs['Density'].default_value = 0.022
vol.inputs['Anisotropy'].default_value = 0.35
end = fog.node_tree.nodes.new('ShaderNodeOutputMaterial')
fog.node_tree.links.new(vol.outputs[0], end.inputs['Volume'])
box((60, 50, 14), (0, 24.5, 6.9), fog)

cam = bpy.data.cameras.new('c')
cam.sensor_fit, cam.angle = 'VERTICAL', math.radians(43)
cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop = True, 9, 0.55
co = bpy.data.objects.new('c', cam)
SC.collection.objects.link(co)
co.location = (0, 0, 1.6)
co.rotation_euler = (Vector((0.2, 12, 2.0)) - co.location).to_track_quat('-Z', 'Y').to_euler()
SC.camera = co
SC.render.resolution_x, SC.render.resolution_y = 744, 1024
SC.cycles.samples, SC.cycles.use_denoising = 128, True
SC.view_settings.view_transform = 'AgX'
SC.view_settings.exposure = 0.6
SC.render.filepath = OUT + '/night.png'
bpy.ops.render.render(write_still=True)
