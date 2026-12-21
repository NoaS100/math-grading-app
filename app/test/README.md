# Testing the app without Claude

`mock.js` stands in for the Claude runtime: an in-memory database, file storage, downloads, and a fake
`sample` that returns canned answers (`q2.json` for every question). `app_test.js` drives the whole flow in
a headless browser: new exam → upload papers → pilot of 2 → edit marks → feedback → approve → usage-limit
pause and resume → grades table → ZIP → rules.

Real papers are personal data, so they are not in the repo. To run the test, make a folder that serves the
app files next to your own test files, and point `URL` at it:

```
serve/
  index.html engine.js rules.md core.js run.js screens-exam.js screen-exam.js
  screen-paper.js screens-people.js screen-rules.js start.js   (links to app/)
  rubric.docx                             (a rubric)
  s1.pdf                                  (a scanned paper)
  q2.json                                 (one graded question in the result format)
  SKILL.md                                (link to skill/SKILL.md, for the skill-update step)
```

```bash
python3 -m http.server 8766 --bind 127.0.0.1 --directory serve
```

```bash
LIBS=/path/to/node_modules URL=http://127.0.0.1:8766/ node app/test/app_test.js
```

`LIBS` holds pdfjs-dist@3.11.174, pdf-lib@1.17.1 and jszip@3.10.1 (the test serves them in place of the CDN).
Screenshots and the downloaded PDF go to `private/out/app/` (git-ignored).

## The review screen, over many fake papers

`review_test.js` acts like a teacher on the review screen. It grades 8 fake papers with varied answers
(`window.__vary` in `mock.js`: clean, unanswered, unclear handwriting, crowded marks, a box off the page,
a mark on a part that does not exist, a mark with no place), then on each paper changes amounts, moves
marks to other steps, edits texts (Hebrew, empty, long, markup), drags and resizes boxes (also off the page),
deletes with the button and the keys, adds deductions, decides, changes decisions, switches 3/5 questions,
does 40 random actions, undoes everything, leaves and comes back. It also tries the step points by hand,
"Claude read it right", "put it back" after a comment, a decision answered in her own words, approve and
cancel, the keyboard, a phone-sized window, and an axe-core accessibility scan in both themes. Its last sections
cover score changes and their marks, old renames, and the bin: a deleted paper or exam comes back, a paper
moves to another exam, and the app warns when it is open in two windows.

After every action it checks that the grade on screen, the saved paper and the panels agree, that no step
is below 0 or above its weight, that deductions on a step do not add up to more than it is worth, and that
every mark has a page, a box on the page and a line in its panel. It lists every problem it finds and
writes them to `private/out/review/problems.txt`, with screenshots.

```bash
python3 -I app/test/make_fake_exams.py private/fake
```

Link `private/fake` into `serve/` as `fake/`, and add axe-core to `LIBS` for the accessibility scan:

```bash
LIBS=/path/to/node_modules URL=http://127.0.0.1:8766/ node app/test/review_test.js
```

`line_test.js` checks the line of papers not yet checked, on a phone-sized screen: "לבדוק עכשיו" checks that
paper only, dragging a row moves it in the line, a call that breaks while she is out of the app leaves the paper
in line and grading goes on when she is back, and "לנסות שוב" on a failed paper checks it right away. It also checks that grading and finding
the questions ask the strongest model, and that the usage screen (`#usage`, "כמה עבד Claude") counts the calls.

```bash
LIBS=/path/to/node_modules URL=http://127.0.0.1:8766/ node app/test/line_test.js
```

`grade_test.js`, `decisions_test.js` and `rules_for_test.js` need no browser. `grade_test.js` checks the grade
under each exam's own weighting: tracks, points per question, an accommodation, and the best questions
counting when a student answered one too many.

```bash
node app/test/grade_test.js
```

## reports_test.js

Fixes for the teacher's first problem reports: Hebrew headings such as "שאלה 1: 96%" keep their order, her margin text shows also with no deduction, marks she placed stay after Claude answers a comment, and a formula beside a mark (1/2, x^2, √(x+1), ∫_(0)^(2) f(x)dx) is read for setting as in Word.

```
node app/test/reports_test.js
```

To run only some sections after the setup: `ONLY='score changes|names'` (a regular expression on the section titles).
The other sections print as skipped.

## marks_rule_test.js

The one rule for lost points: every point lost has a deduct mark on the page and a reason in the margin.
`G.normalize` adds a mark (flagged `auto`) where a score dropped with no mark, shrinks marks that took more
than the step lost, and the margin lines are numbered ①, ② in reading order.

```bash
node app/test/marks_rule_test.js
```

`skill_copy_test.js` checks that `app/skill.md` (the skill file בודקת gives her to download, "להוריד את הסקיל
המעודכן") is the same as `skill/SKILL.md`, and that its Part A is `app/rules.md`. After the skill changes, copy it:
`cp skill/SKILL.md app/skill.md`.
