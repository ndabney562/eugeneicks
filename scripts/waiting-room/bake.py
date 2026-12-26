"""Bake step for the Waiting Room art. Run:
  blender -b --factory-startup -P scripts/waiting-room/bake.py -- <polyhaven dir> <work dir>
Reads the CC0 Poly Haven glTF files, bakes occlusion into each model's vertices and one lightmap for the
room shell (placement comes from src/fps/waitingRoomLayout.json), and writes raw arrays for pack.mjs.
Each lightmap surface is saved as it finishes; a rerun with the same layout and script picks up from there."""
import bpy, bmesh, hashlib, json, math, os, shutil, sys
import numpy as np

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
HERE = os.path.dirname(os.path.abspath(__file__))
L = json.load(open(os.path.join(HERE, '../../src/fps/waitingRoomLayout.json')))
os.makedirs(OUT, exist_ok=True)
MODELS = list(L['props']) + ['propane_tank']
DROP_MATERIALS = ('glass', 'paper')

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.samples = 256
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    if os.environ.get('CPU'):
        raise RuntimeError('asked for')
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    S.cycles.device = 'GPU'
except Exception as e:
    print('CPU bake', e)
world = bpy.data.worlds.new('w')
S.world = world
world.light_settings.distance = 0.9


def diffuse(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    o = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    b = m.node_tree.nodes.new('ShaderNodeBsdfDiffuse')
    b.inputs['Color'].default_value = (*rgb, 1)
    m.node_tree.links.new(b.outputs[0], o.inputs['Surface'])
    return m


def select(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/models/{name}/{name}_1k.gltf')
    new = [o for o in bpy.data.objects if o not in before]
    keep = []
    for o in new:
        if o.type != 'MESH':
            continue
        if any('rust' in s.material.name for s in o.material_slots if s.material):
            print('drop', name, o.name, [s.material.name for s in o.material_slots])
            continue
        keep.append(o)
    spare = [o.name for o in new if o not in keep]
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep:
        o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(keep) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for s in spare:
        bpy.data.objects.remove(bpy.data.objects[s])
    ob.name = name
    co = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    if name != 'wall_clock':
        shift = np.array([0, 0, co[:, 2].min()])
        ob.data.vertices.foreach_set('co', (co - shift).ravel())
    return ob


obs = {n: load(n) for n in MODELS}
# The room hangs its extinguishers on wall brackets, so the scan's floor stand must not shade the lightmap
# (waitingRoomArt.ts strips the same faces). Vertex AO is still baked with it when the models are redone.
if os.environ.get('ROOM_ONLY'):
    me = obs['korean_fire_extinguisher_01'].data
    bm = bmesh.new()
    bm.from_mesh(me)
    stand = [f for f in bm.faces if all(v.co.z < 0.16 for v in f.verts) and max(math.hypot(v.co.x, -v.co.y - 0.03) for v in f.verts) > 0.11]
    print('stand faces', len(stand), 'of', len(bm.faces))
    bmesh.ops.delete(bm, geom=stand, context='FACES')
    bm.to_mesh(me)
    bm.free()
bpy.ops.mesh.primitive_plane_add(size=6)
ground = bpy.context.object
ground.data.materials.append(diffuse('ground', (0.6, 0.6, 0.6)))

# ROOM_ONLY=1 redoes just the lightmap, for a change of lamps or layout
for n, ob in ({} if os.environ.get('ROOM_ONLY') else obs).items():
    for o in obs.values():
        o.hide_render = o is not ob
    ground.hide_render = n == 'wall_clock'
    me = ob.data
    attr = me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = attr
    select(ob)
    S.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    ao = np.empty(len(me.vertices) * 4)
    attr.data.foreach_get('color', ao)
    ao = ao.reshape(-1, 4)[:, 0]
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tl)
    tm = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', tm)
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    nr = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    v = lv[tl]
    # Blender is z-up; the game is y-up
    rows = np.column_stack([co[v][:, [0, 2, 1]] * [1, 1, -1], nr[tl][:, [0, 2, 1]] * [1, 1, -1], uv[tl][:, 0], 1 - uv[tl][:, 1], ao[v]])
    mats = [s.material.name for s in ob.material_slots]
    for mi, mname in enumerate(mats):
        if any(k in mname for k in DROP_MATERIALS):
            continue
        part = rows[np.repeat(tm == mi, 3)].astype(np.float32)
        if len(part):
            part.tofile(f'{OUT}/{n}@{mname}.f32')
            print('PART', n, mname, len(part) // 3, 'ao', part[:, 8].min().round(2), part[:, 8].mean().round(2))
for o in obs.values():
    o.hide_render = True
bpy.data.objects.remove(ground)

# ---- Lightmap for the shell ----
R = L['room']
H = R['height']
# Baked finer than the layout's own units so chair legs keep their contact shadows
FINE = 1.5
AW, AH = (int(v * FINE) for v in L['atlas']['size'])
img = bpy.data.images.new('lm', AW, AH, float_buffer=True, alpha=False)
img.colorspace_settings.name = 'Non-Color'


def bakeable(mat):
    t = mat.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = img
    mat.node_tree.nodes.active = t
    return mat


MAT = {
    'floor': bakeable(diffuse('floor', (0.50, 0.47, 0.42))),
    'wall': bakeable(diffuse('wall', (0.66, 0.62, 0.54))),
    'ceiling': bakeable(diffuse('ceiling', (0.72, 0.71, 0.68))),
}
shell = []


def quad(rect, mat, corners):
    """corners: game-space (x, y, z) for uv (0,0) (1,0) (1,1) (0,1), v pointing up in the texture"""
    x, y, w, h = (v * FINE for v in L['atlas'][rect])
    me = bpy.data.meshes.new(rect)
    me.from_pydata([(a, -c, b) for a, b, c in corners], [], [(0, 1, 2, 3)])
    layer = me.uv_layers.new()
    u0, u1, v1, v0 = x / AW, (x + w) / AW, 1 - y / AH, 1 - (y + h) / AH
    for i, c in enumerate([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
        layer.data[i].uv = c
    me.materials.append(MAT[mat])
    ob = bpy.data.objects.new(rect, me)
    S.collection.objects.link(ob)
    shell.append(ob)


W, E, N, SO = R['west'], R['east'], R['north'], R['south']
ex, ez = L['elevator']['x0'], L['elevator']['z0']
quad('floor', 'floor', [(W, 0, SO), (E, 0, SO), (E, 0, N), (W, 0, N)])
quad('ceiling', 'ceiling', [(W, H, N), (E, H, N), (E, H, SO), (W, H, SO)])
quad('north', 'wall', [(W, 0, N), (E, 0, N), (E, H, N), (W, H, N)])
quad('south', 'wall', [(E, 0, SO), (W, 0, SO), (W, H, SO), (E, H, SO)])
quad('west', 'wall', [(W, 0, SO), (W, 0, N), (W, H, N), (W, H, SO)])
quad('east', 'wall', [(E, 0, N), (E, 0, SO), (E, H, SO), (E, H, N)])
quad('elevWest', 'wall', [(ex, 0, ez), (ex, 0, SO), (ex, H, SO), (ex, H, ez)])
quad('elevNorth', 'wall', [(E, 0, ez), (ex, 0, ez), (ex, H, ez), (E, H, ez)])

for n, places in L['props'].items():
    for (x, y, z, rot, sc) in places:
        o = bpy.data.objects.new(n + '_i', obs[n].data)
        o.location = (x, -z, y)
        o.rotation_euler = (0, 0, rot)
        o.scale = (sc,) * 3
        S.collection.objects.link(o)
box = diffuse('box', (0.2, 0.2, 0.2))
for (x, y, z, w, h, d) in L['occluders']:
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y), scale=(w, d, h))
    bpy.context.object.data.materials.append(box)
T = L['troffers']
for (x, z), level in zip(T['at'], T['level']):
    ld = bpy.data.lights.new('t', 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y = T['w'], T['d']
    ld.energy = 62 * level
    ld.color = (1.0, 0.95, 0.87)
    lo = bpy.data.objects.new('t', ld)
    lo.location = (x, -z, H - 0.02)
    S.collection.objects.link(lo)

# Cool light spilling in from the hallway and the street, against the warm ceiling panels
for spill in L['spill']:
    ld = bpy.data.lights.new('spill', 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y = spill['size']
    ld.energy = spill['energy']
    ld.color = spill['color']
    lo = bpy.data.objects.new('spill', ld)
    x, y, z = spill['at']
    lo.location = (x, -z, y)
    lo.rotation_euler = (-math.pi / 2 if spill['toward'] == 'south' else math.pi / 2, 0, 0)
    S.collection.objects.link(lo)

S.cycles.samples = 256
S.cycles.max_bounces = 6
S.cycles.diffuse_bounces = 5
S.render.bake.target = 'IMAGE_TEXTURES'
S.render.bake.margin = 3
S.render.bake.use_pass_direct = True
S.render.bake.use_pass_indirect = True
S.render.bake.use_pass_color = False
S.render.bake.use_clear = True
key = hashlib.sha1(json.dumps(L, sort_keys=True).encode() + open(os.path.abspath(__file__), 'rb').read()).hexdigest()[:10]
px = np.zeros((AH, AW, 3), np.float32)
for ob in shell:
    x, y, w, h = (int(v * FINE) for v in L['atlas'][ob.name])
    spot = (slice(max(0, y - 3), y + h + 4), slice(max(0, x - 3), x + w + 4))
    done = f'{OUT}/lm-{key}-{ob.name}.npy'
    if os.path.exists(done):
        px[spot] = np.load(done)
        print('KEPT', ob.name, flush=True)
        continue
    if shutil.disk_usage(OUT).free < 10e9:
        raise SystemExit('less than 10 GB free: stopped, finished surfaces are saved')
    select(ob)
    bpy.ops.object.bake(type='DIFFUSE')
    full = np.empty(AW * AH * 4, np.float32)
    img.pixels.foreach_get(full)
    px[spot] = full.reshape(AH, AW, 4)[::-1, :, :3][spot]
    np.save(done[:-4] + '.tmp.npy', px[spot])
    os.replace(done[:-4] + '.tmp.npy', done)
    print('BAKED', ob.name, flush=True)
np.ascontiguousarray(px).tofile(f'{OUT}/lightmap.f32')
print('LM', px.max(), px.mean(), np.percentile(px, 99))
