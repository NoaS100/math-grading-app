# Rules for this repo

## Page sorting must pass the fixed check

Sorting = `G.mapPrompt`, `G.mapSplit`, `G.mapCarry`, `G.mapPages` in `app/engine.js` and `mapPaper` in `app/run.js`.
Any change to these needs the check to pass **before** it is committed or put into the teacher's app.
The pre-commit hook (`.githooks/pre-commit`, turned on with `git config core.hooksPath .githooks`) refuses the commit
otherwise. Do not skip it with `--no-verify`.

How to run the check (no API key needed; Claude Code is the sorter):

1. `node eval/messy_check.js reset app`
2. For each case (`messy`, and every folder in `private/eval/real/`): `node eval/messy_check.js next app <case>` prints
   the prompt file and the images of the next call. Give them to a **fresh** subagent that reads only those files and
   writes the JSON answer to `reply.json` next to the prompt. Then `node eval/messy_check.js answer app <case> <that reply.json>`.
   Repeat until `next` says done. A new subagent for every call: it must not see other pages or the labels.
3. `node eval/messy_check.js report`: needs 100% on the invented paper and 90% of the pages on each real paper.
   It writes `eval/messy/last_check.json` (page numbers only, no student data), which the hook reads.

Cases:
- `eval/messy/`: an invented messy paper (`make_messy.py`): no names, safe to commit.
- `private/eval/real/<case>/`: real scans (`p-NN.jpg`, `labels.json`). Personal data of minors: git-ignored, never
  commit, never write names from them anywhere.
  Their `labels.json` holds `questions` as the app has them (number, topic and a short statement of the question and
  its sections, taken from the questionnaire), so the sorter gets what it gets in the teacher's app.

Never assume how students mark questions, sections or pages. Each student marks differently; the prompt must make
Claude work it out from the pages.

## Every page of a question is graded

A call takes at most `maxImages()` images (4 on her plan). A question on more pages is graded over several calls
(`G.gradeGroups`, `G.gradeMore`, `G.mergeGrade`); a call on a graded question (her comment, a second look, the
solution path) sends the pages `G.pickPages` chooses and keeps the marks of the other pages (`G.onlySent`,
`G.keepHidden`). Never cut the pages to the first images. `app/test/all_pages_test.js` (in the hook) and
`app/test/long_question_test.js` (browser, like `app_test.js`) check it.

## Other rules
- Push to `main`. Never merge `cloud` into `main`.
- No scans, graded PDFs, rubrics or student names in the repo.

## What the student crossed out is decided before grading
`gradeStudent` (app/run.js) first asks Claude, in two separate readings (`G.crossPrompt`), what the student crossed out;
only areas both readings find (`G.agreeAreas`) are not graded. On those pages grading may not add skipped areas of its own
(the teacher's report: a first attempt that was redone on another page, not crossed out, was skipped). Tests: all_pages_test.
