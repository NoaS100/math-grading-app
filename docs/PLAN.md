# Math grading app: product plan

## Who it is for

One high school math teacher in Israel (Hebrew only), not technical, on the Claude
desktop app with a **Pro** plan. Later, possibly other teachers at her school.

She already grades with a Claude skill (`skill/SKILL.md`), which works well. This app
replaces the chat around it: no uploading into long chats, no copying rules back into the
skill, no keeping grades by hand.

## The core decision: runs on her Pro plan, no API bill

An outside app cannot use a Pro subscription; the Claude API is billed separately, and
she cannot pay that. So the app is a **Claude artifact**: a page that lives inside her
Claude app and can be installed from there as a desktop app with its own window and
icon. Such a page can:

| Need | Artifact capability |
|---|---|
| Ask Claude to read scans and grade | `sample` with `images: true`; runs on the viewer's own plan |
| Keep exams, rules, grades between visits | `db` (private per-user documents) |
| Keep the scanned PDFs and finished PDFs | `assets` |
| Hand her the finished PDFs | `downloads` |
| Its own app window and icon | `desktop` (install from the Claude desktop app) |

What this changes compared with the skill:

- **No Python sandbox.** The skill draws marks with Python + Pillow. The app draws them
  in the browser (pdf.js to read the scans, canvas + pdf-lib to write the annotated PDF).
- **Claude returns data, the app draws.** Claude returns a JSON grading result per paper:
  steps, scores, deductions, marks with page coordinates, margin notes, tips, pending
  decisions, unclear readings. The app renders it. Because the marks are live objects,
  **she can click any mark to change it** (value, text, position, delete) and the grade
  updates at once, without spending any Claude usage. The skill cannot do this.
- **Placement precision** is the main technical risk. The skill places marks by looking
  at gridded crops again and again. The app can do the same through `sample` tools (page
  functions that return a zoomed crop), and she can drag any mark that lands badly.
- **Pro usage limits.** A class of 30 scanned papers may not fit in one usage window.
  The batch runs paper by paper, saves after each one, and on a rate limit shows
  "נבדקו 18 מתוך 30, ממשיך מאוחר יותר" and resumes. To be measured in the pilot.

If other teachers join later and the school can pay, the same screens can move to a real
server with the API. Only the "ask Claude" layer changes.

## The workflow (same four phases as the skill)

1. **New exam.** She drops in the שאלון, פתרון and מחוון. Claude solves every question,
   checks the model solution, turns the rubric into weights per step, and lists open
   questions. She confirms on the **אישור הבנה** (check understanding) screen: answers
   with buttons, not chat.
2. **Pilot.** She uploads the student scans (one PDF per student). The app grades two
   papers and stops for her review.
3. **Feedback.** On a paper she clicks marks to change them, decides the yellow "ממתין
   להחלטתך" items with buttons (each showing the grade under each option), or writes
   free feedback. A change that should apply to everyone becomes a rule ("להחיל על כל
   המבחנים?"), and the app re-checks the papers already graded and shows before → after.
4. **Batch.** The rest are graded in the background, with progress shown in words.

Output: per student an annotated PDF to hand back (clean copy, no yellow), and a grade
list to copy into **משוב** (Mashov, the school system). Copy as a column, in the
student order of her class list.

## Screens

| Screen (hash) | Purpose |
|---|---|
| המבחנים שלי `#exams` | Exam cards with plain-language status and one next step |
| מבחן חדש `#new` | Three drop zones (שאלון, פתרון, מחוון), button "בדוק שהבנת" |
| אישור הבנה `#understand` | Answers table, rubric weights, open questions as cards |
| מבחני התלמידים `#papers` | Upload scans, status per student, batch progress |
| בדיקת מבחן `#review` | The paper with live marks + side panel (grade, decisions, feedback) |
| טבלת כיתה `#table` | Grades, copy for משוב, download all PDFs |
| הכללים שלי `#rules` | Her rules in plain Hebrew, with the date and the case behind each |

UX rules: Hebrew RTL throughout; large type; one primary button per screen; no
technical words (no "API", "token", "skill", "JSON"); every wait shows real progress;
nothing she does is lost if she closes the window.

## Rules as data

The skill's Part A (rules R1–R12, G1–G9, P1–P14, decisions) becomes a list of rule
records in `db`: id, topic, text, deduction, how it is shown, the case, date, status
(confirmed / waiting for her). The grading prompt is built from the confirmed rules plus
the exam's own decisions. Her feedback adds or edits rules; she never edits a file.

## Privacy

Student papers are personal data of minors. Data stays in her own private artifact
storage (`data/users/<her id>/`), names appear only in her outputs, test fixtures in this
repo are anonymized, and nothing is shared unless she shares it.

## Build order

1. **Clickable prototype** (`prototype/index.html`): every screen, fake data, no Claude
   calls. Goal: she tries it and says what confuses her. ← current
2. **Grading engine spike**: one real anonymized paper. Prompt from the skill's rules,
   JSON result schema, placement via crops, browser rendering of the annotated PDF.
   Compare against a PDF her current skill produced. Measure Pro usage per paper.
3. **Real app, phase 1–2**: exams, uploads, understanding check, pilot of two papers,
   clickable marks, PDF export.
4. **Feedback → rules**, regrade with before → after.
5. **Batch** with pause/resume on usage limits, class table, copy for משוב.
6. Install as desktop app, polish, her first real exam.

## Needed from the teacher

- One complete anonymized set: שאלון, פתרון, מחוון, 2–3 student scans, and one finished
  PDF from the current skill to compare against.
- Feedback on the prototype, ideally watching her use it once without help.
