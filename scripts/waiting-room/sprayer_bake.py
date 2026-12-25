"""Second half of sprayer.py (run by it): light copies, one atlas, baked maps, and the .f32 parts pack.mjs reads."""
# Light copies. The sleeve starts from the sim's own grid; it is stripped of its last hidden stretch.
LOW = {'glove': 5200, 'arm': 160, 'sleeve': 3600, 'bottle': 1100, 'label': 420, 'collar': 420, 'shroud': 900, 'nozzle': 520, 'trigger': 620, 'rod': 60}
SMALL = ('collar', 'nozzle', 'trigger', 'rod')
LABEL_BOX = (0.0, 0.0, 0.70, 0.245)      # u, v, width, height
SMALL_BOX = (0.71, 0.0, 0.29, 0.245)
MAIN_BOX = (0.0, 0.25, 1.0, 0.75)
high = {o.name: o for o in HIGH}
low = {}


def only(obs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or obs[0]


for name, target in LOW.items():
    src = sleeve_low_src if name == 'sleeve' else high[name]
    o = src.copy()
    o.data = src.data.copy()
    o.name = name + '_low'
    SC.collection.objects.link(o)
    tris = sum(len(f.vertices) - 2 for f in o.data.polygons)
    if name != 'label':
        apply_mod(o, 'DECIMATE', ratio=min(1, target / tris), use_collapse_triangulate=True)
        for layer in list(o.data.uv_layers):
            o.data.uv_layers.remove(layer)
        o.data.uv_layers.new(name='UVMap')
    low[name] = o
    print('LOW', name, len(o.data.polygons))
bpy.data.objects.remove(sleeve_low_src)


def place(ob, box, aspect=1.0):
    for d_ in ob.data.uv_layers[0].data:
        d_.uv = (box[0] + d_.uv[0] * box[2], box[1] + d_.uv[1] * box[3])


def unwrap(names, box, margin):
    obs = [low[n] for n in names]
    only(obs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.002, area_weight=0.3)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    # The glove and the head fill the frame; the far end of the sleeve and the bottle's back do not
    gain = {'glove': 1.25, 'shroud': 1.25, 'sleeve': 0.72, 'arm': 0.5}
    for n in names:
        g = gain.get(n, 1.0)
        for d_ in low[n].data.uv_layers[0].data:
            d_.uv = (d_.uv[0] * g * box[3] / box[2], d_.uv[1] * g)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=False, margin_method='FRACTION', margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs:
        place(o, box)


unwrap([n for n in LOW if n not in SMALL and n != 'label'], MAIN_BOX, 0.0035)
unwrap(SMALL, SMALL_BOX, 0.008)
place(low['label'], LABEL_BOX)

images = {}
target_mat = bpy.data.materials.new('target')
target_mat.use_nodes = True
tnode = target_mat.node_tree.nodes.new('ShaderNodeTexImage')
target_mat.node_tree.nodes.active = tnode
for o in low.values():
    o.data.materials.clear()
    o.data.materials.append(target_mat)
    o.hide_render = True
w = bpy.data.worlds.new('w'); SC.world = w
w.light_settings.distance = 0.07
bk = SC.render.bake
bk.use_selected_to_active = True
bk.use_clear = False
bk.margin = 6
bk.normal_space = 'OBJECT'
bk.normal_r, bk.normal_g, bk.normal_b = 'POS_X', 'POS_Z', 'NEG_Y'  # game axes
for kind, samples in (('col', 4), ('orm', 4), ('normal', 4), ('ao', 96)):
    im = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    images[kind] = im
    tnode.image = im
    SC.cycles.samples = samples
    if kind in ('col', 'orm'):
        output({'col': 'col', 'orm': 'orm'}[kind])
    else:
        output('lit')
    for name, o in low.items():
        for h in HIGH:
            h.hide_render = kind != 'ao' and h.name != name
        o.hide_render = False
        only([high[name], o], o)
        bk.cage_extrusion = 0.0045 if name in ('glove', 'sleeve') else 0.0022
        bk.max_ray_distance = 0.012 if name in ('glove', 'sleeve') else 0.006
        bpy.ops.object.bake(type={'col': 'EMIT', 'orm': 'EMIT', 'normal': 'NORMAL', 'ao': 'AO'}[kind])
        o.hide_render = True
    px = np.empty(SIZE * SIZE * 4, np.float32)
    im.pixels.foreach_get(px)
    np.ascontiguousarray(px.reshape(SIZE, SIZE, 4)[::-1, :, :3]).tofile(f'{OUT}/sprayer-{kind}.raw')
    print('BAKED', kind)

GROUPS = {'sprayer_hand': ['glove', 'arm'], 'sprayer_body': ['bottle', 'label', 'collar', 'shroud', 'nozzle', 'rod'], 'sprayer_trigger': ['trigger'], 'sprayer_sleeve': ['sleeve']}
for part, names in GROUPS.items():
    rows = []
    for name in names:
        me = low[name].data
        me.calc_loop_triangles()
        idx = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', idx)
        lvi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lvi)
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        p, n = coords(low[name]), normals(low[name])
        vi = lvi[idx]
        rows.append(np.column_stack([p[vi], n[vi], uv[idx, 0], 1 - uv[idx, 1], np.ones(len(idx))]).astype(np.float32))
    np.concatenate(rows).tofile(f'{OUT}/sprayer@{part}.f32')
    print('PART', part, sum(len(r) for r in rows) // 3)
