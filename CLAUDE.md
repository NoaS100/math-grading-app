# בודקת: rules for working in this repository (branch `cloud`)

Read this first. Product requirements: `cloud/docs/REQUIREMENTS.md`. Which job goes to which model, now or in a batch: `cloud/docs/MODELS.md`. Tasks: `cloud/docs/TASKS.md`. Plan and decisions:
`cloud/PLAN.md`. The order of work and which model does what: `cloud/FLOW.md`. Tools and skills: `cloud/docs/TOOLS.md`.

## What this is
A Hebrew (RTL) app that helps a high-school math teacher in Israel grade scanned exams with Claude. Two versions live here:
- `app/`: **the artifact the teacher uses today**, inside Claude. Its source of truth is the `main` branch, worked on in another
  session. On `cloud`, `app/` must stay identical to `main`: never edit it here; bring changes in with `git merge origin/main`.
- `cloud/`: the cloud version (own site, backend, Claude API). Nothing is deployed yet.

## Hard rules
1. **Student data never enters the repo**: no scans, PDFs, `.docx`, zips, screenshots of real papers, real student or teacher
   names. `private/` is git-ignored (local test files, test output). Fixtures use only the invented names in
   `app/test/make_fake_exams.py`; the test kit (`cloud/testkit/make_kit.py`) is generated into `private/kit`.
2. **No grade changes without the teacher.** Any automatic change to a paper she opened or approved is a proposal she accepts
   (`cloud/PLAN.md` §9). Approving never changes a grade.
3. **Claude is called only by the server**; no API key in the browser, in the repo, or in env files. Model ids are host settings
   (`BODEKET_MODEL_COMPLEX`, `BODEKET_MODEL_DEFAULT`), never written in code, docs, commits or comments.
4. **No network calls to Claude in tests.** Tests use `FakeClaude` (`cloud/backend/src/claude.js`).
5. **Work on branch `cloud` only**, push to `cloud`, never open a pull request unless the owner asks.
6. **Do not publish or edit the teacher's artifact, and do not write to its db.**

## Commits
`git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit`, a message that says what changed and why, ending with
the `Co-Authored-By:` trailer the session gives. No model names anywhere else.

## Layout
| Path | What |
|---|---|
| `cloud/shared/` | the pure grading logic, **generated** from `app/engine.js` by `build.mjs` (never edit `grader.cjs` or `test/`) |
| `cloud/backend/src/` | `server.js` (HTTP, static files), `store.js` (encrypted storage), `jobs.js` (queue), `grading.js`, `home.js` (the home's summary), `people.js` (the class list, matching files to students), `groups.js` (study groups across their exams), `reading.js` ("בכתב ברור"), `backup.js` (sealed backups and restore), `snap.js` (marks onto their line of ink, the artifact's G.snap), `alerts.js` (errors by kind only, to a webhook), `libs.js` (pdf.js, pdf-lib, JSZip and KaTeX at /lib/, from `cloud/frontend/vendor`, checked by sha256), `usage.js` (what the work cost, in her words), `batch.js` (grading through the Message Batches API), `corrections.js` (§9), `survey.js` (§10), `compat.js` (phase-0 bridge, §12), `claude.js` (fake and real client), `prompts.js` (cloud-only prompts) |
| `cloud/frontend/legacy/` | phase 0: `platform.js` gives the app's screens their platform over the backend; `byquestion.js` the cloud's by-question screens (off unless `BODEKET_CLOUD_BYQ=1`); `batch.js` "בדיקת כל השאר עד מחר, בחצי מחיר" (grades as `gradeStudent` does, step by step for the class, through the Message Batches API) |
| `cloud/frontend/` (rest) | the skeleton's own screens at `/skeleton/` (tests the new API; not the teacher's UI) |
| `cloud/api/openapi.yaml` | the API contract; `x-skeleton: true` marks what is served, and a test keeps them in step |
| `cloud/docs/` | requirements, tasks, tools, the UX review and the design audit; `SCALE.md` (growing to many teachers, `cloud/backend/load.mjs`), `LEGAL.md` (before going live: what is done, the questions for a lawyer) |
| `cloud/design/` | B3/B4 mockups (static HTML, kit content only) and the screenshot scripts; pictures go to `private/out/design/` |
| `cloud/frontend/ui/` | the design system (B5), shared by the screens and the mockups: `tokens.css` (light and dark), `grade.css` (the screen styles), `icons.js` (line icons). `cloud/design/system/index.html` shows every component; `DESIGN.md` describes it |
| `cloud/frontend/v2/` | the new screens on the API (B7), at `/v2/`: by question first; `chrome.js` the top line of every screen (the logo goes to דף הבית, `map.js`; the site's menu; "דיווח על תקלה", read by the owner in #/admin); a tools column only on the screens with tools; `cheer.js` the small moment when a paper or a class is done (never red; nothing with less motion); `legal.js` the privacy, terms and accessibility pages (change them when what is stored or sent changes). The fonts are ours (`ui/fonts/`, OFL): no screen loads from Google |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/` | what Impeccable reads: product truth and the incumbent visual system |
| `.claude/` | third-party design skills (Impeccable, Sumi, jakubkrehel/skills), pinned and read before they came in: `.claude/THIRD_PARTY.md`. Use them on the test kit only |

## Before every commit
```bash
node cloud/shared/build.mjs --check && node cloud/shared/run-tests.mjs     # the copy matches app/, its unit tests pass
node --test cloud/backend/test/*_test.mjs                                   # backend, contract, corrections, survey, the security checklist (images_test and snap_test need sharp: LIBS=<node_modules with sharp>)
node cloud/frontend/test/ui_test.mjs                                        # skeleton screens (Playwright)
LIBS=<same> node cloud/frontend/test/v2_test.mjs                            # the new screens at /v2/ (Playwright; without LIBS the PDF step is skipped)
LIBS=<same> node cloud/frontend/test/bys_test.mjs                           # the new by-student screen (Playwright; without LIBS the download step is skipped)
LIBS=<same> node cloud/frontend/test/home_ui_test.mjs                       # "המבחנים שלי" at /v2/ (Playwright; without LIBS the ZIP step is skipped)
LIBS=<same> node cloud/frontend/test/setup_ui_test.mjs                      # setting up an exam at /v2/#/new (Playwright; with LIBS the rubric is a PDF)
LIBS=<same> node cloud/frontend/test/students_ui_test.mjs                   # "התלמידים" at /v2/#/students (Playwright; without LIBS the ZIP step is skipped)
node cloud/frontend/test/exam_ui_test.mjs                                   # the exam page at /v2/#/e/{eid} (Playwright)
node cloud/frontend/test/usage_ui_test.mjs                                  # "כמה עבד Claude" at /v2/#/usage (Playwright)
LIBS=<same> node cloud/frontend/test/grades_ui_test.mjs                     # the grades table at /v2/#/e/{eid}/grades (Playwright; without LIBS the ZIP step is skipped)
node cloud/frontend/test/upload_ui_test.mjs                                 # uploading the papers at /v2/#/e/{eid}/upload (Playwright)
node cloud/frontend/test/policy_ui_test.mjs                                 # "איך אני בודקת" at /v2/#/rules (Playwright)
node cloud/frontend/test/settings_ui_test.mjs                               # "הגדרות" at /v2/#/settings (Playwright)
node cloud/frontend/test/groups_ui_test.mjs                                 # "הקבוצות" at /v2/#/groups (Playwright)
node cloud/frontend/test/signin_ui_test.mjs                                 # signing in, and the owner's codes at /v2/#/admin (Playwright)
node cloud/frontend/test/survey_ui_test.mjs                                 # "לפני שמתחילים": the class survey before each question (Playwright)
node cloud/frontend/test/legal_ui_test.mjs                                  # פרטיות, תנאי שימוש, הצהרת נגישות; no request leaves the site (Playwright)
node cloud/frontend/test/cheer_ui_test.mjs                                  # the moment at the end: a ✓ for a paper, confetti for the class, none with less motion (Playwright)
node cloud/frontend/test/chrome_ui_test.mjs                                 # every screen's top line: בודקת → דף הבית, the menu, דיווח על תקלה, tools only where there are tools (Playwright)
node cloud/frontend/test/working_ui_test.mjs                                # "עכשיו:" while the rubric is read and the class is graded, with a slow fake Claude (Playwright)
node cloud/frontend/test/decisions_ui_test.mjs                              # by question: a yellow decision with no place, her own score, a hard-to-read line and her reading (Playwright)
node cloud/frontend/test/byq3_ui_test.mjs                                  # by question, round 3: "השאלה במבט אחד", the page as returned, the decision beside it, a student taken out, the margin text, "מה יקרה", the folded list (Playwright)
AXE=<axe.min.js> node cloud/frontend/test/crawl.mjs <outdir>                # every /v2/ screen and link: errors, failed requests, overflow, and with AXE accessibility (a map, not a test)
LIBS=<node_modules with pdfjs-dist@3.11.174 pdf-lib@1.17.1 jszip@3.10.1> node cloud/frontend/test/app_bridge_test.mjs   # the real app on the backend (needs private/kit)
LIBS=<same> node cloud/frontend/test/batch_bridge_test.mjs   # the batch button: the same grades as the regular run
```
Say in the report which of these ran and what they printed. A UI change gets screenshots at 1920×913 and at phone size
(390×844), looked at, not only taken.

## After merging `main`
`cloud/scripts/sync-main.sh` does all of this in one command. By hand: run `node cloud/shared/build.mjs`. If it stops with "uses G.x, which stays in the browser", read `G.x` in `app/engine.js`: if it
does not touch the DOM or a canvas, add it to `KEEP`; otherwise the server needs its own version. Then run all the tests. Two things a merge often brings:
- a new job in `TIER` (`app/core.js`): add it to `TIER` in `cloud/backend/src/claude.js` (`contract_test` fails until you do);
- a change in `gradeStudent` (`app/run.js`): `cloud/frontend/legacy/batch.js` does the same steps, and `batch_bridge_test` fails
  until it does them the same way again;
- a new request to Claude: the real-app browser test shows a 502 in the page. Give `FakeClaude` an answer for it (by a marker
  in the prompt) and give `guessJob` in `compat.js` its job name.

## Writing for the teacher
Hebrew, short sentences, feminine second person, the button names exactly as in the app and the teacher's guide. No technical
words on screen. No screen names Claude (the owner, 28.12): the work is said impersonally, "נבדק", "בבדיקה", "הובן מהמחוון",
"נקרא" (the one exception: pointing her to a chat with Claude to build a rubric). Never show a student's name to Claude; prompts say "תלמיד/ה".

## Rules that come from `main` (for `app/` and `eval/`)
`main` has its own `CLAUDE.md`; these parts of it hold here too, because `app/` and `eval/` come from `main` unchanged:
- **Page sorting** (`G.mapPrompt`, `G.mapSplit`, `G.mapCarry`, `G.mapPages` in `app/engine.js`, `mapPaper` in `app/run.js`)
  is changed only on `main`, and only after its fixed check passes (`eval/messy_check.js`, see `eval/README.md`).
  `.githooks/pre-commit` runs `app/` tests and `node eval/messy_check.js gate`; never skip it with `--no-verify`.
- **Every page of a question is graded** (`G.gradeGroups`, `G.gradeMore`, `G.mergeGrade`, `G.pickPages`): never cut pages
  to the first images. The cloud's server grading (task C1) must keep this.
- **Crossed-out work is decided before grading**, by two readings that must agree (`G.crossPrompt`, `G.agreeAreas`).
- `eval/messy/` is an invented paper, safe to commit. `private/eval/real/` holds real scans: never commit, never copy names.
- `main`'s "push to `main`" is for that branch; here it is `cloud`. Never merge `cloud` into `main`.
