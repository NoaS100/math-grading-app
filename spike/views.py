"""Make the images the app would send to Claude: a page (or a horizontal band of it)
downsized to ~1.2 MP, with a labelled grid in page units (x: 0..1000 across the width,
y in the same unit down the page). Mirrors what the browser will do with a canvas.
usage: python3 views.py page.png outprefix [bands] [overlap]"""
import sys, math
from PIL import Image, ImageDraw, ImageFont
MP = 1_150_000
src, out = sys.argv[1], sys.argv[2]
bands = int(sys.argv[3]) if len(sys.argv) > 3 else 1
ov = float(sys.argv[4]) if len(sys.argv) > 4 else 0.06
im = Image.open(src).convert('RGB'); W, H = im.size
u = W / 1000                       # pixels per page unit
Hu = H / u                         # page height in units
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
step = Hu / bands
for b in range(bands):
    y0 = max(0, b * step - ov * Hu / 2); y1 = min(Hu, (b + 1) * step + ov * Hu / 2)
    crop = im.crop((0, int(y0 * u), W, int(y1 * u)))
    s = math.sqrt(MP / (crop.width * crop.height)); s = min(s, 1)
    crop = crop.resize((int(crop.width * s), int(crop.height * s)), Image.LANCZOS)
    d = ImageDraw.Draw(crop, 'RGBA'); k = crop.width / 1000   # px per unit in view
    for x in range(0, 1001, 50):
        d.line([(x * k, 0), (x * k, crop.height)], fill=(255, 0, 160, 70 if x % 100 else 120), width=1)
        if x % 100 == 0:
            for yy in (2, crop.height - 22): d.text((x * k + 2, yy), str(x), fill=(200, 0, 120, 255), font=font)
    for y in range(int(y0 // 50 * 50), int(y1) + 1, 50):
        if y < y0: continue
        py = (y - y0) * k
        d.line([(0, py), (crop.width, py)], fill=(255, 0, 160, 70 if y % 100 else 120), width=1)
        if y % 100 == 0:
            for xx in (2, crop.width - 50): d.text((xx, py + 1), str(y), fill=(200, 0, 120, 255), font=font)
    crop.save(f'{out}-{b}.jpg', quality=85)
    print(f'{out}-{b}.jpg', crop.size, f'y {y0:.0f}..{y1:.0f} of {Hu:.0f}')
