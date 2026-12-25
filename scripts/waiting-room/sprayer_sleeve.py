"""The coat sleeve, run by sprayer.py: a tube of cloth pushed up the arm so it folds."""
RING, ROWS = 84, 96
T0, T1, SLACK = 0.070, 0.33, 1.36
BIG = 10  # the solver is steadier on a sleeve ten times life size
d = S.ARM_DIR
wide = np.cross(d, V(0.75, 0.62, 0.0)); wide /= np.linalg.norm(wide)
thin = np.cross(wide, d)
verts, faces = [], []
rng = np.random.default_rng(3)
lump = rng.normal(size=(ROWS, RING))
for _ in range(10):
    lump = (lump + np.roll(lump, 1, 0) + np.roll(lump, 1, 1) + np.roll(lump, -1, 0) + np.roll(lump, -1, 1)) / 5
lump /= lump.std()
for i in range(ROWS):
    k = i / (ROWS - 1)
    along = T1 - (T1 - T0) * SLACK * (1 - k)
    r = 0.0415 + 0.024 * max(0, (along - T0) / (T1 - T0))
    for j in range(RING):
        a = 2 * math.pi * j / RING
        q = S.WRIST + d * along + (wide * math.cos(a) * 1.08 + thin * math.sin(a) * 0.92) * (r + 0.0011 * lump[i, j] * min(1, i / 9))
        verts.append((q[0] * BIG, -q[2] * BIG, q[1] * BIG))
for i in range(ROWS - 1):
    for j in range(RING):
        a, b = i * RING + j, i * RING + (j + 1) % RING
        faces.append((a, b, b + RING, a + RING))
me = bpy.data.meshes.new('sleeve')
me.from_pydata(verts, [], faces)
sleeve = bpy.data.objects.new('sleeve', me)
SC.collection.objects.link(sleeve)
sleeve.shape_key_add(name='Basis')
key = sleeve.shape_key_add(name='push')
rest = np.array(verts, np.float32)
push = d * (T1 - T0) * (SLACK - 1) * BIG  # the cuff slides up the arm, so the folds gather behind it
rowk = np.repeat(np.linspace(1, 0, ROWS), RING)
key.data.foreach_set('co', (rest + np.array([push[0], -push[2], push[1]]) * rowk[:, None]).ravel())
key.value = 0
key.keyframe_insert('value', frame=1)
key.value = 1
key.keyframe_insert('value', frame=45)
pins = sleeve.vertex_groups.new(name='pin')
for i, w in ((0, 1.0), (1, 1.0), (2, 1.0), (ROWS - 2, 1.0), (ROWS - 1, 1.0)):
    pins.add(list(range(i * RING, (i + 1) * RING)), w, 'REPLACE')
core = S.mesh('core', lambda q: S.forearm(q) - 0.0010, (0.03, -0.30, 0.05), (0.28, 0.03, 0.36), 0.003)
move(core, coords(core) * BIG)
core.modifiers.new('c', 'COLLISION')
core.collision.thickness_outer = 0.02
cl = sleeve.modifiers.new('cloth', 'CLOTH')
cs = cl.settings
cs.quality = 5
cs.mass = 0.15
cs.air_damping = 2
cs.tension_stiffness = 25
cs.compression_stiffness = 25
cs.shear_stiffness = 12
cs.bending_stiffness = 3.0
cs.vertex_group_mass = 'pin'
cs.effector_weights.gravity = 0.35
cl.collision_settings.use_self_collision = True
cl.collision_settings.self_distance_min = 0.012
cl.collision_settings.distance_min = 0.015
SC.frame_start, SC.frame_end = 1, 62
cl.point_cache.frame_end = 62
for f in range(1, 63):
    SC.frame_set(f)
dg = bpy.context.evaluated_depsgraph_get()
folded = bpy.data.meshes.new_from_object(sleeve.evaluated_get(dg))
bpy.data.objects.remove(sleeve)
bpy.data.objects.remove(core)
sleeve = bpy.data.objects.new('sleeve', folded)
SC.collection.objects.link(sleeve)
move(sleeve, coords(sleeve) / BIG)
for f in folded.polygons:
    f.use_smooth = True
tt = S.frame(coords(sleeve), S.WRIST, d)[0]
print('SLEEVE runs', tt.min(), tt.max(), 'rows', [round(float(x), 3) for x in tt.reshape(ROWS, RING).mean(1)[::12]])
