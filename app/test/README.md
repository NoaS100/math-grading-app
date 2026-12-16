# Testing the app without Claude

`mock.js` stands in for the Claude runtime: an in-memory database, file storage, downloads, and a fake
`sample` that returns canned answers (`q2.json` for every question). `app_test.js` drives the whole flow in
a headless browser: new exam → upload papers → pilot of 2 → edit marks → feedback → approve → usage-limit
pause and resume → grades table → ZIP → rules.

Real papers are personal data, so they are not in the repo. To run the test, make a folder that serves the
app files next to your own test files, and point `URL` at it:

```
serve/
  index.html app.js engine.js rules.md   (links to app/)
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
