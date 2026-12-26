"""Make the messy test exam for the sorting check: 12 invented pages that copy what makes real papers hard.

    python3 -I eval/messy/make_messy.py

Nothing here is from a real student: every line is made up. What it copies, from real papers the teacher sent:
- the question number in a circle after "פרק", and then section letters (א, ב, ג) in the same kind of circle
- pages with no heading that go on with the work of the page before, across the 4-page batches
- a notebook cover (printed form with a grade box) in the middle, with the student's own page number
- a question that goes on at the very end ("המשך שאלה 1 סעיף ד"), after other questions
- pages scanned upside down, a draft page, crossed-out blocks, two columns
"""
import json, os, random
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'pages')
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
W, H = 885, 1330
rnd = random.Random(7)
f = lambda s: ImageFont.truetype(FONT, s)

def sheet(form=False, own=None):
    im = Image.new('L', (W, H), 247); d = ImageDraw.Draw(im)
    for x in range(40, W - 30, 22): d.line([(x, 60), (x, H - 30)], fill=228)
    for y in range(60, H - 30, 22): d.line([(40, y), (W - 30, y)], fill=228)
    d.rectangle([W - 70, 60, W - 40, H - 40], outline=120, width=2); d.rectangle([45, 60, 150, H - 40], outline=120, width=2)
    d.text((100, 66), 'הערות', font=f(16), fill=90, anchor='ma')
    if form:
        d.rectangle([40, 20, W - 30, 150], fill=250); d.text((W // 2, 40), 'בית הספר לדוגמה', font=f(26), fill=40, anchor='ma')
        d.text((W - 60, 90), 'שם התלמיד/ה ______   כתה ______   תאריך ______', font=f(18), fill=60, anchor='ra')
        d.rectangle([60, 35, 170, 75], outline=60, width=2); d.text((160, 42), 'ציון', font=f(16), fill=60, anchor='ra')
    if own: d.text((W // 2 + 120, 35 if not form else 110), own, font=f(30), fill=30, anchor='ma')
    return im, d

def circ(d, x, y, t, r=22):
    d.ellipse([x - r, y - r, x + r, y + r], outline=25, width=3); d.text((x, y), t, font=f(int(r * 1.2)), fill=25, anchor='mm')

def write(d, y, lines, x=W - 170, size=26):
    for t in lines:
        d.text((x + rnd.randint(-8, 8), y + rnd.randint(-4, 4)), t, font=f(size), fill=rnd.randint(15, 55), anchor='ra'); y += 52
    return y

def cross(d, box):
    x1, y1, x2, y2 = box
    for i in range(14): d.line([(x1 + rnd.randint(0, 30), y1 + i * (y2 - y1) // 14), (x2 - rnd.randint(0, 30), y1 + (i + 1) * (y2 - y1) // 14)], fill=30, width=3)

def flip(im): return im.rotate(180)

pages = []
im, d = sheet(form=True, own='1'); d.text((W - 110, 175), 'מחברת 1', font=f(30), fill=25, anchor='ra')
d.text((W - 110, 230), 'פרק ראשון', font=f(28), fill=25, anchor='ra'); circ(d, W - 110, 300, '1', 26); circ(d, W - 110, 370, 'א')
write(d, 350, ['a1 = 3 ,  q = 2/3', 'an = a1 · q^(n−1)', 'S∞ = a1 / (1 − q)', 'S∞ = 3 / (1/3) = 9', 'A = a1 + a3 + a5 + ...', 'A = a1 / (1 − q²) = 27/5'])
pages.append((im, [1], False))
im, d = sheet(); circ(d, W - 110, 100, 'ב')
write(d, 90, ['B = a2 + a4 + a6 + ...', 'B = a1·q / (1 − q²)', 'B = 2 / (5/9) = 18/5', 'A / B = 1/q = 3/2', 'A + B = 9'])
pages.append((im, [1], False))
im, d = sheet(); circ(d, W - 110, 100, 'ג')
write(d, 90, ['bn = an · a(n+1)', 'b(n+1) / bn = q² = 4/9', 'סדרה הנדסית יורדת', 'b1 = a1 · a2 = 6', 'Sb = 6 / (1 − 4/9) = 54/5'])
d.text((W - 170, 1240), 'המשך בעמוד 12', font=f(24), fill=30, anchor='ra')
pages.append((im, [1], False))
im, d = sheet(); circ(d, W - 110, 100, '4', 26); circ(d, W - 110, 170, 'א')
d.polygon([(330, 160), (200, 420), (470, 420)], outline=30); d.line([(250, 320), (420, 320)], fill=30, width=2)
for p, t in [((330, 140), 'C'), ((185, 425), 'A'), ((475, 425), 'B'), ((235, 315), 'E'), ((430, 315), 'D')]: d.text(p, t, font=f(22), fill=30)
write(d, 160, ['AB = AC  נתון', 'ED ∥ AB', '∠ADB = 60°', '∠ADC = 180° − 60° = 120°'], x=W - 160)
circ(d, W - 110, 520, 'ב'); write(d, 510, ['∠CED = ∠CAB = α', 'זוויות מתאימות בין ישרים מקבילים', '∠ACB = 180° − 2α'])
pages.append((im, [4], False))
im, d = sheet(); circ(d, W - 110, 100, 'ג')
write(d, 90, ['CD = 3 ,  AD = m', 'AC² = m² + 9 − 6m·cos120°', 'AC = √(m² + 3m + 9)', 'משפט הסינוסים במשולש ACD', 'sin2α = m·sin120° / √(m²+3m+9)'])
pages.append((im, [4], False))
im, d = sheet(); d.text((W // 2, 90), 'טיוטה', font=f(40), fill=20, anchor='ma')
write(d, 170, ['x² − 5x + 6 = 0 ?', '(x−2)(x−3)', 'sin30 = 1/2', '3·7 = 21  ,  21/4'], x=W - 200)
cross(d, [200, 160, W - 120, 420]); d.line([(150, 140), (W - 80, 1250)], fill=25, width=5); d.line([(W - 80, 140), (150, 1250)], fill=25, width=5)
pages.append((im, [], True))
im, d = sheet(); d.text((W - 110, 70), 'פרק 4', font=f(28), fill=25, anchor='ra'); circ(d, W - 110, 140, '6', 26); circ(d, W - 110, 210, 'א')
write(d, 130, ['f(x) = x² / (x² − 4)²'], x=W - 160)
write(d, 210, ['x² − 4 ≠ 0', 'x ≠ ±2', 'תחום: כל x פרט ל־2 ו־‎−2'], x=W - 160)
circ(d, W - 110, 420, 'ב'); write(d, 410, ['אסימפטוטות אנכיות: x = 2 , x = −2', 'x → ∞ :  f(x) → 0', 'אסימפטוטה אופקית: y = 0'], x=W - 160)
pages.append((im, [6], False))
im, d = sheet(); circ(d, W - 110, 100, 'ג')
write(d, 90, ["f'(x) = [2x(x²−4)² − x²·2(x²−4)·2x] / (x²−4)⁴", "f'(x) = −2x(x² + 4) / (x² − 4)³", "f'(x) = 0  →  x = 0", 'max (0, 0)'], size=22)
pages.append((flip(im), [6], False))
im, d = sheet(form=True, own='4'); d.text((W - 110, 175), 'מחברת 2', font=f(30), fill=25, anchor='ra')
circ(d, W - 110, 250, 'ד')
write(d, 240, ['g(x) = k · f(x) ,  k < 0', 'min (0, 0) של g', '∫ f(x) dx  מ־0 עד 1', '= [ −1 / (2(x² − 4)) ] − ...', 'S = 1/6'], x=W - 160)
pages.append((im, [6], False))
im, d = sheet(); circ(d, W - 110, 100, '8', 26); circ(d, W - 110, 170, 'א')
write(d, 160, ['f(x) = 2√x ,  g(x) = √(18 − ax)', 'a > 0', '2√x = √(18 − ax)', '4x = 18 − ax', 'x = 18 / (4 + a)'], x=W - 160)
write(d, 520, ['a = 2  ?', '2√3 = √12'], x=W - 160); cross(d, [300, 500, W - 140, 620])
circ(d, W - 110, 720, 'ב'); write(d, 710, ["f'(x) = 1/√x", "f'(18/(4+a)) = √3/3", 'a = 14'], x=W - 160)
pages.append((im, [8], False))
im, d = sheet(); circ(d, W - 110, 100, 'ג')
write(d, 90, ['A(t, √(18 − 14t))', 'S(t) = t · √(18 − 14t)', "S'(t) = √(18−14t) − 7t/√(18−14t)", "S'(t) = 0  →  t = 6/7", 'max  S = 6/7 · √6'], size=24)
pages.append((flip(im), [8], False))
im, d = sheet(); d.text((W - 110, 90), 'המשך שאלה 1 סעיף ד', font=f(28), fill=25, anchor='ra')
write(d, 170, ['cn = a(2n) / a(2n−1) = q', 'Sn = a1(1 − qⁿ)/(1 − q)', '9(1 − (2/3)ⁿ) > 8.9', 'n ≥ 12'], x=W - 160)
pages.append((im, [1], False))

os.makedirs(OUT, exist_ok=True)
for i, (im, q, dr) in enumerate(pages):
    im.convert('RGB').save(os.path.join(OUT, f'p-{i + 1:02d}.jpg'), quality=80)
labels = {'name': 'מבחן מבולגן (מומצא)', 'questions': [{'q': 1, 'topic': 'סדרות'}, {'q': 2, 'topic': 'בעיית מילים'}, {'q': 3, 'topic': 'הסתברות'},
          {'q': 4, 'topic': 'גאומטריה'}, {'q': 5, 'topic': 'טריגונומטריה'}, {'q': 6, 'topic': 'חדו״א פונקציה רציונלית'}, {'q': 7, 'topic': 'חדו״א'}, {'q': 8, 'topic': 'חדו״א פונקציות שורש'}],
          'pages': [{'page': i + 1, 'questions': q, 'draft': dr} for i, (_, q, dr) in enumerate(pages)], 'order': {'1': [1, 2, 3, 12]}}
json.dump(labels, open(os.path.join(HERE, 'labels.json'), 'w'), ensure_ascii=False, indent=1)
print(len(pages), 'pages in', OUT)
