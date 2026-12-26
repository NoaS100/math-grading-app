# Page sorting accuracy test

**The easy way: the page** (artifact "מדידת דיוק המיון", slug `42b0c417-3fc0-497f-9c36-145998a6fd6e`).
It runs in claude.ai on your own plan, with the app's model tier (`complex`), and needs no key. It sorts the
pages exactly as the app does: the same pictures, the same batches of `limits().images.maxCount` pages, the
same note and the same merge. Labels are one text box (`דף 1: 2`, `דף 3: טיוטה`, `סדר 2: 2,3,1`); a page
with nothing written is not scored.

Its code is `eval/page/index.html`, with `app/engine.js`, `eval/score.js` and `eval/page/prompts.js` beside it.
After a change to the prompt, run `node eval/build_page.js` (the newest version is listed first and is the
default) and update the artifact with those four files. The database holds `tests/<id>` = `{name, labels,
topics, pages, at}` and `runs/<id>` = one run of one version on one test, with its score. The scan stays in the
browser (IndexedDB) and is never saved.

The script below does the same from a terminal with an API key, and can compare named models.

`map_eval.js` checks the app's first step, sorting the pages of a paper into questions (and finding drafts),
against papers you label by hand. It runs several versions of the prompt, a few times each, and writes a report
of how often each version is right and every page it got wrong, with what Claude said about it.

## A test case

One folder per paper in `private/eval/cases/<name>/` (git-ignored: student papers never go in the repo):

- `scan.pdf`, or the page pictures in order (`01.jpg`, `02.jpg`, ...)
- `labels.json`, what is really on each page:

```json
{
  "questions": [{"q": 2, "topic": "סדרות"}, {"q": 5, "topic": "טריגונומטריה"}],
  "pages": [
    {"page": 1, "questions": [2]},
    {"page": 2, "questions": [2, 5]},
    {"page": 3, "questions": [], "draft": true}
  ],
  "order": {"2": [2, 1]}
}
```

- `questions`: the exam's questions, as the app knows them after reading the rubric (number and topic).
- `pages`: every page of the scan. `draft: true` for a page that is not for grading at all ("לא להגשה",
  "טיוטה", all crossed out); its `questions` may say what is on it but are not scored.
- `order` (optional): a question's pages in reading order, when it is not page order (it goes on to an
  earlier page). Without it the pages of a question are compared as a set.

## Running it

```bash
export ANTHROPIC_API_KEY=...        # your key
node eval/map_eval.js --dry          # only make the pictures and the prompts
node eval/map_eval.js                # the three versions that were live this week, 3 runs each
```

Options: `--versions d0bc027,3c4d4aa,337500a,WORK` (commits; `WORK` = the working tree; `file:eval/prompts/x.js`
= a candidate prompt, a module exporting `({pages, questions, sizes}) => string`; add `+rules` to append the
teacher's rules from `private/eval/rules.md`), `--models claude-opus-5-6,claude-sonnet-5-6`, `--runs 5`,
`--case <name>`, `--parallel 3`.

Needs Node 18+ and Playwright with Chromium (`npm i playwright && npx playwright install chromium`), and git.
The report is in `private/eval/results/<time>/report.md`, with every raw answer in `runs.json`.

The versions: `d0bc027` was live until 21.12 22:36, `3c4d4aa` (adds finding the score box) until 23.12 22:05,
`337500a` (adds the crossed-out rule) since. The model is chosen here; the app asks the platform for its
strongest model and does not say which one answered.
