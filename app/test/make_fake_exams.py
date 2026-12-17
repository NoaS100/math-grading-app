"""Make fake scanned exam papers for the tests: invented names, handwritten-looking math, odd cases.

    python3 -I app/test/make_fake_exams.py private/fake

No real student data: every name and every line here is made up.
"""
import math, os, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else 'private/fake'
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
W, H = 1240, 1754   # A4 at 150 dpi

LINES = {
    2: ['a7^2 = a1 q^6 = 12', 'm^2 = 12  →  m = ±√12', 'q = 3', 'a1 = 1/27', 'bn = 3·an', 'b(n+1)/bn = 3', 'S1 = b1(9^n − 1)/8', 'a4 = 1', 'S = c1/(1 − q)'],
    4: ['AB = AC  ←  ABM', 'ΔABM ≅ ΔACM (צ.ז.צ)', '∠BAM = ∠CAM', 'BM = MC = 6', 'AM² = 100 − 36', 'AM = 8', 'S = 6·8 = 48'],
    5: ['sin x = 1/2', 'x = 30° + 360k', 'cos 2x = 1 − 2sin²x', 'tg α = 3/4', 'R = a / (2 sin α)'],
    6: ["f(x) = x³ − 3x", "f'(x) = 3x² − 3 = 0", 'x = ±1', 'f(1) = −2 min', 'f(−1) = 2 max', '∫(x² − 1)dx = x³/3 − x', 'S = 4/3'],
}
QS = [2, 2, 4, 6, 6, 5]

def he(t):
    return t   # this PIL has raqm, which handles right-to-left text by itself

def page(name, n, rnd, kind='normal'):
    img = Image.new('L', (W, H), 250)
    d = ImageDraw.Draw(img)
    for y in range(160, H - 60, 56):
        d.line([(60, y), (W - 60, y)], fill=215, width=1)
    d.line([(W - 140, 60), (W - 140, H - 60)], fill=200, width=2)
    small, big = ImageFont.truetype(FONT, 26), ImageFont.truetype(FONT, 34)
    if n == 1:
        d.text((W - 170, 70), he('שם:'), font=small, fill=40, anchor='ra')
        d.text((W - 240, 70), he(name), font=big, fill=30, anchor='ra')
    if kind == 'blank':
        return img
    q = QS[(n - 1) % len(QS)]
    d.text((W - 170, 120), he(f'שאלה {q}'), font=big, fill=25, anchor='ra')
    y = 190
    lines = LINES[q][:]
    rnd.shuffle(lines)
    for i in range(rnd.randint(5, 14)):
        t = lines[i % len(lines)]
        x = rnd.randint(90, 520)
        f = ImageFont.truetype(FONT, rnd.randint(30, 40))
        d.text((x, y + rnd.randint(-6, 6)), t, font=f, fill=rnd.randint(10, 60))
        if rnd.random() < 0.2:   # crossed out
            d.line([(x - 5, y + 20), (x + 380, y + 16)], fill=40, width=3)
        y += rnd.choice([56, 112])
        if y > H - 120:
            break
    if kind == 'draft':
        d.text((W // 2, 110), he('טיוטה - לא להגשה'), font=big, fill=20, anchor='ma')
    img = img.filter(ImageFilter.GaussianBlur(0.6)).rotate(rnd.uniform(-1.2, 1.2), fillcolor=250)
    if kind == 'dark':
        img = img.point(lambda v: int(v * 0.55))
    if kind == 'upside':
        img = img.rotate(180)
    if kind == 'landscape':
        img = img.rotate(90, expand=True)
    return img

PAPERS = [   # file name, pages, odd pages {n: kind}, scale
    ('נועה ברק.pdf', 6, {6: 'draft'}, 1),
    ('איתי לוי.pdf', 3, {}, 1),
    ('מאיה כהן-שלום.pdf', 10, {7: 'blank'}, 1),
    ('יונתן אבוטבול.pdf', 1, {}, 1),
    ('שירה דהן.pdf', 6, {2: 'upside', 4: 'landscape'}, 1),
    ('עומר פרץ.pdf', 4, {3: 'dark', 4: 'blank'}, 1),
    ('ליה_מזרחי (2).pdf', 6, {}, 1),
    ('אדם רוזן.pdf', 8, {}, 0.48),
]

def main():
    os.makedirs(OUT, exist_ok=True)
    for k, (fn, n, odd, scale) in enumerate(PAPERS):
        rnd = random.Random(k)
        name = fn.rsplit('.', 1)[0].replace('_', ' ').split(' (')[0]
        pgs = [page(name, i, rnd, odd.get(i, 'normal')) for i in range(1, n + 1)]
        if scale != 1:
            pgs = [p.resize((int(p.width * scale), int(p.height * scale))) for p in pgs]
        pgs = [p.convert('RGB') for p in pgs]
        pgs[0].save(os.path.join(OUT, fn), save_all=True, append_images=pgs[1:], resolution=150 * scale)
        print(fn, n, 'pages')

main()
