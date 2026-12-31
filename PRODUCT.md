# Product

<!-- impeccable:product-schema 1 -->

> Written by `/impeccable init` on 26.12.2026 from the code (`app/`) and the docs (`cloud/docs/REQUIREMENTS.md`,
> `cloud/docs/ux-review.md`, `cloud/docs/MODELS.md`, `cloud/PLAN.md`). The interview step could not run (the session ran
> with no one to answer), so every fact below comes from those files; lines marked **(inferred)** are my reading and wait
> for the owner's confirmation. Product truth only: the visual system is in `DESIGN.md`.

## Platform

web

## Users
- **One high-school math teacher in Israel** (the owner's user). She grades scanned exams of her classes: one PDF per
  student, the file name is the student's name. She is not a computer person and her focus breaks fast: every screen must
  be clear without explanation, and the next step must always be obvious.
- **Where:** a Mac with a low 1920×913 screen (what matters must show without scrolling), and an iPhone. Safari and Chrome.
- **When:** in the evening and between lessons, in sessions that get interrupted **(inferred from "בערב, או כשלא עוברים
  על מבחנים" and the batch button)**.
- Maybe more teachers later (an open decision).

## Product Purpose
בודקת ("she checks") lets Claude do the first pass of grading a class's exam against her rubric (מחוון), and lets her go
over every paper, change any mark, and approve it. Success: a class graded in a fraction of the time, with grades she
trusts because every point taken off has a red mark on the page and a reason in the margin, and nothing changed without her.

## Positioning
The paper stays a paper: Claude writes on the student's own scanned page in red correction ink, with the grade circled in
blue, and the PDF the student gets back is exactly what she saw on screen. Her decisions always win over Claude's.

## Operating Context
The flow (REQUIREMENTS.md §3): + מבחן חדש (rubric in Word, optionally the questionnaire) → "כך Claude הבין את המחוון"
(up to 4 questions to her, then "הכל נכון, אפשר להתחיל") → upload the scans → "בדיקת 2 מבחנים ראשונים" (a pilot she goes
over and corrects) → "בדיקת כל השאר עכשיו" or "בדיקת כל השאר עד מחר, בחצי מחיר" → going over papers, by student
("✓ אישור המבחן") or by question ("✓ סיימתי את שאלה N, לבא ←") → "בדיקה חוזרת" (optional) → טבלת ציונים, copy to the
school's feedback system, a ZIP of corrected PDFs. Around it: התלמידים שלי, הכללים שלי, כמה עבד Claude, דיווח על תקלה.
Two versions: `app/` (the artifact she uses today inside Claude) and `cloud/` (own site, nothing deployed yet).

## Capabilities and Constraints
- **No grade changes without her.** An automatic change to a paper she opened or approved is a proposal she accepts.
  Approving never changes a grade. A pending (yellow) decision is never decided for her.
- Every point taken off has a mark on the page and a reason in the margin; without a reason she cannot approve.
- Claude never sees a student's name ("תלמיד/ה"; S1, S2 in class analysis).
- Everything saves all the time; a stopped grading resumes where it stopped; two open windows warn instead of overwriting.
- Deletion goes to a 30-day bin first.
- Terms she knows, used exactly as in the app and her guide: מחוון, שאלון, מבחנים סרוקים, מחכים לך, עוד לא נבדקו,
  אושרו, לא הצליחו, ✓ אישור המבחן, + הוספת הורדה, ↶ ביטול, הגדלה, לעבור לפי שאלה, בדיקה חוזרת, טבלת ציונים.
- Open decisions: B2 (which by-question mode stays), B6 (front-end base), domain/hosting/sign-in, one teacher or many.

## Brand Commitments
- Name: **בודקת**. Logo (29.12): reading glasses that read 100: the 1 in ink, the lenses and the arm in red correction ink, the word in Rubik (`mark()` in `cloud/frontend/v2/chrome.js`, the tab icon `cloud/frontend/v2/favicon.svg`, the same glasses with the arm, no square).
- Her world is a teacher grading on paper: dark header band with handwritten math symbols (∫ π √x Σ x² △ ∞ ½), red
  correction ink, the grade circled in blue, the squared paper.
- Fonts already in use: Assistant (text), Rubik (headings, logo), Caveat (handwriting and math).
- Hebrew, right to left, feminine second person, short sentences, no technical words on screen, no English words on
  screen except "Claude" and math.
- Must not look AI-made (REQUIREMENTS.md §5): no purple-blue gradients, no frosted glass, no soft shadow on everything, not
  rounded cards for everything, no huge centered marketing headline, no emoji as icons, no filler copy, not every screen
  the same card grid.

## Evidence on Hand
- The invented test kit: `python3 -I cloud/testkit/make_kit.py` → `private/kit` (8 papers, a rubric of 6 questions, "מבחן
  לדוגמה", class יא 5). Invented names only, from `app/test/make_fake_exams.py`: אדם רוזן, איתי לוי, יונתן אבוטבול,
  ליה מזרחי, מאיה כהן שלום, נועה ברק, עומר פרץ, שירה דהן.
- Screenshots of the real app on the kit: `node cloud/design/shoot.mjs` → `private/out/design/` (never in the repo).
- The per-screen review: `cloud/docs/ux-review.md`. No testimonials, usage numbers or real papers to show: do not invent any.

## Product Principles
1. **She decides.** Claude proposes, marks and explains; she approves. The interface never makes an automatic change look
   final.
2. **One next step.** Every screen has one primary action, always in the same place and colour; the rest looks secondary.
3. **The page is the work.** In review, the student's page, the margin reason and the primary action are on screen together.
4. **Nothing is lost.** Saving is silent and constant; errors say what to do and that her work is saved.
5. **Dense where she works, calm where she arrives.** The review screen is rich; the home screens are quiet.

## Accessibility & Inclusion
WCAG 2.1 AA at least; touch targets 44px or more; body text 17px or more; keyboard on the Mac (Enter approve, Esc close,
Ctrl/⌘+Z undo, arrows next answer); light and dark, following the computer or her choice (REQUIREMENTS.md §4).
