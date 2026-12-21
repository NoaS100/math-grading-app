# בודקת in the cloud: the plan

## תקציר בעברית

**מה:** להעביר את בודקת מ־artifact של Claude לאתר משלה, בדומיין משלה, עם שרת (backend) וממשק (frontend) נפרדים
ו־API מוגדר ביניהם (`cloud/api/openapi.yaml`). Claude נקרא ישירות דרך ה־API, רק מהשרת.

**למה:** היום בדיקה נעצרת כשהמורה סוגרת את הדף. בענן הבדיקה רצה בשרת כ"משימה" (job), ממשיכה כשהדף סגור, מחכה לבד
כשמגיעים למגבלת השימוש וממשיכה, ומתחילה מחדש מאותו מקום אחרי תקלה או עדכון.

**מה כבר יש בענף `cloud`:** שלד שרץ על המחשב בלי מפתחות ובלי רשת: שרת Node בלי תלויות, אחסון מוצפן, תור משימות,
Claude מדומה, ממשק בעברית מימין לשמאל, ובדיקות. לוגיקת הבדיקה הטהורה הועתקה מ־`app/engine.js` (בלי לשנות אותו)
למודול משותף, וכל בדיקות היחידה שלה עוברות עליו. ה־artifact של המורה לא השתנה.

**פרטיות:** אלה סריקות של מבחנים של קטינים. התוכנית: לשמור רק את מה שצריך (בלי קובצי PDF ו־Word, בלי שמות בבקשות
ל־Claude), להצפין במנוחה ובתעבורה, למחוק אחרי זמן קבוע, ולבדוק עם איש/אשת מקצוע את חוק הגנת הפרטיות, תיקון 13,
ותקנות אבטחת מידע 2017. אין כאן מסקנות משפטיות, רק רשימה של מה לבדוק.

**עלות משוערת של Claude:** בערך 0.7–1.3 דולר למבחן (לפי הגדלים שהאפליקציה מודדת היום), כלומר עשרות עד מעט יותר
ממאה דולר בחודש למורה אחת, ואלפי דולרים בחודש ל־50 מורים. אחסון: 10–60 דולר בחודש למורה אחת.

**גלגול תיקונים במחוון (סעיף 9):** שום ציון לא משתנה בלי אישור שלה. מבחן שעוד לא נפתח מתעדכן ומסומן, עם „להחזיר
כמו שהיה”; מבחן שנפתח או אושר מקבל רק הצעה ב„מחכים לך” (ציון ישן ← חדש), וכרטיס אחד מסכם. תמיד שני מבחנים מוכנים
ומעודכנים לפניה. תיקון מכני (משקל של סעיף) מחושב בקוד בלי Claude; תיקון במילים עובר קודם מסנן זול (לא / כן / אולי),
ורק „כן” ו„אולי” מגיעים למודל החזק עם הדפים. הסיכון: שהמסנן יגיד „לא” בטעות. לכן מודדים אותו קודם על התיקונים שכבר עשתה.

**החלטות שלך (לא הוחלטו כאן):** שם הדומיין, איפה לארח, איך נכנסים, מי משלם על Claude, מורה אחת או הרבה.
הרשימה המלאה בסוף.

---

## 1. Where we are

The artifact (`app/`) is a set of plain scripts that share one scope and run in the teacher's browser inside Claude:

| Today, in the artifact | Where it lives |
|---|---|
| Documents (exams, papers, people, rules, settings, usage) | the artifact db: `data/users/<uid>/app/...` |
| Page images | artifact assets |
| Calls to Claude | `sample` capability, `modelTier` complex/default, on her own Claude plan |
| The grading run | `run.js`, in the open tab. Closing the tab, the computer sleeping, or an update stops it |
| Grading logic | `engine.js`, mostly pure functions on `window.Grader` |

It stays live for the teacher. Rule and bug fixes go to `main` (in another session); `app/` on this branch is kept equal to `main`
and only changes by merging `main` in.

## 2. Architecture

```
 browser (her Mac, her iPhone)                    the cloud
 ┌──────────────────────────┐   HTTPS + session   ┌─────────────────────────┐
 │ frontend: static files    │ ──── /api/v1 ────▶ │ backend: API             │──┐
 │  - renders the PDF to     │                    │  - checks who she is     │  │ jobs
 │    page images (pdf.js)   │                    │  - her data only         │  ▼
 │  - .docx → text           │                    └──────────┬──────────────┘ ┌──────────────┐
 │  - draws marks, PDF, ZIP  │                               │                │ worker(s)    │──▶ Claude API
 │    (G.render, as today)   │                               ▼                │ grading loop │   (only here)
 └──────────────────────────┘                    ┌─────────────────────────┐ └──────┬───────┘
                                                   │ Postgres: documents, jobs│◀──────┘
                                                   │ object storage: pages    │
                                                   │ (both encrypted)         │
                                                   └─────────────────────────┘
```

**Backend.** Node 22 (the same language as the engine, so the grading logic is shared, not rewritten). The skeleton has no
dependencies; for production, add only what earns its place: `pg` (Postgres), an S3 client, `sharp` (image crops), the
Anthropic SDK, and a sign-in library. One codebase, two process types: `web` (the API) and `worker` (jobs).

**Frontend.** Static files, no build step, the same habits as `app/` (plain modules; text always inserted as text; Hebrew RTL).
The screens of `app/` move over one at a time, replacing `A.db` / `A.assets` / `ask()` with calls to `api.js`. Work that needs a
canvas stays in the browser in phase 1: PDF → page images (pdf.js), .docx → text (`G.docxText`), drawing the red marks
(`G.render`), the student's PDF and the class ZIP. This also keeps the original PDF and the Word file off the server.

**Shared module.** `cloud/shared/grader.cjs` holds the pure part of `engine.js` (prompts, positions, marks, decisions, scoring,
math text: 58 of its 84 top-level statements). It is **generated** by `cloud/shared/build.mjs`, which copies the statements
unchanged; `build.mjs --check` fails when `app/engine.js` changed on `main` and the copy was not rebuilt. The six unit-test files
that need no browser are copied the same way and run against the copy (86 checks). When the cloud version becomes the only
version, the direction flips: the shared module becomes the source and `app/` retires.

What is not in the shared module yet and has to be ported (it lives in `run.js` and the screens, not in `engine.js`):
`herWay` (her corrections rolling forward), `refreshUnseen`, the second look and class comparison (`runCheck`), rule suggestions,
summaries, `healPositions`. They move into `cloud/backend/src/grading.js` with tests, one at a time.

**Storage.**
- *Documents:* Postgres, one table per kind (exams, papers, people, rules, settings, usage, jobs) with `teacher_id` on every row
  and row-level security as a second guard. Papers keep `results` as JSONB, as today. A `version` column gives the
  "open in two windows" protection the artifact warns about (409 instead of losing her work).
- *Page images:* object storage (S3 or compatible), one private bucket, keys `t/<teacher>/pages/<id>`, never public; the API
  streams them after checking who asks. No PDFs, no .docx.
- The skeleton keeps both on local disk behind the same interface (`store.js`), every file AES-256-GCM encrypted.

**Jobs (runs that keep going when the browser closes).** Every call to Claude happens inside a job: rubric understanding,
grading runs, her comment on a question, rubric fixes, the second look, summaries, rule suggestions. A job is a row:
`queued → running → done | failed | cancelled`, or `waiting` when Claude's rate limit is hit (it resumes by itself at
`resumeAt`, which replaces the artifact's "every 20 minutes for 8 hours while the window is open"). Every graded question is
saved the moment it is graded, so a job that stops (crash, deploy, limit) continues where it was and never pays twice.
One job at a time per teacher keeps her papers in her order. Production: Postgres `SELECT … FOR UPDATE SKIP LOCKED` (or pg-boss),
so no separate queue service is needed. The frontend polls `GET /jobs/{id}`; server-sent events later.

**Auth.** One session per teacher; every query is scoped to her id. The skeleton uses fixed development tokens. The real sign-in
is an open decision (§8). Admin (the owner) can write update notices and read problem reports, and cannot read teachers' exams
through the API.

**Claude.** Called only by the worker, with the API key in the host's secret manager. Model per job starts from `TIER` in
`app/core.js`, unchanged:

| Job | Today (`TIER`) | Starting model | Effort |
|---|---|---|---|
| grade, map, fix, compare, reread, feedback, understand | complex | the strongest current model | high |
| path, rules, summary, student | default | the current everyday model | medium |

The model ids are host settings, not code (`BODEKET_MODEL_COMPLEX`, `BODEKET_MODEL_DEFAULT`; `modelsFrom` in
`cloud/backend/src/claude.js`), each with an effort, and can be overridden per job (for example, to try the
everyday model on `map` after measuring that it finds the questions as well). Every call records the API's own token counts
(input, output, cache reads) and cost per job, exam and model, replacing the artifact's estimates.

Things the real client must handle (in `AnthropicClaude`, written but not run in this skeleton): streaming for long answers;
`stop_reason` `refusal` and `max_tokens`; typed errors (rate limit → the job waits); prompt caching (§5); images cropped to exactly
the size Claude sees (`G.fitClaude`) so its pixel positions map back to the page — this needs `sharp` on the server (the skeleton
passes whole pages through).

## 3. Privacy and data protection

These are scans of minors' exams: their handwriting, usually their name at the top of the page, grades, the teacher's
deductions and comments, and her private notes on students. Nothing below is a legal conclusion; it lists what the design does
and what a professional must confirm.

**What the design does**
- *Data minimization.* The scanned PDF stays on her computer: only page images are uploaded. The rubric .docx becomes text in the
  browser. Claude never gets a student's name in the prompt (`studentLabel: 'תלמיד/ה'`, and the prompts tell Claude never to write a
  name it sees). Logs never hold page images, results or names (ids only). Problem reports keep their existing rule: no student names.
  To consider: blurring the name area at the top of each page before it is stored or sent to Claude (the question number is also at
  the top, so this needs a test on real layouts).
- *Encryption.* TLS everywhere. At rest: the provider's encrypted disks, database and bucket with a managed key (KMS), and on top,
  application-level encryption of page images and results with a per-teacher data key, so a leaked backup or bucket listing shows
  nothing readable. The skeleton shows the mechanism (AES-256-GCM per file, the key outside the data folder).
- *Isolation.* Every row and object is keyed by teacher; the API cannot name another teacher's data (404, tested).
- *Retention and deletion.* Kept from the artifact: the bin, and the 30-day purge of papers and exams together with their page
  images (tested). Added: deleting the account deletes everything at once (tested); a retention period for whole exams to decide
  (for example, page images deleted N months after the school year ends, grades kept); backups expire after a set number of days, and the
  privacy notice says so; Claude API inputs and outputs follow Anthropic's retention for API customers (to check, see below).
- *Access and audit.* No one reads her exams through the product, the owner included. Access to production data is logged; support
  needs her consent, per case.

**To check with a professional (privacy lawyer / data-protection adviser)**
1. **Who is the controller ("בעל מאגר").** The teacher, the school, the owner of the app, or the Ministry of Education. This decides who
   must approve the use, who signs what, and whether the school's or Ministry's rules on cloud and AI tools for student data apply
   (Ministry of Education circulars on privacy and information security in schools).
2. **The Privacy Protection Law, 5741-1981, as amended by Amendment 13** (in force from August 2025): whether this database needs
   registration or notification, the definitions of especially sensitive information as they apply to minors' assessments, the duty
   to inform (what students and parents are told), and who the database manager/security officer must be.
3. **The Privacy Protection (Data Security) Regulations, 5777-2017:** which security level the database falls under (basic, medium or
   high, by the kind of data, the number of people and the number of people with access), and what that level requires: a database
   definition document, security procedures, risk assessment and penetration tests (at the higher levels), access control and logging,
   periodic audits, incident handling and reporting of severe incidents to the Privacy Protection Authority.
4. **Transfer abroad.** Hosting outside Israel and sending page images to Claude's API (servers outside Israel) are transfers of
   personal data abroad: the Privacy Protection (Transfer of Data to Databases Abroad) Regulations, 5761-2001, and what they need for
   the EU and for the US.
5. **Anthropic as a processor.** Commercial terms and the data processing addendum, how long API inputs/outputs are kept, whether
   zero data retention is available for this use, that data is not used for training, and the region inference runs in
   (`inference_geo`).
6. **Consent and notice.** Whether parents or students must be told or asked, and by whom (the school or the teacher).
7. **Minors' data in problem reports and screenshots** (support flow).
8. **A data-processing agreement** between the owner and each teacher or school, if more teachers join.

## 4. Hosting options

Rough monthly costs in USD, at list prices as remembered at the end of 2026: **check current pricing before deciding**. Claude API cost is
separate (§5). "One teacher" = a few hundred papers a year, ~2–5 GB of page images. "~50 teachers" = ~100–250 GB of images,
a few thousand jobs a month.

| | A. Israel region of a big cloud | B. EU managed platform | C. One server in the EU |
|---|---|---|---|
| What | AWS Tel Aviv (il-central-1) or Google Cloud Tel Aviv (me-west1): container service (App Runner / Cloud Run), managed Postgres, S3/GCS, KMS | e.g. Render, Fly.io or Railway in Frankfurt + their managed Postgres + an EU S3-compatible bucket | e.g. Hetzner in Germany/Finland: one VM, Docker, Postgres on it, encrypted volume, backups to a bucket |
| Data stays in | Israel (pages still go to Claude's API abroad) | EU | EU |
| One teacher | ~$35–70 (the managed database's minimum dominates) | ~$15–40 | ~$10–20 |
| ~50 teachers | ~$120–300 | ~$80–200 | ~$40–90 (a bigger VM) |
| Who looks after it | the provider (patching, backups, failover) | mostly the provider | the owner: OS updates, backups, restore tests, monitoring |
| Fit | strongest story for data residency and the 2017 regulations' controls; most setup | quickest to a working site; fine for 1–50 teachers | cheapest; reasonable for one teacher if the owner is comfortable running a server |

All three run the same code: a container for `web`, one for `worker`, Postgres and a bucket. Moving between them later is a
migration of data, not a rewrite.

## 5. Claude API cost

**What the app measures today.** `countUse` in `app/core.js` estimates each call: request characters ÷ 3, answer characters ÷ 2.5,
and 1,600 tokens per image; thinking is not counted (it notes the real use is higher). Measured on the current prompts
(`G.prompt` with `app/rules.md`):

| Call | Input | Output (estimate) |
|---|---|---|
| Grade one question (`grade`) | prompt ≈ 57,000 characters ≈ 19,000 tokens, of which the rules for its topic ≈ 43,000 characters; plus its pages as 2 bands each, ≤ 1,500 visual tokens a band (`G.fitClaude`): a 2-page question ≈ 6,000 | result JSON ≈ 2,000–3,000 tokens + thinking (not measured; assume 2,000–5,000) |
| Find the questions (`map`) | ≈ 1,100 characters + one image per page ≈ 1,500 each: an 8-page paper ≈ 12,500 | ≈ 500 |
| Read the rubric (`understand`) | ≈ 7,500 (instructions + the first 20,000 characters of the rules) + the rubric (20,000 characters ≈ 6,700) | ≈ 3,000 + thinking; once per exam |

**Per paper** (4 questions, 8 pages): input ≈ 12,500 + 4 × 25,000 ≈ 112,000 tokens; output ≈ 0.5k + 4 × 6k ≈ 25,000 tokens.
On the strongest model at its end-of-2026 list price ($4 / $20 per million): 0.45 + 0.50 ≈ **$0.95**. Her comments, the second look and the class comparison add
about 10–30% → **≈ $1.0–1.3 per paper**.

**What lowers it, in order** (each to be measured before it is turned on):
1. *Prompt caching.* The rules and instructions (~16,000 tokens) are the same for every question of every paper, but today they come
   *after* the per-question image list, so nothing can be cached. Moving the fixed part first (a system block with `cache_control`)
   turns ~16,000 tokens per call into cache reads at $0.20 instead of $4 per million: about **−$0.25 per paper**. This is a prompt
   change in the shared module, done on `cloud` with the grading tests, not in `app/`.
2. *Batches* for "בדיקת כל השאר" in the evening: half price, answers within hours. The run then waits on the batch.
3. *The everyday model for `map`* if it finds questions as well (measure on fake papers first).
Together: **≈ $0.5–0.8 per paper**.

**Per month** (assumption: 30 papers an exam, 2–4 exams a month in a busy month):

| | Papers/month | As today | With 1–3 |
|---|---|---|---|
| One teacher | 60–120 | ~$60–155 | ~$30–95 |
| ~50 teachers | 3,000–6,000 | ~$3,000–7,800 | ~$1,500–4,800 |

These are estimates from prompt sizes, not bills. **First step to firm them up:** her own usage records in the artifact
(`usage/<day>`, the "כמה עבד Claude" screen, since 20.12) hold call counts, images and estimated tokens per job for her real papers;
and the cloud backend records the API's exact counts from the first real call.

## 6. Migration of her existing data

1. **Export in the artifact** (a change to `app/`, so it is done on `main` in the other session): a button "ייצוא כל המידע" that reads
   every document under her space and every page image (assets), and saves one file per exam in the `bodeket-export/1` format
   (`cloud/api/openapi.yaml`, `Bundle`): `{ format, at, docs: [{ path, data }], blobs: { assetId: base64 } }`, paths exactly as in the
   artifact db. One file per exam keeps each file small enough for her Mac and for the upload.
2. **Import in the cloud** (`POST /import`, done): it accepts the artifact's own paths and shapes (`exams/<e>/students/<s>`,
   `pages[].asset`), maps them to the cloud's (`papers`, `pages[].blob` with the image's real size), checks that every page image is in
   the file **before writing anything**, writes images before the papers that point to them, and imports only her own kinds of data
   (exams, people, rules, settings, usage). Tested with an artifact-shaped bundle: the grade is the same after the move.
3. **Check:** the import answers with counts; the screen shows, per exam, the number of papers and the grades side by side with the
   artifact's grades table. She confirms.
4. **Both run side by side** for an agreed period. New exams go to the cloud; the artifact stays readable.
5. **Close the artifact:** after she confirms, she deletes the exams in the artifact (מחיקת המבחן כולו), and the export files on her Mac.

Rules learned in a chat stay in her skill file; she loads it once into the cloud (עדכון מקובץ הסקיל), as today.

## 7. What is in the branch

| Path | What |
|---|---|
| `cloud/PLAN.md` | this plan |
| `cloud/README.md` | how to run it |
| `cloud/api/openapi.yaml` | the API contract; `x-skeleton: true` marks what the skeleton serves (a test keeps them in step) |
| `cloud/shared/` | `build.mjs` (copies the pure engine and its tests from `app/`), `grader.cjs`, `rules.md`, `test/` (generated), `run-tests.mjs` |
| `cloud/backend/` | `src/corrections.js` (rolling rubric corrections, §9), `src/prompts.js` (the filter and the check with the pages), `src/server.js` (API, static files, purge), `store.js` (encrypted documents and images), `jobs.js` (the queue), `grading.js` (rubric, map, grade, comment jobs on the shared module), `claude.js` (fake and real clients, `TIER`, `MODELS`, prices), `images.js`; `test/` |
| `cloud/frontend/` | `index.html`, `app.js`, `api.js`, `style.css`; `test/ui_test.mjs` (Playwright, her 1920×913 and a phone, dark) |

**Next steps, in order:** sharp for crops and `G.snap`; Postgres + bucket behind `store.js`; the real Claude client with one paid
end-to-end run on fake papers (`app/test/make_fake_exams.py`); prompt caching; port `herWay`, `refreshUnseen`, the second look;
measure the corrections filter on her past corrections (§9); the review screen; sign-in; deploy to the chosen host; the export button in the artifact (on `main`).

## 8. Open decisions for the owner

1. **Domain name.** What name, in Hebrew or Latin letters (bodeket.co.il? bodeket.app?), and who registers it.
2. **Hosting.** A, B or C in §4? Is data staying in Israel a requirement, or is the EU acceptable (after §3.4 is checked)?
3. **Sign-in.** Email link (no password), Google account, passkeys, or a password with a second factor? Does a school system (for
   example the Ministry of Education's identity) need to be supported?
4. **Who pays for Claude.** The owner's API account for everyone, each teacher's own key, or a subscription price that covers it?
   Is there a monthly cap per teacher, and what happens when it is reached?
5. **One teacher or many.** Only your mother, or open to other teachers (and then: by invitation, per school)? This decides the legal
   work in §3, the hosting size and whether schools sign agreements.
6. **Models.** Keep grading on the strongest model, or test the everyday model for some jobs to save cost?
7. **Retention.** How long to keep page images and grades after the school year ends?
8. **When to switch** from the artifact, and how long both run side by side.
9. **Rolling corrections:** the open questions at the end of §9.

## 9. Rolling rubric corrections forward

She corrects the rubric while she grades ("בשאלה 4 סעיף ב שווה 30% ולא 25%", "בשאלה 2ג גם 81 נכון"). Today the artifact
applies a correction at once to papers she has not opened (`refreshUnseen`), and, if she says yes, directly to papers she
already opened or approved (`apply` in `rubricFixes`), each call on the strongest model. The cloud version follows three rules.

### Rule 1: no grade changes without her approval

| The paper | What a correction does | Her grade |
|---|---|---|
| graded, **not opened** yet | applied, and marked on the paper: "עודכן לפי התיקון במחוון: …" with "להחזיר כמו שהיה" (one per question it changed) | set only when she approves the paper, as always |
| **opened** (seen) or **approved** | nothing on the paper; a **proposal** in "מחכים לך" (old grade ← new) | the current grade, and `approvedGrade`, stay until she accepts the proposal; accepting it on an approved paper is her approval of the new grade (`approvedGrade` = new) |

Then **one summary card** per correction: on how many papers it was checked, how many changed, which wait for her
(old ← new), how many were not checked yet (in her line / later / opened), with "accept all" or one by one.

Safety details, all in `cloud/backend/src/corrections.js`:
- A proposal remembers a hash of each question it changes. If she edited that question since, accepting answers 409 `stale`:
  nothing is overwritten, and the paper is checked again.
- A newer correction builds on the open proposal of the same paper and replaces it with one combined proposal (`superseded`),
  so she never accepts two proposals that undo each other.
- When a correction is being applied to an unopened paper and she opens it in that moment, the result becomes a proposal
  ("hers wins", as in `refreshUnseen` today).

### Rule 2: always two papers ready and up to date ahead of her

- The exam has `rubricVersion` (+1 per correction); every paper keeps the version it was graded or last checked against.
- **Ready** = graded (review) and `rubricVersion` equal to the exam's. **Her line** = the papers she has not opened or
  approved, in her order. The server keeps the first `AHEAD = 2` of them ready (job `ahead`, the cloud's `keepAhead`): it grades
  a new one or brings a graded one up to date, and looks again after each paper.
- When she saves a correction: the two papers in her line are brought up to date at once.
- When she opens (or approves) a paper: it leaves the line, so the next one starts getting ready.
- The rest are brought up to date **when their turn comes**: one check covers every correction they have not seen
  (tested: a paper goes from version 0 to 3 in one pass). Option: `POST /corrections/refresh-all` for a night run.
- Papers she opened or approved are checked **in the background at low priority** (job `propose`, its own lane, so it never
  holds up her line) to build the proposals.

### Rule 3: the simplest tool that is enough

1. **Code, no Claude.** Structured corrections: a part's weight (its steps, scores, deductions and decision options scale
   with it; the parts must still add up to 100), and a final answer (decided from what the student wrote, as read: `read` of
   the step). When code cannot decide (no `read`, or full points for an answer that is now wrong), that question goes to stage 3.
2. **The everyday model, text only: a filter.** Does the correction touch this question of this paper? It sees the rubric
   section, the corrections and the graded result (`G.compact`), no images. Answers "no", "yes" or "maybe"; in doubt it must say
   "maybe". The code adds: any other answer, invalid JSON or an error counts as "maybe".
3. **The strong model, with the pages**, only for "yes" and "maybe": applies the corrections the way grading does
   (`refixPrompt`), positions back to page units, her decisions kept (`G.keepHerDecisions`), marks and scores in step.

**Caching.** In both prompts the fixed part (her rules, the exam's decisions, the rubric section, the corrections) comes first
and is marked for the prompt cache; the paper's own part (its result, its images) comes after. The test checks that the fixed
part is byte-for-byte the same for every paper. (The artifact's `G.fixPrompt` is already in this order.)

### Cost

Per question of one paper (estimates from prompt sizes, §5 prices):

| Step | Input | Output | ≈ |
|---|---|---|---|
| code | – | – | $0 |
| filter (everyday model, text) | ~2,000 fixed (cacheable) + ~1,500 result | ~100 | **~$0.008** (less with the cache) |
| check with the pages (strong) | ~20,000 fixed (cacheable) + ~6,000 images and result | ~3,000–6,000 incl. thinking | **~$0.16–0.22**; ~$0.09–0.15 with the cache |
| today: `G.fixPrompt` (strong, text only), on every graded question | ~20,000 + result | ~3,000 | ~$0.14 |

A correction about one question, a class of 30: today ~30 × $0.14 ≈ **$4.4**. With the filter letting 20% through:
30 × $0.008 + 6 × $0.19 ≈ **$1.4**, and those 6 are checked against the actual page. If the filter lets almost everything
through it costs more than today (~$6); so it is worth turning on only if it says "no" often enough (measure it, below).
Laziness saves more: papers after her line are checked once for all corrections, and a paper she never opens again before
the night run costs one check, not one per correction.

### The risk: the filter says "no" where it should not

A wrong "no" means a paper quietly keeps the old grading. Mitigations: the prompt and the code both turn doubt into "maybe";
"no" only when the correction is about another question or part, or a case the result clearly does not have; the summary
card counts what was checked; the class comparison (`compare`) can still catch an inconsistent paper; and an audit option: send a
random 1 in 10 of the "no" answers on to stage 3 and count how often it changes something.

**Measure it before turning it on**, on the corrections she has already made:
1. The data is in her artifact space: every exam's `notes` (the correction lines), the last run of each correction (`fixRun.log`:
   which papers and questions changed, from → to, and which needed the page), and on each paper the entries of `log` starting with
   "תיקון במחוון:" plus `fixUndo` (the result before the change). Export it with the migration export (§6); results text only.
2. For every (correction, paper, question) where the result before is known: run the filter offline, with no images, and compare
   with what happened (changed or not, by today's strong model or by her own edit after it).
3. Report two numbers: **missed** = changed but the filter said "no" (must be 0 on her set), and **saved** = share of "no"
   (the cost saving). Gate: no misses, and "no" on at least ~half of the checks; otherwise keep stage 3 for everything.
4. Where her history is thin, add designed corrections on the fake papers (`app/test/make_fake_exams.py`) with known answers.
   Her data is used only with her consent, on the owner's machine, and deleted after.

### What would change in `app/` (not done here; for the `main` session)

These are notes for whoever works on `main`; the distinction between "opened" and "not opened" is the artifact's `seen` (set when
she opens the paper, `screen-paper.js`), which the `main` session should confirm in `run.js`.
1. **`apply()` in `rubricFixes` (`screen-exam.js`, "כן, לתקן גם אותם")** changes the results of papers she opened, including
   approved ones, directly: the grade on screen changes while `approvedGrade` keeps the old one. Under rule 1 it should store the
   new result as a proposal on the paper and list it in "מחכים לך"; accepting updates `approvedGrade`. The question
   "לתקן גם אותם?" then goes away: the check always runs and its results wait for her.
2. **`refreshUnseen` (`run.js`)** already does rule 1 for unopened papers (applied, marked in `updates`, `fixUndo` for put back,
   "hers wins" if she opened it meanwhile). It runs on *every* unopened paper at once, each question on the strong model: rule 2
   would limit it to the next two and leave the rest for their turn, and rule 3 would put the filter in front.
3. **`keepAhead` (`run.js`)** counts papers in review and not seen; it does not know whether they are up to date. It needs a
   rubric version on the exam (+1 in `save()` of `rubricFixes`) and on each paper (set in `gradeStudent`), and "ready" = both.
4. **The summary after a correction** (`fixRun` in `rubricFixes`) lists what changed; it would add what waits for her
   (old ← new) and "accept all".
5. A structured weight correction would need a small form (question, part, new weight), next to the text box.
6. The artifact calls `sample` with `cache: false`; caching there is the platform's business, so no change for caching.

### Open questions on this
1. `AHEAD = 2`: fixed, or a setting for her?
2. A paper already **returned to the student** (PDF downloaded): may its grade still change through a proposal, or only with a
   warning that the student has the old one?
3. A correction about one question in a small class (under ~10 papers): skip the filter and check them all with the pages?
4. The night run (refresh-all): on by default, or only when she asks?
5. The audit of "no" answers (1 in 10 on to stage 3): worth its cost after the measurement?
