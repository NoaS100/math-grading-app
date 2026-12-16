# math-grading-app · בודקת

A Hebrew app that helps a high school math teacher grade scanned exam papers with Claude,
built around her existing grading skill.

| Path | What it is |
|---|---|
| `docs/PLAN.md` | What we are building and why. Start here |
| `app/` | **The real app (v1)**: `index.html`, `app.js` (screens, saved data, the grading run), `engine.js` (pages, prompts, scoring, drawing the red marks, PDF), `rules.md` (Part A of the skill) |
| `app/test/` | Runs the whole app in a headless browser with a stand-in for Claude |
| `spike/` | The one-question test page that proved the grading engine |
| `prototype/index.html` | Clickable prototype of every screen. Sample data, Claude not connected |
| `skill/SKILL.md` | The teacher's grading skill: the source of truth for the grading rules |

## How to run it

**The app:** open the artifact "בודקת: בדיקת מבחנים במתמטיקה" from the Claude desktop app, signed in to
the teacher's account. It needs nothing else: Claude's work runs on her own plan (no API key, no
server), her exams and papers are saved in her private space on Claude, and nothing is shared.
The first time it asks Claude for something, Claude asks her to allow it.

The flow, as she sees it:
1. **מבחן חדש**: name, class, date, and the rubric (.docx). Claude reads it and shows how it understood
   each question, with at most a few questions for her. She confirms.
2. **מבחנים סרוקים**: one PDF per student (the file name becomes the student's name).
3. **בדיקת 2 מבחנים ראשונים**: Claude finds which question is on which page, then grades each question.
4. **Review**: red marks are clickable. Change a deduction's amount, move it, delete it, or add one by
   clicking on the paper. Yellow items are decisions waiting for her. She can write Claude a comment in
   plain words ("no partial credit for a sketch"); Claude regrades that question and offers to save it
   as a rule for all future grading.
5. **אישור** → the next paper. Then **בדיקת כל השאר** for the rest of the class. If her Claude usage
   limit is reached, the run stops, keeps everything graded so far, and continues later from the same place.
6. **טבלת ציונים**: grades rounded up, sorted א״ב; copy the grades column into משוב; download all
   approved papers as one ZIP of PDFs to return to the students.

Without Claude the app files can also be opened from a local server, but nothing works except loading:
it needs the Claude runtime for saving and grading. `app/test/README.md` shows how to run it with a stand-in.

**The prototype** (sample data, nothing connected): open `prototype/index.html` in a browser, or
```bash
python3 -m http.server 8000 --directory prototype
```

## Student data

Exam scans and graded papers contain names of minors. They never go into this repo:
`private/` is git-ignored for local test files, and test fixtures that are committed must
be fully anonymized (image header cropped, PDF metadata cleared).
