# בודקת in the cloud (preparation)

The cloud version of בודקת: its own site, a backend that calls the Claude API, a frontend, and the API between them.
**Nothing here is deployed**, and nothing here calls Claude: the skeleton runs locally with a fake Claude. The artifact in `app/`
is unchanged and stays what the teacher uses. Read [`PLAN.md`](PLAN.md) first.

| Path | What |
|---|---|
| [`../CLAUDE.md`](../CLAUDE.md) | the rules for working in this repo (read first) |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) | בעברית: מה האפליקציה חייבת להיות (כללי הפלטפורמה, שימושיות, עיצוב, יציבות) |
| [`docs/TASKS.md`](docs/TASKS.md) | בעברית: רשימת המשימות |
| [`docs/TOOLS.md`](docs/TOOLS.md) | בעברית: כלים וסקילים לבנייה |
| [`PLAN.md`](PLAN.md) | architecture, privacy, hosting, Claude cost, migration, open decisions |
| [`FLOW.md`](FLOW.md) | בעברית: סדר הפעולות לפי שאלה, ומה הולך לאיזה מודל |
| [`api/openapi.yaml`](api/openapi.yaml) | the API contract between frontend and backend |
| `shared/` | the pure grading logic, copied from `app/engine.js` by `build.mjs`, with its unit tests |
| `backend/` | Node 22, no dependencies: API, encrypted storage, job queue, grading jobs, fake Claude |
| `frontend/` | static RTL pages, no build step |

## Run it

```bash
cd cloud/backend
BODEKET_DEV=1 node src/server.js          # → http://127.0.0.1:8787: the app she knows (app/, unchanged); code: dev-teacher
                                          #   /skeleton/: the small screens of the new API
                                          #   /v2/: the new screens (המבחנים שלי, בניית מבחן, לפי שאלה…), on the new API
```
Or, the same on every system (Windows too): `npm start` (it runs `node src/server.js --dev`). Grading with the real Claude, step by step in Hebrew: `cloud/docs/RUN.md`.

On Windows, in Command Prompt (cmd):
```
cd cloud\backend
set BODEKET_DEV=1
node src/server.js
```
In PowerShell: `$env:BODEKET_DEV="1"; node src/server.js`.

`BODEKET_DEV=1` uses development sign-in tokens, a development encryption key and data in `cloud/backend/.data/`
(git-ignored). Upload page images (JPEG/PNG); PDFs come with the port of the upload screen.

| Variable | Meaning |
|---|---|
| `BODEKET_DATA_DIR` | where the encrypted data goes (default `cloud/backend/.data`) |
| `BODEKET_DATA_KEY` | 64 hex characters (`openssl rand -hex 32`); required unless `BODEKET_DEV=1` |
| `BODEKET_DEV_TOKENS` | `token:teacherId:role,...` (dev sign-in; role `admin` writes notices) |
| `BODEKET_CLAUDE` | `fake` (default) or `anthropic` (needs `npm install @anthropic-ai/sdk`, a key and the two model ids; not used yet) |
| `BODEKET_MODEL_COMPLEX`, `BODEKET_MODEL_DEFAULT` | the model id for each tier (from Anthropic's model list); `BODEKET_EFFORT_*` the effort |
| `BODEKET_PRICES` | prices per tier in USD per million tokens, JSON, for the usage screen |
| `BODEKET_FAKE_RATE_LIMIT_AT` | make the fake Claude answer "rate limited" on call N, to see a run wait and go on |
| `PORT`, `HOST`, `BODEKET_WORKERS` | server port and address, jobs at a time |
| `BODEKET_CLOUD_BYQ` | `1` adds the cloud's own by-question screens to the app (off: the app now has its own; see docs/TASKS.md) |
| `BODEKET_AHEAD` | how many papers (or answers to one question) are kept ready ahead of her; default 2 |
| `BODEKET_BATCH_POLL_S` | how often a batch sent to Claude is looked at, in seconds; default 60 (docs/MODELS.md) |

## A test kit (invented papers and a rubric that matches them)

```bash
python3 -I cloud/testkit/make_kit.py      # → private/kit: מחוון.docx, מבחנים/*.pdf, קרא אותי.txt (Linux: needs the DejaVu font)
```

## Test it

```bash
node cloud/shared/run-tests.mjs                   # the copy is up to date with app/, and its 6 unit-test files pass
node --test cloud/backend/test/*_test.mjs         # API flow, jobs, restart, rate limit, trash, isolation, import, contract,
                                                  # rolling rubric corrections (§9), the class survey (§10), by question (§11)
node cloud/frontend/test/ui_test.mjs              # the skeleton's screens in Chromium (Playwright), 1920×913 and a phone
LIBS=/path/to/node_modules node cloud/frontend/test/app_bridge_test.mjs   # the app she knows on the backend, with the kit (PLAN.md §12)
```

## After merging `main`

`app/engine.js` changes on `main`. After `git merge main` into `cloud`:

```bash
node cloud/shared/build.mjs        # copy the new engine and tests
node cloud/shared/run-tests.mjs    # fails until the copy is rebuilt
```

If `build.mjs` stops with "uses G.x, which stays in the browser", a pure function started using a canvas one: decide whether it
belongs in the shared module (add it to `KEEP`) or the server needs its own version.
