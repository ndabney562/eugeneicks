"""Bake step for the held sprayer. Run after label.py, before pack.mjs:
  blender -b --factory-startup -P scripts/waiting-room/sprayer.py -- <work dir> [preview]
Models the parts (sprayer_shapes.py), folds the sleeve with a cloth sim, paints wear per vertex, unwraps a
light copy and bakes colour, normal and occlusion/roughness/metal into one atlas."""
import bpy, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sprayer_shapes as S
from sprayer_shapes import V, noise

OUT = sys.argv[sys.argv.index('--') + 1]
SIZE = 1024
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
SC.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    SC.cycles.device = 'GPU'
except Exception as e:
    print('CPU', e)


def coords(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('co', a)
    a = a.reshape(-1, 3)
    return np.column_stack([a[:, 0], a[:, 2], -a[:, 1]])


def normals(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('normal', a)
    a = a.reshape(-1, 3)
    return np.column_stack([a[:, 0], a[:, 2], -a[:, 1]])


def move(ob, p):
    ob.data.vertices.foreach_set('co', np.column_stack([p[:, 0], -p[:, 2], p[:, 1]]).ravel())
    ob.data.update()


def edges(ob):
    e = np.empty(len(ob.data.edges) * 2, np.int32)
    ob.data.edges.foreach_get('vertices', e)
    return e.reshape(-1, 2)


def blur(ob, value, times):
    e = edges(ob)
    n = np.bincount(e.ravel(), minlength=len(value)).astype(np.float32)
    n = np.maximum(n, 1)
    shape = (-1,) + (1,) * (value.ndim - 1)
    for _ in range(times):
        acc = np.zeros_like(value)
        np.add.at(acc, e[:, 0], value[e[:, 1]])
        np.add.at(acc, e[:, 1], value[e[:, 0]])
        value = 0.5 * value + 0.5 * acc / n.reshape(shape)
    return value


def cavity(ob, times=3):
    """Positive on ridges, negative in creases; about -1..1."""
    p = coords(ob)
    c = ((p - blur(ob, p, times)) * normals(ob)).sum(1)
    c = blur(ob, c, 1)
    return np.clip(c / (np.percentile(np.abs(c), 97) + 1e-9), -1, 1)


def paint(ob, colour, rough, metal=0.0):
    n = len(ob.data.vertices)
    for name, data in (('col', colour), ('orm', np.column_stack([np.zeros(n), np.broadcast_to(rough, n), np.broadcast_to(metal, n)]))):
        a = ob.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.column_stack([np.clip(data, 0, 1), np.ones(n)]).astype(np.float32).ravel())


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    return a + (np.asarray(b, np.float32) - a) * t.reshape(-1, 1)


lin = lambda r, g, b: np.array([((c / 255 + 0.055) / 1.055) ** 2.4 for c in (r, g, b)], np.float32)

QUICK = 'sleeve' in sys.argv
# ---------------------------------------------------------------- glove
glove = S.mesh('glove', S.hand, (-0.035, -0.115, -0.085), (0.145, 0.03, 0.150), 0.002 if QUICK else 0.0007)
p, n = coords(glove), normals(glove)
lift = np.zeros(len(p), np.float32)
stretch = np.zeros(len(p), np.float32)
for fi, (name, (joints, radii)) in enumerate(S.FINGERS.items()):
    for i in range(0, len(joints) - 1):
        j = joints[i]
        before = joints[i] - (joints[i - 1] if i else S.WRIST)
        after = joints[i + 1] - joints[i]
        axis = before / np.linalg.norm(before) + after / np.linalg.norm(after)
        axis /= np.linalg.norm(axis)
        inside = after / np.linalg.norm(after) - before / np.linalg.norm(before)
        inside /= np.linalg.norm(inside) + 1e-6
        q = p - j
        s = q @ axis
        r = radii[i]
        near = np.exp(-(np.linalg.norm(q, axis=1) / (r * 1.75)) ** 2)
        side = n @ inside  # +1 in the crook, -1 over the knuckle
        wob = noise(p, 0.016, 40 + fi * 5 + i) * 0.0022
        # Bunched film in the crook and round the sides; over the knuckle it is pulled tight
        fold = np.abs(np.sin((s + wob) * math.pi / 0.0040)) ** 0.7 - 0.6
        lift += 0.00075 * near * smooth(-0.55, 0.35, side) * fold * (0.7 + 0.5 * noise(p, 0.012, 90 + fi))
        fine = np.abs(np.sin((s + wob * 1.6) * math.pi / 0.0026)) - 0.6
        lift += 0.00022 * near * smooth(0.1, -0.6, side) * fine
        stretch += near * smooth(0.0, -0.8, side)
# Slack film between knuckles and wrist: long shallow pulls fanning from the web of the thumb
web = V(0.030, 0.0, 0.020)
q = p - web
ang = np.arctan2(q[:, 1], q[:, 2]) + 0.5 * noise(p, 0.05, 7)
dist = np.linalg.norm(q, axis=1)
pulls = (np.abs(np.sin(ang * 8.5)) ** 0.6 - 0.65) * np.exp(-((dist - 0.026) / 0.016) ** 2)
lift += 0.00016 * pulls
back = p @ S.HAND_AXIS
ridged = lambda scale, seed: 1 - 2 * np.abs(noise(p, scale, seed, 2))
on_palm = smooth(0.0, 0.035, np.linalg.norm(p - S.FINGERS['middle'][0][0], axis=1)) * smooth(0.0, 0.02, dist)
lift += 0.00034 * on_palm * ridged(0.030, 11)
t, u, v = S.frame(p, S.WRIST, S.ARM_DIR)
# Crumple where the wrist bends
bend = np.exp(-((t + 0.004) / 0.017) ** 2)
lift += 0.0011 * bend * (np.abs(np.sin((t + 0.0035 * noise(p, 0.03, 23)) * math.pi / 0.0075)) ** 0.7 - 0.6)
lift = blur(glove, lift, 1)
move(glove, p + n * lift[:, None])
c = cavity(glove, 5)
base = np.tile(lin(92, 124, 178), (len(p), 1))
base = mix(base, lin(126, 150, 190), 0.55 * np.clip(stretch, 0, 1))           # film thins over the knuckles
base = mix(base, lin(66, 94, 150), 0.55 * np.clip(-c, 0, 1))                    # doubled in the creases
base = mix(base, lin(140, 160, 196), 0.35 * np.clip(c, 0, 1))
base = mix(base, base * 0.86, smooth(0.0, 0.9, noise(p, 0.035, 50)))
grime = smooth(0.35, 0.95, noise(p, 0.02, 61, 4)) * 0.5
base = mix(base, lin(96, 100, 104), 0.34 * grime)
tips = np.maximum.reduce([np.exp(-(np.linalg.norm(p - f[0][-1], axis=1) / 0.011) ** 2) for f in S.FINGERS.values()])
base = mix(base, lin(104, 112, 128), 0.32 * tips * (0.6 + 0.4 * noise(p, 0.004, 77)))
paint(glove, base, 0.46 + 0.10 * noise(p, 0.012, 71) - 0.06 * np.clip(stretch, 0, 1) + 0.12 * tips + 0.1 * grime)

# ---------------------------------------------------------------- forearm (a strip of skin shows above the glove)
arm = S.mesh('arm', lambda q: S.smax(S.forearm(q), 0.026 - S.frame(q, S.WRIST, S.ARM_DIR)[0], 0.002), (0.05, -0.20, 0.07), (0.23, 0.02, 0.25), 0.0012)
p = coords(arm)
skin = np.tile(lin(190, 142, 116), (len(p), 1))
skin = mix(skin, lin(168, 112, 92), smooth(-0.2, 1, noise(p, 0.02, 5, 4)) * 0.5)
paint(arm, skin, 0.55)

# ---------------------------------------------------------------- sleeve
exec(open(os.path.join(HERE, 'sprayer_sleeve.py')).read())


def apply_mod(ob, kind, **kw):
    m = ob.modifiers.new('m', kind)
    for k, val in kw.items():
        setattr(m, k, val)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)


p, n = coords(sleeve), normals(sleeve)
if ((p - S.WRIST - S.frame(p, S.WRIST, d)[0][:, None] * d) * n).sum(1).mean() < 0:
    sleeve.data.flip_normals()  # the bake reads light on the outside of the cloth
sleeve_low_src = sleeve.copy(); sleeve_low_src.data = sleeve.data.copy(); SC.collection.objects.link(sleeve_low_src)
apply_mod(sleeve, 'SUBSURF', levels=2, render_levels=2)
p, n = coords(sleeve), normals(sleeve)
t, u, v = S.frame(p, S.WRIST, d)
out_sign = np.sign(((p - S.WRIST - t[:, None] * d) * n).sum(1).mean())
hem = t - T0
# Turned hem: two layers thick, a row of stitches pulling in, piped edge
puff = 0.0011 * smooth(0.0255, 0.0235, hem) - 0.0009 * np.exp(-((hem - 0.0225) / 0.0009) ** 2)
puff += 0.00012 * noise(p, 0.004, 15, 2)
move(sleeve, p + n * out_sign * puff[:, None])
c = cavity(sleeve, 6)
cloth = np.tile(lin(196, 199, 198), (len(p), 1))
cloth = mix(cloth, lin(160, 166, 170), 0.5 * np.clip(-c, 0, 1))
cloth = mix(cloth, lin(214, 214, 209), 0.4 * np.clip(c, 0, 1))
cloth = mix(cloth, lin(160, 152, 132), 0.45 * smooth(0.02, 0.0, hem) * smooth(-0.3, 0.7, noise(p, 0.018, 81, 4)))
cloth = mix(cloth, lin(128, 150, 156), 0.35 * smooth(0.55, 0.85, noise(p, 0.05, 88, 4)))
ang = np.arctan2(v, u)
stitch = np.exp(-((hem - 0.0225) / 0.0006) ** 2) * (np.sin(ang * 95) > -0.3)
cloth = mix(cloth, lin(120, 124, 128), 0.55 * stitch)
paint(sleeve, cloth, 0.88)

# ---------------------------------------------------------------- bottle and head
bottle = S.mesh('bottle', S.bottle, (-0.039, -0.193, -0.039), (0.039, 0.007, 0.039), 0.0006)
p = coords(bottle)
dent = -0.0006 * smooth(0.3, 1, noise(p, 0.07, 3, 2)) * smooth(-0.10, -0.085, p[:, 1]) - 0.0002 * smooth(0.2, 0.9, noise(p, 0.03, 8))
move(bottle, p + normals(bottle) * (dent)[:, None])
y = p[:, 1]
level = -0.0640 + 0.0006 * noise(p, 0.03, 2)
wet = smooth(level + 0.0006, level - 0.0006, y)
hdpe = np.tile(lin(205, 208, 204), (len(p), 1))
hdpe = mix(hdpe, lin(150, 176, 186), wet * (0.72 + 0.28 * smooth(-0.19, -0.07, y)))
hdpe = mix(hdpe, lin(112, 140, 152), 0.8 * np.exp(-((y - level) / 0.0009) ** 2))        # meniscus
tube = np.exp(-((p[:, 0] + 0.004 + 0.05 * (y + 0.02)) / 0.0022) ** 2) * (p[:, 2] > 0)
hdpe = mix(hdpe, hdpe * 0.80, tube * 0.7)
scuff = smooth(0.45, 0.9, noise(p * V(1, 0.35, 1), 0.016, 12, 3))
hdpe = mix(hdpe, lin(176, 174, 164), 0.5 * scuff)
hdpe = mix(hdpe, lin(140, 134, 118), 0.55 * smooth(-0.176, -0.189, y) * (0.6 + 0.4 * noise(p, 0.01, 14)))
paint(bottle, hdpe, 0.38 + 0.16 * scuff)

collar = S.mesh('collar', S.collar, (-0.021, -0.006, -0.021), (0.021, 0.015, 0.021), 0.00035)
shroud = S.mesh('shroud', S.shroud, (-0.017, 0.008, -0.060), (0.017, 0.062, 0.032), 0.00045)
nozzle = S.mesh('nozzle', S.nozzle, (-0.013, 0.024, -0.076), (0.013, 0.052, -0.054), 0.00028)
trigger = S.mesh('trigger', S.trigger, (-0.0125, -0.044, -0.055), (0.0125, 0.034, -0.024), 0.00035)
rod = S.mesh('rod', S.pushrod, (-0.004, 0.012, -0.044), (0.004, 0.021, -0.014), 0.0003)


def plastic(ob, rgb, rough, seed, worn=1.0):
    q = coords(ob)
    k = cavity(ob, 4)
    col = np.tile(lin(*rgb), (len(q), 1))
    col = mix(col, col * 0.62, 0.7 * np.clip(-k, 0, 1))
    edge = np.clip(k, 0, 1) * smooth(-0.1, 0.7, noise(q, 0.008, seed, 3))
    pale = np.array(rgb) * 0.55 + 95
    col = mix(col, lin(*pale), 0.55 * worn * edge)
    scratch = smooth(0.75, 0.98, 1 - np.abs(noise(q * V(1.0, 1.0, 0.25), 0.010, seed + 3, 2)) * 6) * smooth(0.0, 0.7, noise(q, 0.03, seed + 5))
    col = mix(col, lin(*pale), 0.28 * worn * scratch)
    dirt = smooth(0.2, 0.9, noise(q, 0.02, seed + 9, 4))
    col = mix(col, lin(98, 96, 92), 0.10 * dirt)
    paint(ob, col, rough + 0.10 * dirt + 0.12 * scratch + 0.03 * noise(q, 0.003, seed + 1))


plastic(collar, (54, 58, 62), 0.50, 101)
plastic(shroud, (62, 68, 74), 0.44, 111)
plastic(nozzle, (168, 38, 30), 0.40, 121)
plastic(trigger, (168, 38, 30), 0.38, 131)
paint(rod, np.tile(lin(186, 186, 182), (len(rod.data.vertices), 1)), 0.3, 1.0)

# Label: a sheet of its own, wrapped to face the player
LABEL_R, LABEL_MID = 0.03505, math.atan2(0.80, -0.60)  # angle in (x, z) of the panel's centre
N, M = 96, 24
span = 1.83 * 0.1 / LABEL_R
lv, lf, luv = [], [], []
for i in range(M + 1):
    for j in range(N + 1):
        a = LABEL_MID + span * (0.5 - j / N)
        yy = -0.1675 + 0.064 * i / M
        peel = 0.0016 * math.exp(-((j - N) / 3.0) ** 2 - ((i - M) / 5.0) ** 2) + 0.0009 * math.exp(-(j / 2.5) ** 2 - (i / 4.0) ** 2)
        r = LABEL_R + peel
        lv.append((math.cos(a) * r, -math.sin(a) * r, yy))
        luv.append((j / N, i / M))
for i in range(M):
    for j in range(N):
        a = i * (N + 1) + j
        lf.append((a, a + 1, a + N + 2, a + N + 1))
me = bpy.data.meshes.new('label')
me.from_pydata(lv, [], lf)
uvl = me.uv_layers.new(name='UVMap')
for loop in me.loops:
    uvl.data[loop.index].uv = luv[loop.vertex_index]
for f in me.polygons:
    f.use_smooth = True
label = bpy.data.objects.new('label', me)
SC.collection.objects.link(label)
q = coords(label)
if ((q - q.mean(0)) * normals(label))[:, [0, 2]].sum() < 0:
    me.flip_normals()
paint(label, np.ones((len(q), 3)), 0.55 + 0.1 * noise(q, 0.02, 6))

HIGH = [glove, arm, sleeve, bottle, label, collar, shroud, nozzle, trigger, rod]
for o in HIGH:
    print('HIGH', o.name, len(o.data.polygons))


# ---------------------------------------------------------------- materials for baking
def attr_material(name, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    e = nt.nodes.new('ShaderNodeEmission')
    col = nt.nodes.new('ShaderNodeVertexColor'); col.layer_name = 'col'
    orm = nt.nodes.new('ShaderNodeVertexColor'); orm.layer_name = 'orm'
    src = col.outputs[0]
    if image:
        tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = image
        src = tx.outputs[0]
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(orm.outputs[0], sep.inputs[0])
    nt.links.new(src, b.inputs['Base Color'])
    nt.links.new(sep.outputs[1], b.inputs['Roughness'])
    nt.links.new(sep.outputs[2], b.inputs['Metallic'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    m['parts'] = [b.name, e.name, out.name]
    return m, dict(b=b, e=e, out=out, col=src, orm=orm.outputs[0], nt=nt)


mats = [attr_material('painted'), attr_material('label', bpy.data.images.load(OUT + '/label.png'))]
for o in HIGH:
    o.data.materials.clear()
    o.data.materials.append(mats[1 if o is label else 0][0])


def output(kind):
    for _, k in mats:
        if kind == 'lit':
            k['nt'].links.new(k['b'].outputs[0], k['out'].inputs['Surface'])
        else:
            k['nt'].links.new(k[kind], k['e'].inputs['Color'])
            k['nt'].links.new(k['e'].outputs[0], k['out'].inputs['Surface'])


from mathutils import Vector


def lights():
    w = bpy.data.worlds.new('w'); SC.world = w; w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.42, 0.39, 0.34, 1)
    for loc, e, s in (((-0.6, 0.3, 1.2), 14, 0.5), ((0.8, -0.2, 1.0), 7, 0.5)):
        l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.size = s
        o = bpy.data.objects.new('a', l); o.location = loc; SC.collection.objects.link(o)
        o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def shot(name, loc, tgt, fov, res):
    c = bpy.data.cameras.new('c'); c.sensor_fit = 'VERTICAL'; c.angle = math.radians(fov); c.clip_start = 0.01
    o = bpy.data.objects.new('c', c); SC.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); SC.camera = o
    SC.render.resolution_x, SC.render.resolution_y = res
    SC.render.filepath = f'{OUT}/{name}.png'
    bpy.ops.render.render(write_still=True)


if 'preview' in sys.argv:
    SC.cycles.samples, SC.cycles.use_denoising = 32, True
    sleeve_low_src.hide_render = True
    lights()
    shot('p_game', (-0.25, -0.62, 0.23), (0.02, 0, -0.06), 28, (900, 900))
    shot('p_left', (-0.30, 0.02, 0.06), (0.01, 0, -0.06), 42, (900, 900))
    shot('p_right', (0.38, -0.12, 0.16), (0.05, -0.04, -0.04), 34, (900, 900))
    shot('p_hand', (-0.12, -0.26, 0.16), (0.03, -0.01, -0.01), 34, (900, 900))
    sys.exit()

exec(open(os.path.join(HERE, 'sprayer_bake.py')).read())
