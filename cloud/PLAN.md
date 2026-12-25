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

**סקר כיתה לפני הבדיקה (סעיף 10):** הבקשה שמזהה איפה כל שאלה כבר רואה את כל הדפים; באותה בקשה Claude רושם לכל
סעיף את התשובה הסופית, הדרך ומה מוזר. אחר כך, לכל שאלה, בקשה אחת בלי תמונות ובלי שמות משווה את הכיתה למחוון. היא מקבלת
כרטיס "לפני שמתחילים" עם עד 6 שאלות לפי השפעה, ותשובות מוכנות. מה שהיא בוחרת נכנס למחוון לפני הבדיקה. עלות: כ־3% מהבדיקה.

**עבודה לפי שאלה (סעיף 11):** תצוגה נוספת. היא עוברת על שאלה אחת אצל כל הכיתה, שתי התשובות הבאות תמיד מוכנות, ומבחן
מוכן להחזרה רק כשכל השאלות שלו אושרו.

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
| `cloud/backend/` | `src/survey.js` (the class survey and its card, §10), `src/corrections.js` (rolling rubric corrections §9, and the line by question §11), `src/prompts.js` (the filter and the check with the pages), `src/server.js` (API, static files, purge), `store.js` (encrypted documents and images), `jobs.js` (the queue), `grading.js` (rubric, map, grade, comment jobs on the shared module), `claude.js` (fake and real clients, `TIER`, `MODELS`, prices), `images.js`; `test/` |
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
10. **The survey: before everything, or alongside the first two papers?** Before everything gives the most precise rubric, but
    she waits for every paper to be mapped first (§10, time to the first papers). Alongside: the first two papers are graded while
    the survey runs, and anything the card decides reaches them through §9.
11. ~~The default view~~ **Decided: by question.** Her mother loses focus quickly: one question across the class keeps her on one
    thing, the card settles the edge cases first, and then she goes over the answers. Worth it even at about the same cost. The
    by-student view stays for the whole paper. The order of work, step by step and which model does what: `cloud/FLOW.md`.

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
- A paper is **claimed** while it is being checked (`checking`, released at the end, also after an error, and expiring after 10
  minutes if a worker dies). The background check of opened papers skips a claimed paper, so a paper she opens in the middle
  of a check is checked once, not twice (tested by running two checks of the same paper at the same moment).

### Rule 2: always two papers ready and up to date ahead of her

- The exam has `rubricVersion` (+1 per correction); every paper keeps the version it was graded or last checked against.
- **Ready** = graded (review) and `rubricVersion` equal to the exam's. **Her line** = the papers she has not opened or
  approved, in her order. The server keeps the first `ahead` of them ready (`BODEKET_AHEAD`, the owner's setting, default 2) (job `ahead`, the cloud's `keepAhead`): it grades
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

### Open questions on this (with the owner's answers so far)
1. ~~How many papers ahead~~ **Decided:** the owner's setting, `BODEKET_AHEAD` (default 2), not hers; it may change.
2. ~~A paper already returned~~ **Decided:** papers go back to the students only when the whole class is graded and approved.
   "Approved" means she went over it as well as she could at that moment; a later correction can still change it, through a
   proposal she must answer. So proposals keep coming for approved papers until the class is returned. *Still open:* should the
   exam get a state "הוחזר לתלמידים", after which a correction no longer proposes anything (or only with a warning)?
3. **Skip the filter in a small class?** The owner asked whether it is worth it. By cost alone the filter pays from the moment it
   says "no" on more than ~4% of the answers (≈$0.008 a filter against ≈$0.19 a check with the pages), so cost is not the reason
   to skip it. The reason is risk: a wrong "no" is the only way a correction silently misses a paper. In a class of 10 the most the
   filter can save is ≈$1.8 per correction, so trading that for certainty is reasonable. A possible rule: skip the filter when
   checking every answer with the pages would cost under a threshold (say $2), as an owner setting. *Open:* yes or no, and the
   threshold.
4. ~~The night run~~ **Decided:** only when she asks (`POST /corrections/refresh-all`, as built).
5. The audit of "no" answers (1 in 10 on to stage 3): worth its cost after the measurement? *Open.*

## 10. The class survey before grading

Get the rubric right before a single question is graded, instead of correcting it afterwards (§9).

### What already does part of this
- **`skill/rubric-builder`** solves every part twice and checks it by code, so a wrong final answer in the rubric is caught before
  grading; lists the accepted alternative methods; writes the expected errors and what each costs ("שגיאות צפויות והורדות"); and puts
  everything uncertain to her in one form, the recommendation first. All of this from the exam alone, without the class's answers.
- **`G.understandPrompt`** (app/engine.js) reads the rubric, rechecks final answers and asks her at most 4 questions with options,
  the recommendation first: the same card format, again without the students.
- **`herWay`** (app/run.js) carries what she changed by hand on papers she went over to the next papers of the same question: a
  per-question decision, but learned after grading, one paper at a time, and kept as free text.
- **`G.comparePrompt`** (the class comparison) already sends the whole class to Claude as labels (S1, S2, …), text only, no
  names: the same shape as the class analysis here, but after grading.
- **`G.mapPrompt`** already sees all the pages of a paper in one call; its "notes" already report pages out of order and drafts.
The survey adds what none of them has: the class's actual answers, before grading.

### How it works
1. **Fingerprints, in the map call** (`surveyMapPrompt` in `cloud/backend/src/prompts.js`; `grader.cjs` stays a copy). The same call
   that finds which question is on which page returns, for every part: the final answer as read, how sure (`high`/`medium`/`low`), the
   way in 1–3 words, flags (`empty`, `crossed`, `draft`, `two_answers`, `unclear`), and where the answer is. These pages are downsized
   (a whole page at ≤1,500 visual tokens): **for the survey only, never for a grade.**
2. **The class analysis**, one call per question, to the strong model, text only (`analysisPrompt`): the rubric, the question, her
   decisions so far, and one line of fingerprints per student, as a label. It looks for a recurring value that differs from the rubric;
   the rubric probably wrong (it solves the part itself and does not count votes); a method the rubric does not cover; a common error;
   a carried error; ambiguous wording. **Code** finds by itself more questions answered than counted, and scanning problems (a turned
   page, a low-"sure" reading).
3. **The card "לפני שמתחילים"**: at most 6 questions (`CARD_MAIN`), ordered by impact = students × points of the exam at stake; each
   with 2–3 ready answers, the recommendation first, and up to 3 examples cut from the full page close to the answer. "לא יודעת
   עכשיו" becomes a decision that waits on every paper it concerns (a line "לשאול את המורה …" in the exam's decisions: grading then
   adds a pending decision wherever the case comes up, the way her rules' "ASK" lines work today). "זה כלל כללי" offers to save it in
   "הכללים שלי". The rest goes under "פחות חשוב".
4. **Her answers are structured decisions**, the corrections of §9 plus two new kinds: `method` (a way of solving → the percent of the
   part it earns) and `deduction` (an error → what it costs). Each raises the rubric version before grading and joins the exam's
   decisions that every grading prompt gets. Papers graded already get it through §9 (method and deduction go through the filter: code
   cannot tell from a result whether a student used a method).

### Cost (estimates, §5 prices)
| | per | ≈ |
|---|---|---|
| Fingerprints: ~700 more output tokens in each map call (the map call itself happens anyway) | paper | $0.015 |
| Class analysis: ~7,500 in (rubric, instructions, 30 lines of fingerprints) + ~5,000 out with thinking | question | $0.13 |
| A class of 30, 4 questions | exam | **≈ $1** (≈3% of grading it, §5) |
One correction avoided after grading saves $1.4–4.4 in Claude (§9) and, more, her time on proposals.

### Risks
- **Downsized reading.** Fingerprints can misread a value. Mitigations: "sure" per answer, low-"sure" readings only a hint in the prompt,
  examples cut from the full-size page so she judges by eye, and never used for a grade.
- **Card fatigue.** A long card gets skimmed. At most 6, by impact; the rest folded; "לא יודעת עכשיו" always available. Measure how many
  she answers and how long it takes.
- **"Most of the class wrote" pulls the wrong way.** A majority with the same wrong answer is not evidence. The prompt makes Claude solve
  the part itself for `rubric_wrong`, and shows its own solution (`check`); the card shows counts as facts, not as a vote.
- **Time to the first papers.** The survey needs every paper mapped first: ~30 map calls at 30–60 s each, plus the analyses, is 15–30
  minutes if run one at a time (the maps can run in parallel; today they happen during grading anyway). Hence the owner's question:
  survey first, or alongside the first two papers (§8, 10).
- **Names in handwriting in the examples.** A crop never includes the top 12% of the first page, where the name usually is, but a
  student may write the name elsewhere. The crops are shown only to her, on her own data; they must not go into problem reports or
  screenshots, and the class analysis never gets images or names (tested).

### How to measure it before turning it on
1. **Backtest on old exams she already graded and corrected.** Take the rubric as it was when grading started (the rubric file; corrections
   are the exam's `notes` added later, in order), run the survey on those papers (map + fingerprints ≈ $0.5 an exam with the real model),
   and compare the card with what she did later: her rubric corrections (`notes`, `fixRun.log`), and `herWay`-type hand changes that
   repeat on two or more papers of the same question and part. Report **recall** (how many of her later corrections the card would have
   raised, matched by question, part and kind, checked by the owner) and **precision** (how many main card items match something she did,
   or she says she would have answered).
2. **Before and after:** the number of rubric corrections per exam after grading started, for the exams before the survey and the next
   ones with it.
3. **On the fake papers** (`app/test/make_fake_exams.py`): plant a recurring wrong value and a rubric slip on purpose, and check the card
   raises them. The skeleton's tests already run the whole flow there with the fake Claude.
Her data is used only with her consent, results text only where possible, on the owner's machine, deleted after.

### Stages
1. Fingerprints in the map call (done in the skeleton; cheap, useful on its own for the by-question view).
2. The analysis and the card, shown but optional; measure recall and precision on the backtest.
3. Make it the step before "בדיקת 2 מבחנים ראשונים" (or alongside, per the owner's decision).
4. Crops cut on the server (image library), never the full page in the browser.

### What would change in `app/` (a list for the `main` session; nothing is changed here)
1. `G.mapPrompt` (engine.js): ask for the fingerprints in the same call, and keep them on `stu.map`. Cheap and independent of the rest.
2. A survey step in the exam screen (screens-exam.js / screen-exam.js): a class-analysis call per question through `ask()` (a new job
   name, tier complex, text only, labels as in `runCheck`), and the card.
3. Her answers saved as structured entries next to `ex.notes` (today only text lines), with the two new kinds `method` and `deduction`.
4. `understandPrompt`'s questions and the card should not ask the same thing twice: show the card after she confirmed the rubric.
5. `herWay` stays; the card's `method`/`deduction` decisions are the same information, decided once and up front.
6. In the artifact everything runs in the open tab: a survey of a whole class there is long, and stops if she leaves the page.

## 11. Working by question

Another view of the same papers, not a replacement: she picks a question and goes over the whole class's answers to it.

### Rules
1. **The line by question.** After the map (and the survey), she picks a question. Before it, that question's card only. While she works
   on it, the survey of the next question runs in the background.
2. **Two ready, by question.** The first `ahead` answers to that question in her line (papers that answered it, whose answer she has not
   opened or approved, in her order) are always graded and checked against the latest rubric version (job `aheadQ`; it grades only that
   question of a paper). A correction in this question touches only this question; a correction in another question does not touch these
   answers (tested: no call at all).
3. **No grade changes without her, by question too.** An answer she opened (`qSeen`) or approved (`qApproved`), or any question of a paper
   she opened whole, gets only proposals; an answer not opened yet is updated and marked (§9). Each question keeps the version it was
   checked against (`qv`).
4. **The whole paper is one link away**: from each answer, "לכל המבחן", and flags for a turned page, an answer that continues on another
   page (or out of order), and two answers. (Opening the whole paper marks it seen: from then on corrections only propose, as in §9.)

### Approving by question: a proposal (the owner decides what changes a grade)
What the skeleton does, none of which changes a grade:
- "אישור שאלה" records the question as approved (`qApproved[q] = { at, pct }`). Refused while a deduction has no reason.
- **Ready to return** = every question found on the paper approved, and nothing about the whole paper waiting for her (the track, or
  which questions count when there are too many: `G.grade(...).ask`).
- When the last question is approved and nothing waits, the paper becomes approved with the grade it has now (`approvedGrade` = that
  grade). Approving the whole paper still works and approves all its questions.
- A partly approved paper has no `approvedGrade`; the table shows "אושרו 2 מתוך 3".
- A proposal on an approved question: accepting it updates the question's approval, and `approvedGrade` if the paper was approved
  (accepting is her approval of the new grade, as in §9).
To decide (owner/teacher): should a paper approved question by question also need one look at the whole paper before it is ready to
return? Should the grades table show grades of partly approved papers at all?

### Cost: by question against by student
Per grade call ≈ 25,000 input tokens, of which ≈ 17,000 (her rules for the topic, the rubric section, the instructions) are the same for
every student. Two levers:
- **Caching.** By question, the calls for one question follow each other within seconds: after the first, the fixed part is read from
  the cache ($0.20 instead of $4 per million), ≈ −$0.065 a call, ≈ −$0.26 a paper (≈27% of $0.95). By student, the same question comes
  back after a whole paper (minutes): with the 5-minute cache it often expires; with the 1-hour cache it mostly hits too, at twice the
  write price. So by question makes the saving reliable; by student gets most of it with the 1-hour cache.
  Either way it needs a grading prompt with the fixed part first: today `G.prompt` lists the images before the rules, so nothing is
  cached. That is a change for `main` (engine.js), or a cloud-only grading prompt.
- **Batches** (half price, answers within hours): by question, the answers of the class to one question are one natural batch with one
  shared prefix. Not for the two ready ahead (she is waiting); for the rest of the class when she asks.
Per paper, roughly: by student today ≈ $0.95; by question with the cache ≈ $0.69; the rest of the class by batch with the cache ≈ $0.35.

### Risks
- **Less context.** An answer seen without the rest of the paper: a carried error from another question, or a page shared by two
  questions, is easier to miss. The link to the whole paper and the flags are there for that.
- **Partial approvals.** A paper can sit at 2 of 3 questions approved; the class is not ready to return until every paper is. The exam
  screen should list what is left.
- **Two ways of working on one exam.** If she switches between views, "seen" by paper and "seen" by question both count (either one makes
  corrections propose instead of change).

### How to measure
Her time per paper and per question in each view; the number of rubric corrections after grading started; the number of findings of the
class comparison (consistency) in each view; and which view she keeps choosing.

### Stages
1. The skeleton: the line by question, the answers list, question approval (done, with the fake Claude).
2. A grading prompt with the fixed part first (cache), then batches for the rest of a question.
3. The review screen of the artifact (marks, comments) inside the by-question view, cropped to that question's pages.

### What would change in `app/` (a list for the `main` session; nothing is changed here)
1. `gradeStudent` (run.js) grades every question of a paper; split it so one question of one paper can be graded, and `keepAhead` per
   question (its "ready" also needs the rubric version, as in §9).
2. A screen with every student's answer to one question, the question's card, and "אישור שאלה".
3. `qSeen` / `qApproved` on the paper (`exams/{id}/students/{sid}`); `refreshUnseen` and the fix run must respect them per question.
4. The grades table and the ZIP: only papers ready to return, and "אושרו 2 מתוך 3" for the others.
5. `G.prompt` (engine.js) with the fixed part first, so caching works in the cloud; it changes nothing in the artifact itself.

## 12. Phase 0: the app she knows, on the new backend

The skeleton's own screens (`/skeleton/`) test the new API, but they look nothing like the app. So the first thing the cloud
version shows is **the artifact's own screens, unchanged**, on the new backend.

**How.** The screens in `app/` reach their platform only through `window.claude.use(name)`: `db`, `user`, `assets`, `sample`,
`downloads` (`app/core.js`, `connect`). `cloud/frontend/legacy/platform.js` implements those five in the browser over a small
bridge on the server (`cloud/backend/src/compat.js`):
- documents keep the artifact's own paths (`data/users/<id>/app/...`, stored under `t/<id>/app/...`), only in her own space; plus the
  update notice (read; the owner writes) and problem reports (create only);
- page images are stored on the server (encrypted) and served to `<img>` with a sign-in cookie;
- Claude is called by the server (the key never reaches the browser), with the tier the screens choose, and counted in usage;
- the server sends `app/index.html` with one added line (the bridge's script); `app/` itself is not changed. `/` opens it.

**What it does not do yet.** The grading loop still runs in the browser, as today (a closed page still stops a run), and the
screens still write whole documents. The new API's jobs (§2), rolling corrections (§9), the survey (§10) and by-question work
(§11) are not in these screens yet. Next: move the screens to the API one at a time, in the app's own look (same CSS, same button
names), starting with what she feels most: grading that goes on when the page is closed, then the survey card and the view by
question as new screens in the same style. When the last screen has moved, the bridge goes.

**A test kit** (`cloud/testkit/make_kit.py`): the 8 invented papers of `app/test/make_fake_exams.py` and an invented rubric (.docx)
that matches them (questions 1–6, answer 4; the papers answer 2, 4, 5 and 6), with a Hebrew read-me. It is generated into
`private/kit` and never committed. With the fake Claude it tests the screens and the flow; with the real Claude, the grading.

**For `main` (a note, nothing changed there):** `G.rubricSection` takes the rubric's general part as everything before "שאלה 1".
A rubric that starts at another number (an exam whose questions are 2–6) gets the whole rubric as its general part, in every
grading prompt: longer and costlier, and it may confuse. The kit has a question 1 for this reason.

### Working by question in the real screens (done)
`cloud/frontend/legacy/byquestion.js`, loaded after the app's own scripts (app/ unchanged), adds §11 to the screens she knows:
- on the exam screen, a box "עבודה לפי שאלה" with one button per question (approved / answered);
- a question screen (`#bq-<exam>-<question>`): every student's answer to that question, in her order, its share of the question and its
  state; the rubric of that question folded open on demand; "לתשובה הבאה";
- two answers always ready: the first two in her line for the question are graded one question at a time (the same prompt and steps as
  `gradeStudent`, her corrections rolling forward with `herWay`); papers are mapped as needed, then the rest of the class in the background;
- the real review screen opens focused: only the question's pages ("כל הדפים" shows the rest), a bar with "אישור שאלה", "לתשובה הבאה"
  and the way back to the question's list; "לכל המבחן" opens the whole paper as before;
- "אישור שאלה" is kept on the paper (`qApproved`). When all its questions are approved and nothing about the whole paper waits (the
  track, which questions count), the paper is approved with the grade it has (approving changes no grade);
- while she works by question, the app's rolling grading of whole papers waits, so the two never compete.
Not yet here: the grading still runs in the open window (as all of phase 0); the class survey and the card "לפני שמתחילים" (§10)
are still only on the skeleton's screens; the second look and rubric corrections work as in the app today (whole papers).

**After merging `main` (25.12):** the app on `main` now has its own by-question mode (the exam screen's "לעבור לפי שאלה", the
review screen at `#paper-<exam>-<student>-q<n>`, "סיימתי את שאלה", stored as `qDone`), shown once the class is graded. The cloud's
extension above does the same with grading question by question (two ready) and its own field (`qApproved`). Two systems would
confuse her, so the extension is off unless `BODEKET_CLOUD_BYQ=1`, and the choice is task B2 in `docs/TASKS.md`. The likely shape:
keep the app's mode and field, and add from the cloud only the grading of the next answers question by question.
