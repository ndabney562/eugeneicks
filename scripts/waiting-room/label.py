"""The sprayer's paper label. Run: python3 -I scripts/waiting-room/label.py <work dir>"""
import random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1830, 640  # 0.1 mm a pixel: 183 x 64 mm, wrapped round the bottle
F = '/System/Library/Fonts/Supplemental/'
font = lambda n, s: ImageFont.truetype(F + n, s)
im = Image.new('RGB', (W, H), (236, 234, 226))
d = ImageDraw.Draw(im)
BLUE, INK, RED = (34, 74, 120), (38, 40, 44), (176, 36, 30)
# Front panel
d.rectangle((560, 0, 1270, 128), fill=BLUE)
d.text((915, 64), 'EUGENELAND URGENT CARE', font=font('Arial Bold.ttf', 44), fill=(240, 240, 235), anchor='mm')
d.text((915, 212), 'ISOPROPYL', font=font('Arial Black.ttf', 112), fill=BLUE, anchor='mm')
d.text((915, 312), 'ALCOHOL', font=font('Arial Black.ttf', 88), fill=BLUE, anchor='mm')
d.rectangle((640, 378, 1190, 462), fill=RED)
d.text((915, 420), '70% v/v', font=font('Arial Black.ttf', 62), fill=(244, 240, 232), anchor='mm')
d.text((915, 505), 'SURFACE DISINFECTANT', font=font('Arial Bold.ttf', 38), fill=INK, anchor='mm')
d.text((915, 556), 'FOR CLINIC USE ONLY', font=font('Arial.ttf', 32), fill=INK, anchor='mm')
d.text((915, 604), '480 mL', font=font('Arial Bold.ttf', 34), fill=INK, anchor='mm')
# Hazard panel
cx, cy, r = 290, 170, 122
d.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill=(244, 242, 236), outline=RED)
for k in range(11):
    d.polygon([(cx, cy - r + k), (cx + r - k, cy), (cx, cy + r - k), (cx - r + k, cy)], outline=RED)
d.polygon([(290, 96), (322, 146), (334, 128), (346, 184), (320, 222), (262, 222), (236, 186), (252, 142), (268, 160)], fill=INK)
d.polygon([(292, 160), (312, 196), (300, 220), (278, 220), (270, 192)], fill=(244, 242, 236))
d.rectangle((226, 230, 354, 238), fill=INK)
d.text((290, 336), 'DANGER', font=font('Arial Black.ttf', 60), fill=RED, anchor='mm')
small = font('Arial.ttf', 23)
for i, t in enumerate(['HIGHLY FLAMMABLE LIQUID AND VAPOUR.', 'Causes serious eye irritation.', 'Keep away from heat, sparks and open flame.', 'Keep container tightly closed.', 'Use only in a well-ventilated area.', 'Rinse cautiously with water if in eyes.', 'Store below 30 °C.']):
    d.text((60, 384 + i * 33), t, font=small, fill=INK)
# Directions and barcode
d.text((1330, 60), 'DIRECTIONS', font=font('Arial Black.ttf', 40), fill=BLUE)
for i, t in enumerate(['1. Pre-clean the surface.', '2. Spray until visibly wet.', '3. Leave for 60 seconds.', '4. Wipe with a clean cloth.']):
    d.text((1330, 126 + i * 40), t, font=font('Arial.ttf', 29), fill=INK)
d.text((1330, 306), 'LOT 0417-B   EXP 09/27', font=font('Courier New Bold.ttf', 30), fill=INK)
random.seed(4)
d.rectangle((1320, 372, 1720, 560), fill=(246, 245, 240))
x = 1336
while x < 1700:
    w = random.choice([3, 3, 5, 8])
    d.rectangle((x, 384, x + w, 516), fill=INK)
    x += w + random.choice([4, 6, 9])
d.text((1520, 540), '0 41700 48021 7', font=font('Arial.ttf', 28), fill=INK, anchor='mm')
# Handling: soaked corners, rubbed ink, a drip
wear = Image.new('L', (W, H), 0)
w = ImageDraw.Draw(wear)
for _ in range(240):
    x, y = random.gauss(random.choice([600, 1230, 60, 1780]), 60), random.gauss(random.choice([10, 630]), 26)
    r = random.uniform(2, 15)
    w.ellipse((x - r, y - r, x + r, y + r), fill=random.randint(70, 190))
for _ in range(60):
    x, y = random.uniform(0, W), random.uniform(0, H)
    a = random.uniform(-40, 40)
    w.line((x, y, x + a, y + random.uniform(-90, 90)), fill=random.randint(40, 130), width=random.choice([1, 2, 3]))
wear = wear.filter(ImageFilter.GaussianBlur(1.2))
im = Image.composite(Image.new('RGB', (W, H), (218, 214, 202)), im, wear)
stain = Image.new('L', (W, H), 0)
s = ImageDraw.Draw(stain)
for _ in range(9):
    x, top = random.uniform(100, W - 100), random.uniform(-40, 120)
    s.line((x, 0, x + random.uniform(-8, 8), top + random.uniform(120, 420)), fill=46, width=random.randint(10, 24))
stain = stain.filter(ImageFilter.GaussianBlur(5))
im = Image.composite(Image.new('RGB', (W, H), (168, 160, 140)), im, stain)
im.save(sys.argv[1] + '/label.png')
