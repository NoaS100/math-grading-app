"""A test kit for בודקת: invented scanned papers and a rubric (.docx) that matches them.

    python3 -I cloud/testkit/make_kit.py [out]          (default out: private/kit, git-ignored)

- מבחנים/: the 8 fake papers of app/test/make_fake_exams.py (invented names; questions 2, 4, 5 and 6, with odd cases: a draft
  page, a blank page, a page upside down, a landscape page, a dark scan, a small scan).
- מחוון.docx: an invented rubric for questions 1 to 6 ("answer 4 of 6, 25 points each"), in the format of skill/rubric-builder,
  with final answers that match what the fake papers write.
Nothing here is real: no student, no exam. The output is never committed (private/ is git-ignored; PDFs and .docx are too).
Needs Python 3 with Pillow and python-docx, and the DejaVu font that make_fake_exams.py uses (Linux).
"""
import os, subprocess, sys
from docx import Document
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.shared import Pt

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'private', 'kit'))

# question: (topic, [(part, weight, final answer, [(step, weight, expected errors)])])
RUBRIC = {
    1: ('אלגברה – בעיית תנועה', [
        ('א', 50, 'מהירות הרכב: 60 קמ"ש', [('בניית משוואה לפי הזמנים', 30, 'משוואה שגויה – 0 לסעיף'), ('פתרון המשוואה ופסילת הפתרון השלילי', 20, 'בלי פסילה – הורדה 5%')]),
        ('ב', 50, '2.5 שעות', [('הצבה בנוסחת הדרך', 30, 'טעות חישוב – הורדה 5%'), ('תשובה סופית עם יחידות', 20, 'בלי יחידות – הערה בלבד')]),
    ]),
    2: ('סדרות', [
        ('א', 30, 'm = ±√12', [('a₇² = a₁·q⁶ = 12', 15, 'שימוש בנוסחה לא נכונה – 0'), ('m = ±√12', 15, 'רק הפתרון החיובי – הורדה 5%')]),
        ('ב', 30, 'q = 3, a₁ = 1/27', [('מציאת q = 3', 15, 'טעות חישוב – הורדה 5%'), ('a₁ = 1/27', 15, 'טעות נגררת מ־q – בלי הורדה נוספת')]),
        ('ג', 40, 'bₙ = 3·aₙ, ולכן b(n+1)/bₙ = 3: הסדרה הנדסית', [('הצגת היחס b(n+1)/bₙ', 20, 'יחס לא מוצג – 0 להוכחה'), ('מסקנה עם נימוק', 20, 'בלי נימוק – הורדה 10%')]),
    ]),
    3: ('הסתברות', [
        ('א', 40, '0.3', [('עץ הסתברות נכון', 20, 'עץ חלקי – הורדה 10%'), ('חישוב', 20, 'טעות חישוב – הורדה 5%')]),
        ('ב', 60, '0.42', [('זיהוי ההסתברות המותנית', 30, 'לא מזהה מותנית – 0 לסעיף'), ('חישוב ותשובה', 30, 'טעות חישוב – הורדה 5%')]),
    ]),
    4: ('גאומטריה', [
        ('א', 40, 'ΔABM ≅ ΔACM (צ.ז.צ)', [('AB = AC, ∢BAM = ∢CAM, AM משותפת', 25, 'נימוק חסר – הורדה 5% לכל נימוק'), ('משפט החפיפה', 15, 'משפט לא נכון – 0 להוכחה')]),
        ('ב', 30, 'AM = 8', [('BM = MC = 6', 10, 'טעות נגררת – בלי הורדה נוספת'), ('פיתגורס: AM² = 100 − 36', 20, 'טעות חישוב – הורדה 5%')]),
        ('ג', 30, 'S = 48', [('S = 6·8', 30, 'נוסחת שטח שגויה – 0 לסעיף')]),
    ]),
    5: ('טריגונומטריה', [
        ('א', 50, 'x = 30° + 360°k או x = 150° + 360°k', [('sin x = 1/2', 20, 'טעות במשוואה – 0'), ('שני הפתרונות הכלליים', 30, 'רק פתרון אחד – הורדה 15%')]),
        ('ב', 50, 'R = a / (2 sin α)', [('משפט הסינוסים', 30, 'משפט לא נכון – 0'), ('הבעה של R', 20, 'טעות אלגברית – הורדה 5%')]),
    ]),
    6: ('חדו"א', [
        ('א', 40, "f′(x) = 3x² − 3, x = ±1", [("f′(x) = 3x² − 3", 20, 'נגזרת שגויה – 0 לכל מה שנשען עליה'), ('f′(x) = 0 ⇒ x = ±1', 20, 'פתרון אחד – הורדה 10%')]),
        ('ב', 30, 'מינימום (1, −2), מקסימום (−1, 2)', [('סוג הקיצון בטבלה או בגרף', 30, 'בלי סוג – הורדה 10%')]),
        ('ג', 30, 'S = 4/3', [('פונקציה קדומה x³/3 − x', 15, 'בלי פונקציה קדומה – 0 לסעיף'), ('הצבת גבולות', 15, 'טעות בהצבה – הורדה 5%')]),
    ]),
}

def rtl(p):
    ppr = p._p.get_or_add_pPr(); b = OxmlElement('w:bidi'); ppr.append(b)
    for r in p.runs:
        rpr = r._r.get_or_add_rPr(); x = OxmlElement('w:rtl'); rpr.append(x)
    return p

def para(doc, text, bold=False, size=None):
    p = doc.add_paragraph(); r = p.add_run(text); r.bold = bold
    if size: r.font.size = Pt(size)
    return rtl(p)

def rubric(path):
    doc = Document()
    st = doc.styles['Normal']; st.font.name = 'Arial'; st.font.size = Pt(11)
    para(doc, 'מחוון – מתכונת לדוגמה (מומצא, לבדיקות) – שאלון 000', True, 16)
    para(doc, 'כל מה שבמסמך הזה מומצא. אין כאן מבחן אמיתי ואין תלמידים אמיתיים.')
    para(doc, 'מבנה הציון', True, 13)
    para(doc, 'במבחן 6 שאלות. עונים על 4 שאלות, 25 נקודות לכל שאלה. הציון הסופי מעוגל כלפי מעלה.')
    para(doc, 'כללים כלליים', True, 13)
    para(doc, 'טעות נגררת מסעיף קודם אינה מורידה שוב. תשובה סופית בלי דרך אינה נבדקת. טעות חישוב שאינה משנה את השאלה מהותית: הורדה 5%.')
    for q, (topic, parts) in RUBRIC.items():
        doc.add_page_break()
        para(doc, f'שאלה {q} – {topic} (25 נקודות)', True, 14)
        para(doc, 'תשובות סופיות ומשקל הסעיפים', True)
        for part, w, ans, _ in parts:
            para(doc, f'סעיף {part}: {ans} – {w}%')
        for part, w, ans, steps in parts:
            para(doc, f'סעיף {part} ({w}%)', True)
            para(doc, f'תשובה סופית: {ans}')
            t = doc.add_table(rows=1, cols=4); t.style = 'Table Grid'
            for c, h in zip(t.rows[0].cells, ['סעיף', 'שלב בפתרון', 'ניקוד', 'שגיאות צפויות והורדות']):
                c.text = h
            for name, sw, errs in steps:
                row = t.add_row().cells
                for c, v in zip(row, [part, name, f'{sw * w // 100}%', errs]):
                    c.text = v
            tblPr = t._tbl.tblPr; b = OxmlElement('w:bidiVisual'); tblPr.append(b)
    doc.add_page_break()
    para(doc, 'יומן החלטות', True, 14)
    para(doc, 'ממתין להחלטתך', True)
    para(doc, 'אין סעיפים פתוחים.')
    doc.save(path)

def main():
    papers = os.path.join(OUT, 'מבחנים')
    os.makedirs(papers, exist_ok=True)
    subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'app', 'test', 'make_fake_exams.py'), papers], check=True)
    rubric(os.path.join(OUT, 'מחוון.docx'))
    with open(os.path.join(OUT, 'קרא אותי.txt'), 'w', encoding='utf-8') as f:
        f.write(README)
    print('kit in', OUT)

README = """ערכת בדיקה לבודקת – הכל מומצא

1. „+ מבחן חדש”: שם, כיתה, ובחירת הקובץ מחוון.docx. אחר כך „Claude, תקרא את המחוון” ו„הכל נכון, אפשר להתחיל”.
2. „מבחנים סרוקים”: לבחור את כל קובצי ה־PDF מהתיקייה מבחנים (קובץ לכל תלמיד; שם הקובץ הוא שם התלמיד).
3. „בדיקת 2 מבחנים ראשונים”, ואז לעבור על המבחנים כרגיל.

מה יש במבחנים: שאלות 2, 4, 5 ו־6. דף טיוטה (נועה ברק, דף 6), דף ריק (מאיה כהן-שלום, דף 7; עומר פרץ, דף 4),
דף הפוך ודף לרוחב (שירה דהן), סריקה כהה (עומר פרץ, דף 3), סריקה קטנה (אדם רוזן), מבחן של דף אחד (יונתן אבוטבול),
ושם קובץ עם „(2)” (ליה מזרחי).

עם Claude מדומה (הרצה מקומית בלי מפתח) הציונים וההערות קבועים: זה בודק את המסכים ואת הזרימה, לא את איכות הבדיקה.
"""

main()
