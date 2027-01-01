"""Shapes for the held sprayer: a trigger spray bottle, a nitrile-gloved right hand gripping it, and a
lab-coat sleeve. Everything is a signed distance field in metres, game axes (x right, y up, -z forward),
with the bottle's neck axis at the origin, meshed with Blender's bundled OpenVDB."""
import bpy, math
import numpy as np
import openvdb as vdb

V = lambda *a: np.array(a, np.float32)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def cone(p, a, b, ra, rb):
    """Capsule whose radius runs from ra to rb."""
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    d = p - a - t[:, None] * ab
    return np.sqrt((d * d).sum(1)) - (ra + (rb - ra) * t)


def ellipsoid(p, c, r, axes=None):
    q = p - c
    if axes is not None:
        q = q @ np.array(axes, np.float32).T
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def polygon(x, y, pts):
    """2D distance to a closed polygon."""
    pts = np.array(pts, np.float32)
    d = np.full(x.shape, 1e9, np.float32)
    s = np.ones(x.shape, np.float32)
    j = len(pts) - 1
    for i in range(len(pts)):
        e = pts[j] - pts[i]
        wx, wy = x - pts[i][0], y - pts[i][1]
        t = np.clip((wx * e[0] + wy * e[1]) / (e @ e), 0, 1)
        d = np.minimum(d, (wx - e[0] * t) ** 2 + (wy - e[1] * t) ** 2)
        c1, c2, c3 = y >= pts[i][1], y < pts[j][1], e[0] * wy > e[1] * wx
        flip = (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
        s = np.where(flip, -s, s)
        j = i
    return s * np.sqrt(d)


def extrude(d2, h, r):
    """Extrude a 2D distance by half-width h with rounded edges of radius r."""
    wx, wy = d2 + r, h + r
    return np.minimum(np.maximum(wx, wy), 0) + np.sqrt(np.maximum(wx, 0) ** 2 + np.maximum(wy, 0) ** 2) - r


def spline(points, per=14):
    """Closed Catmull-Rom through 2D points."""
    p = np.array(points, np.float32)
    out = []
    n = len(p)
    for i in range(n):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        for t in np.linspace(0, 1, per, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


# ---------------------------------------------------------------- hand
WRIST = V(0.070, -0.044, 0.078)
ARM_DIR = V(0.44, -0.40, 0.80)
ARM_DIR /= np.linalg.norm(ARM_DIR)
FINGERS = {
    # knuckle, middle joint, end joint, tip, radii
    'index': ([V(0.046, 0.004, -0.011), V(0.036, 0.004, -0.054), V(0.013, 0.000, -0.0625), V(-0.0085, -0.003, -0.0555)], [0.0108, 0.0092, 0.0082, 0.0072]),
    'middle': ([V(0.050, -0.0165, -0.010), V(0.0385, -0.0165, -0.0575), V(0.0125, -0.0195, -0.0665), V(-0.011, -0.0215, -0.0585)], [0.0110, 0.0094, 0.0084, 0.0074]),
    'ring': ([V(0.0495, -0.0365, -0.004), V(0.0415, -0.0375, -0.045), V(0.0175, -0.0395, -0.048), V(-0.0035, -0.0415, -0.0355)], [0.0105, 0.0090, 0.0080, 0.0071]),
    'pinky': ([V(0.0465, -0.0545, 0.005), V(0.0430, -0.0560, -0.0275), V(0.0265, -0.0575, -0.0385), V(0.0090, -0.0590, -0.0385)], [0.0094, 0.0078, 0.0070, 0.0063]),
    'thumb': ([V(0.037, -0.003, 0.0400), V(0.006, 0.0035, 0.0335), V(-0.0185, 0.0015, 0.0205)], [0.0118, 0.0100, 0.0084]),
}
CMC = V(0.057, -0.028, 0.060)
HAND_AXIS = V(0.046, -0.02, -0.01) - WRIST
HAND_AXIS /= np.linalg.norm(HAND_AXIS)


def palm(p):
    d = None
    for name, r0 in (('index', 0.0125), ('middle', 0.0130), ('ring', 0.0125), ('pinky', 0.0115)):
        k = FINGERS[name][0][0]
        start = WRIST * 0.93 + k * 0.07 + (k - FINGERS['middle'][0][0]) * 0.32
        c = cone(p, start, k, r0 + 0.0015, FINGERS[name][1][0] + 0.0004)
        d = c if d is None else smin(d, c, 0.010)
    # Ball of the thumb, heel of the hand, web of the thumb
    d = smin(d, cone(p, CMC, FINGERS['thumb'][0][0], 0.0165, 0.0126), 0.014)
    d = smin(d, cone(p, V(0.058, -0.052, 0.050), V(0.043, -0.050, 0.014), 0.0150, 0.0110), 0.014)
    d = smin(d, cone(p, V(0.040, -0.003, 0.030), V(0.0455, -0.002, 0.002), 0.0080, 0.0085), 0.013)
    d = smin(d, cone(p, V(0.0245, 0.000, 0.0335), V(0.0415, 0.001, -0.012), 0.0050, 0.0060), 0.012)
    return d


def hand(p):
    base = palm(p)
    out = None
    for name, (joints, radii) in FINGERS.items():
        f = None
        for i in range(len(joints) - 1):
            c = cone(p, joints[i], joints[i + 1], radii[i], radii[i + 1])
            f = c if f is None else smin(f, c, 0.0022)
            # Joints are a touch wider than the bone between them
            ball = np.linalg.norm(p - joints[i], axis=1) - radii[i] * (1.05 if i else 0.98)
            f = smin(f, ball, 0.004)
        f = smin(base, f, 0.009 if name != 'thumb' else 0.012)
        out = f if out is None else smin(out, f, 0.0016)
    return smin(out, glove_cuff(p), 0.016)


GLOVE_END = 0.056


def noise(p, scale, seed, octaves=3):
    """Cheap smooth noise in about -1..1: sums of sines along random directions."""
    rng = np.random.default_rng(seed)
    out = np.zeros(len(p), np.float32)
    amp, total = 1.0, 0.0
    for _ in range(octaves):
        for _ in range(4):
            k = rng.normal(size=3)
            k *= 2 * math.pi / scale / np.linalg.norm(k) * rng.uniform(0.7, 1.4)
            out += amp * np.sin(p @ k.astype(np.float32) + rng.uniform(0, 6.28))
        total += amp * 2.2
        amp *= 0.5
        scale *= 0.5
    return out / total


def glove_cuff(p):
    """The glove's loose end: thin, folded lengthways, with a rolled bead."""
    t, u, v = frame(p, WRIST, ARM_DIR)
    loose = np.clip(t / GLOVE_END, 0, 1.1)
    a = np.arctan2(v, u)
    folds = np.sin(a * 5 + 1.1 + t * 30) * 0.5 + np.sin(a * 9 - t * 55 + 2.0) * 0.35 + np.sin(a * 14 + t * 20) * 0.15
    r = arm_radius(t) + 0.0040 * loose ** 1.3 + 0.0011 * loose * folds
    d = (np.sqrt((u / 1.14) ** 2 + (v / 0.86) ** 2) - r) * 0.86
    end = GLOVE_END + 0.0022 * np.sin(a * 2 + 0.6) + 0.0012 * np.sin(a * 5)
    solid = smax(d, smax(t - end, -t - 0.012, 0.004), 0.001)
    # Hollow towards the end, so the arm shows inside it
    solid = np.maximum(solid, -np.maximum(d + 0.0011, 0.030 - t))
    return np.minimum(solid, np.hypot(d + 0.0004, t - end) - 0.0015)


def frame(p, origin, direction):
    """Along, and across in the arm's own flat (wide) and thin directions."""
    q = p - origin
    t = q @ direction
    wide = np.cross(direction, V(0.75, 0.62, 0.0))
    wide /= np.linalg.norm(wide)
    thin = np.cross(wide, direction)
    return t, q @ wide, q @ thin


def arm_radius(t):
    return np.interp(t, [-0.02, 0.0, 0.05, 0.12, 0.20, 0.30], [0.0235, 0.0245, 0.0268, 0.034, 0.041, 0.045])


def forearm(p):
    t, u, v = frame(p, WRIST, ARM_DIR)
    r = arm_radius(t) - 0.0006
    d = (np.sqrt((u / 1.14) ** 2 + (v / 0.86) ** 2) - r) * 0.86
    return smax(d, smax(t - 0.30, -t - 0.012, 0.004), 0.006)


# ---------------------------------------------------------------- sprayer
def bottle(p):
    y = p[:, 1]
    r = np.hypot(p[:, 0], p[:, 2])
    prof = [(-0.01, -0.186), (-0.01, -0.186), (0.0265, -0.1885), (0.0318, -0.1865), (0.0342, -0.1815), (0.0348, -0.172), (0.0348, -0.104), (0.0343, -0.094),
            (0.0322, -0.0815), (0.0272, -0.0665), (0.0214, -0.0510), (0.0180, -0.0370), (0.0162, -0.0210), (0.0156, 0.004), (-0.01, 0.004), (-0.01, 0.004)]
    d = polygon(r, y, spline(prof, 10))
    # Label panel sits a hair below the wall around it
    panel = np.clip((np.minimum(y + 0.1685, -0.1015 - y)) / 0.0012, 0, 1)
    d = d + 0.0004 * panel
    # Mould parting line
    seam = np.exp(-(p[:, 0] / 0.00035) ** 2) * (y > -0.182)
    return d - 0.00025 * seam


def collar(p):
    r = np.hypot(p[:, 0], p[:, 2])
    a = np.arctan2(p[:, 2], p[:, 0])
    ribs = 0.00055 * np.clip(np.cos(a * 40) * 2.2, -1, 1) * np.clip((0.0074 - np.abs(p[:, 1] - 0.0045)) / 0.0015, 0, 1)
    return smax(r - 0.0182 - ribs, np.abs(p[:, 1] - 0.0045) - 0.0085, 0.0016)


SHROUD = [(-0.0245, 0.0150), (-0.0275, 0.0290), (-0.0265, 0.0430), (-0.0185, 0.0525), (0.000, 0.0575), (0.026, 0.0565), (0.047, 0.0510),
          (0.0555, 0.0465), (0.0560, 0.0290), (0.0480, 0.0262), (0.033, 0.0235), (0.0215, 0.0160), (0.0150, 0.0120), (-0.0170, 0.0120)]


def shroud(p):
    f, y, x = -p[:, 2], p[:, 1], np.abs(p[:, 0])
    d2 = polygon(f, y, spline(SHROUD, 8))
    half = np.interp(f, [-0.03, -0.012, 0.02, 0.056], [0.0128, 0.0140, 0.0125, 0.0098])
    # Narrower along the top, like a moulded cowl
    half = half - np.clip((y - 0.036) / 0.022, 0, 1) ** 2 * 0.0042
    d = extrude(d2, x - half, 0.0032)
    # Finger scallop and a parting groove down the middle, a step where the front insert clips in
    d = d + 0.0009 * np.exp(-((x - half) / 0.004) ** 2) * np.exp(-(((f - 0.012) / 0.018) ** 2 + ((y - 0.034) / 0.007) ** 2) * 2)
    d = d + 0.0003 * np.exp(-(p[:, 0] / 0.0003) ** 2)
    return d + 0.0006 * np.exp(-((f - 0.0415) / 0.00045) ** 2)


def nozzle(p):
    f, y, x = -p[:, 2], p[:, 1] - 0.0378, p[:, 0]
    # Square turn-cap with flats, a round lip and a bore
    q = np.maximum(np.abs(x), np.abs(y))
    r = np.hypot(x, y)
    ribs = 0.0004 * np.clip(np.cos(np.where(np.abs(x) > np.abs(y), y, x) * 2 * math.pi / 0.0026) * 2, -1, 1)
    cap = smax(smax(q - 0.0092 - ribs, r - 0.0114, 0.0012), np.abs(f - 0.0635) - 0.0062, 0.0014)
    lip = smax(r - 0.0062, np.abs(f - 0.0695) - 0.0030, 0.0008)
    d = smin(cap, lip, 0.0006)
    return smax(d, -np.maximum(r - 0.0030, 0.0675 - f), 0.0005)


TRIGGER = [(0.0330, 0.0290), (0.0385, 0.0190), (0.0415, 0.0070), (0.0425, -0.0060), (0.0432, -0.0180), (0.0452, -0.0290), (0.0500, -0.0385)]


def trigger(p):
    f, y, x = -p[:, 2], p[:, 1], np.abs(p[:, 0])
    d2 = np.full(f.shape, 1e9, np.float32)
    along = np.zeros_like(f)
    for i in range(len(TRIGGER) - 1):
        a, b = np.array(TRIGGER[i]), np.array(TRIGGER[i + 1])
        e = b - a
        t = np.clip(((f - a[0]) * e[0] + (y - a[1]) * e[1]) / (e @ e), 0, 1)
        d = np.hypot(f - a[0] - e[0] * t, y - a[1] - e[1] * t)
        along = np.where(d < d2, i + t, along)
        d2 = np.minimum(d2, d)
    half = np.interp(y, [-0.04, -0.02, 0.01, 0.026], [0.0088, 0.0098, 0.0092, 0.0068])
    blade = extrude(d2 - 0.0019, x - half, 0.0013)
    # Side flanges stiffen the back of the blade
    front = f - np.interp(y, [t[1] for t in TRIGGER[::-1]], [t[0] for t in TRIGGER[::-1]])
    flange = extrude(np.maximum(d2 - 0.0058, front - 0.0008), np.abs(x - half + 0.0014) - 0.0011, 0.0006)
    d = smin(blade, flange, 0.0012)
    grip = 0.00035 * np.clip(np.cos(y * 2 * math.pi / 0.0036) * 2, -1, 1) * (front > 0) * np.clip((0.0065 - x) / 0.001, 0, 1) * (y < 0.008)
    return d - grip


def pushrod(p):
    f, y, x = -p[:, 2], p[:, 1] - 0.0165, p[:, 0]
    return np.maximum(np.hypot(x, y) - 0.0028, np.abs(f - 0.029) - 0.0125)


# ---------------------------------------------------------------- meshing
def mesh(name, field, lo, hi, step, collection=None):
    lo, hi = np.array(lo, np.float32), np.array(hi, np.float32)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    axes = [lo[i] + step * np.arange(n[i], dtype=np.float32) for i in range(3)]
    grid = np.empty(n, np.float32)
    yz = np.stack(np.meshgrid(axes[1], axes[2], indexing='ij'), -1).reshape(-1, 2)
    slab = 8
    for i in range(0, n[0], slab):
        xs = axes[0][i:i + slab]
        pts = np.empty((len(xs) * len(yz), 3), np.float32)
        pts[:, 0] = np.repeat(xs, len(yz))
        pts[:, 1:] = np.tile(yz, (len(xs), 1))
        grid[i:i + slab] = field(pts).reshape(len(xs), n[1], n[2])
    g = vdb.FloatGrid(4 * step)
    g.copyFromArray(np.clip(grid, -4 * step, 4 * step))
    pts, quads = g.convertToQuads()
    pts = pts * step + lo
    me = bpy.data.meshes.new(name)
    co = np.column_stack([pts[:, 0], -pts[:, 2], pts[:, 1]])  # Blender is z-up
    me.from_pydata(co, [], quads)
    me.update()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    for f in me.polygons:
        f.use_smooth = True
    return ob
