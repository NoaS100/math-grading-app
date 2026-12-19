# math-grading-app · בודקת

A Hebrew app that helps a high school math teacher grade scanned exam papers with Claude,
built around her existing grading skill.

| Path | What it is |
|---|---|
| `docs/PLAN.md` | What we are building and why. Start here |
| [Teacher's guide (Hebrew)](https://claude.ai/artifact/ByAvXGGYuYacq8YE5AdYaC) | Step-by-step guide for the teacher, with the app's exact button names |
| `app/` | **The real app (v1)**: `index.html`; the app in plain scripts that share one scope, loaded in this order: `core.js` (helpers, saved data, asking Claude), `run.js` (the grading run, the second look), `screens-exam.js`, `screen-exam.js`, `screen-paper.js`, `screens-people.js`, `screen-rules.js`, then `start.js` (routing, reports, start; it names every screen, so it comes last); `engine.js` (pages, prompts, scoring, drawing the red marks, PDF), `rules.md` (Part A of the skill) |
| `app/test/` | Runs the whole app in a headless browser with a stand-in for Claude |
| `spike/` | The one-question test page that proved the grading engine |
| `prototype/index.html` | Clickable prototype of every screen. Sample data, Claude not connected |
| `skill/SKILL.md` | The teacher's grading skill: the source of truth for the grading rules |

## How to run it

**App:** https://claude.ai/artifact/HaP5RsgRaQ9mPKZjDmeAsW
**Guide for the teacher (Hebrew):** https://claude.ai/artifact/ByAvXGGYuYacq8YE5AdYaC

Both start private to the account that made them. To give them to the teacher, share each one with
her from its Share menu. She then opens the app link from the Claude desktop app, signed in to her
own account: her work runs on her own plan and is saved only in her own space.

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

### Setting it up on the teacher's computer

1. **Share both links with her** (app and guide), from each one's Share menu. Your copy stays the one you
   update: every change reaches her through the same link.
2. **On her computer**, in the Claude desktop app, signed in to **her** account, open the app link. Check
   that there is no yellow "no connection to Claude" bar, and that **המבחנים שלי** is empty (her space is
   separate from yours). Bookmark it.
3. **Bring in her current rules.** Her skill (`math-exam-grading`) is where the rules live, and she may have
   added rules since this repo's copy. Get her latest SKILL.md: if chats grading without the app ended
   without saving, open each one and ask Claude for the complete updated skill file ("Updating this
   skill"), then save it to the skill in Settings. In the app: **הכללים שלי → עדכון מקובץ הסקיל** →
   choose that SKILL.md (or the skill's .zip). The app shows how many rules it found and which are new.
4. **Allow Claude** the first time it asks (on the first rubric).

Keeping it in step afterwards:
- **Rules learned in the app → the skill:** **הכללים שלי → העתקת הכללים שלי, להכנסה לסקיל**, paste in a
  new chat, save the file Claude returns to the skill, then load it back with **עדכון מקובץ הסקיל** and
  answer **כן, להשבית כאן** (the rules are now in the skill, so they are not counted twice).
- **Rules learned in a chat → the app:** save the updated skill, then **עדכון מקובץ הסקיל**.
- **A new rubric:** a new exam (**+ מבחן חדש**). A changed rubric for an exam already started: the exam's
  **המחוון** screen → **החלפת קובץ המחוון**. Papers already graded keep their grade until regraded.
- **Papers graded in a chat** stay there (their PDFs are what she returns). To finish a class in the app,
  make the exam in the app and upload only the papers not yet graded; the app's average then covers those.
- Send `skill/SKILL.md` here when it changes, so the app's built-in copy (`app/rules.md`, Part A) can be
  refreshed too. It is only the fallback for someone who never loaded a skill file.

### Trying it now, on real papers

Use your own account first, so the teacher gets something already checked. It uses your Claude plan's usage.

1. Note your usage now: in Claude, **Settings → Usage**.
2. Open the app link above in the Claude desktop app (or claude.ai in a browser). Allow Claude when asked.
3. **+ מבחן חדש** → the rubric .docx → **Claude, תקרא את המחוון**. Check the table against the rubric:
   question 2 should read א(1) 15%, א(2) 10%, ב 20%, ג 30%, ד 25%.
4. Pick 3 questions, answer Claude's questions, **הכל נכון, אפשר להתחיל**.
5. Upload the two scanned papers (one PDF per student) → **בדיקת 2 מבחנים ראשונים**. Note the time.
6. Compare each paper with the PDF the skill produced for it. For student 1 the skill gave 81
   (question 2: 75%, question 4: 75%, question 6: 91%). Question 6's pages are scanned in reverse order
   and the page marked "לא להגשה" must not be graded.
7. On one paper: change a deduction, drag a mark, add one, decide the yellow items, send a comment to
   Claude, approve. Then **טבלת ציונים**, copy the grades, and download the ZIP.
8. Note your usage again.

Worth writing down for each paper: minutes, usage used, the grade vs. the skill's, marks that landed in
the wrong place, and anything on screen that was confusing. When done, **מחיקת המבחן כולו** at the bottom
of the exam screen removes the exam and its scans.

**The prototype** (sample data, nothing connected): open `prototype/index.html` in a browser, or
```bash
python3 -m http.server 8000 --directory prototype
```

### Students, levels and groups

In Israeli high-school math a homeroom class (כיתת אם) mixes students of 3, 4 and 5 units;
for math they split into study groups by level. The teacher teaches one group at one level,
drawn from several homerooms. So the app keeps:

- **People** (`people/{id}`): one per student, with `name`, `units` (the level now, with
  `unitsLog` when it changes during the year), `homeroom` (only used to sort the grades table),
  private `notes`, `active` (false = left the group; papers are kept), and an optional `summary`
  of recurring mistakes that Claude writes from the deductions (text only, no page images).
- **Exams** carry their own `units`: one exam is one questionnaire for one level.
  Each paper (`exams/{id}/students/{sid}`) points to its person by `pid`.
- **Uploading**: one PDF per student into the exam of that level. File names are matched to
  people; exact matches go straight in, and anything unsure (a partial name, a different level,
  a student who already has a paper there) is shown in a "whose paper is this?" list first.
  Papers uploaded before people existed get their person by exact name (`syncPeople`).
- The exam screen lists students of that level who have no paper yet. The grades table sorts
  either by name across the group or by homeroom, to match how the teacher's grade system lists them.

## Student data

Exam scans and graded papers contain names of minors. They never go into this repo:
`private/` is git-ignored for local test files, and test fixtures that are committed must
be fully anonymized (image header cropped, PDF metadata cleared).
