"""Texture step for the Waiting Room art. Run:
  python3 -I scripts/waiting-room/textures.py <polyhaven dir> <work dir>
ONLY=light,night rewrites just those two, when only the bake or the view outside changed.
Resizes and grades the CC0 maps the room uses, and tone-encodes the lightmap, as WebP in public/."""
import array, colorsys, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

SRC, WORK = sys.argv[1:3]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/assets/waiting-room')
os.makedirs(OUT, exist_ok=True)
total = 0
ONLY = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None


def model(name, tex):
    return Image.open(f'{SRC}/models/{name}/textures/{tex}_1k.jpg').convert('RGB')


def tile(name, tex):
    for root, _, files in os.walk(SRC):
        if name in root and f'{tex}.jpg' in files:
            return Image.open(f'{root}/{tex}.jpg').convert('RGB')
    raise SystemExit(f'missing {name}/{tex}')


def save(im, name, size, q):
    global total
    if ONLY and name not in ONLY:
        return
    im = im.resize((size, size) if isinstance(size, int) else size, Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp', quality=q, method=6)
    n = os.path.getsize(f'{OUT}/{name}.webp')
    total += n
    print(f'{name:18} {n / 1024:6.1f} KB')


def grade(im, sat=1.0, bright=1.0, tint=(1, 1, 1)):
    im = ImageEnhance.Color(im).enhance(sat)
    return Image.merge('RGB', [c.point(lambda v, t=t: min(255, round(v * bright * t))) for c, t in zip(im.split(), tint)])


# Models
save(model('modern_arm_chair_01', 'modern_arm_chair_01_legs_diff'), 'chair-wood', 256, 72)
save(grade(model('modern_arm_chair_01', 'modern_arm_chair_01_pillow_diff'), 1, 1.5), 'chair-leather', 256, 70)
save(model('modern_arm_chair_01', 'modern_arm_chair_01_pillow_nor_gl'), 'chair-leather-n', 512, 62)
save(model('metal_office_desk', 'metal_office_desk_diff'), 'desk', 512, 66)
save(model('metal_office_desk', 'metal_office_desk_nor_gl'), 'desk-n', 512, 55)
save(model('side_table_01', 'side_table_01_diff'), 'side-table', 512, 60)
save(model('potted_plant_02', 'potted_plant_02_pot_diff'), 'pot', 256, 66)
save(model('wall_clock', 'wall_clock_diff'), 'clock', 512, 62)
save(model('medical_box', 'medical_box_diff'), 'medical-box', 256, 66)

leaves = model('potted_plant_02', 'potted_plant_02_leaves_diff')
mask = leaves.convert('L').point(lambda v: 255 if v > 14 else 0).filter(ImageFilter.MinFilter(3))
bed = Image.new('RGB', leaves.size, (62, 96, 40))
save(Image.composite(leaves, bed, mask), 'leaves', 512, 66)

ext = model('korean_fire_extinguisher_01', 'korean_fire_extinguisher_01_body_diff')
# The stand's lettering is local to where the scan was made: paint it back to plain red
patch = ext.crop((110, 215, 450, 322)).resize((340, 143))
ext.paste(patch, (0, 0))
save(ext, 'extinguisher', 512, 64)


def recolour(im, hue, sat, gain):
    """Red paint to another hue; brass, steel and bare-metal chips keep theirs."""
    h, s, v = im.convert('HSV').split()
    red = ImageChops.lighter(h.point(lambda x: 255 if x < 14 or x > 235 else 0), Image.new('L', im.size, 0))
    red = ImageChops.multiply(red, s.point(lambda x: 255 if x > 70 else round(x * 3.6)))
    red = red.filter(ImageFilter.GaussianBlur(1))
    paint = Image.merge('HSV', [Image.new('L', im.size, hue), s.point(lambda x: round(x * sat)), v.point(lambda x: min(255, round(x * gain)))]).convert('RGB')
    return Image.composite(paint, im, red)


tank = model('propane_tank', 'propane_tank_diff')
# Paint out the gas brand: copy clean, scratched paint from beside it
clean = tank.crop((150, 200, 290, 420))
soft = Image.new('L', clean.size, 0)
ImageDraw.Draw(soft).rectangle((16, 16, clean.size[0] - 16, clean.size[1] - 16), fill=255)
tank.paste(clean, (275, 440), soft.filter(ImageFilter.GaussianBlur(8)))
save(recolour(tank, 104, 0.82, 0.8), 'tank-oxygen', 512, 60)
save(recolour(tank, 146, 0.72, 1.0), 'tank-cryo', 256, 60)

# Room surfaces
plaster = tile('painted_plaster', 'Diffuse').convert('L')
save(ImageOps.autocontrast(plaster, 1).point(lambda v: 222 + v * 33 // 255).convert('RGB'), 'plaster', 512, 45)
save(tile('painted_plaster', 'nor_gl'), 'plaster-n', 512, 80)
save(tile('oak_veneer', 'Diffuse'), 'oak', 512, 62)

# What the windows look out on: night.py's render
if not ONLY or 'night' in ONLY:
    save(Image.open(f'{WORK}/night.png').convert('RGB'), 'night', (512, 704), 84)

# Held sprayer: sprayer.py's atlas. The normals are in the model's own space, so they need every channel
def raw(name, encode):
    a = array.array('f')
    a.frombytes(open(f'{WORK}/sprayer-{name}.raw', 'rb').read())
    side = round((len(a) / 3) ** 0.5)
    return Image.frombytes('RGB', (side, side), bytes(encode(v) for v in a))


def byte(v):
    return min(255, max(0, round(v * 255)))


def srgb(v):
    return byte(1.055 * max(v, 0) ** (1 / 2.4) - 0.055)


if not ONLY:
    colour = raw('col', srgb)
    # Turn the label's print round the bottle until its front panel meets the player's eye
    S = colour.width
    sheet = (0, round(S * 0.757), round(S * 0.696), S)
    print_ = colour.crop(sheet)
    colour.paste(ImageChops.offset(print_, round(S * 0.04), 0), sheet)
    save(colour, 'sprayer', 1024, 80)
    save(raw('normal', byte), 'sprayer-n', 1024, 84)
    shade, orm = raw('ao', byte).split()[0], raw('orm', byte).split()
    save(Image.merge('RGB', (shade, orm[1], orm[2])), 'sprayer-orm', 512, 72)

# Lightmap: linear light / PEAK, gamma 2 so the shadows keep their steps
if not ONLY or 'light' in ONLY:
    AW, AH, PEAK = 1536, 1800, float(os.environ.get('PEAK', 0))
    a = array.array('f')
    a.frombytes(open(f'{WORK}/lightmap.f32', 'rb').read())
    if not PEAK:
        PEAK = sorted(a[::61])[int(len(a) / 61 * 0.995)]
    im = Image.frombytes('RGB', (AW, AH), bytes(min(255, round(255 * (max(0.0, v) / PEAK) ** 0.5)) for v in a))
    im = im.filter(ImageFilter.GaussianBlur(0.9))
    im.save(f'{OUT}/light.webp', quality=78, method=6)
    n = os.path.getsize(f'{OUT}/light.webp')
    print(f'light.webp {n / 1024:.1f} KB, peak {PEAK:.3f}; textures total {(total + n) / 1024:.0f} KB')
