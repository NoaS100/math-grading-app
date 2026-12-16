# math-grading-app · בודקת

A Hebrew app that helps a high school math teacher grade scanned exam papers with Claude,
built around her existing grading skill.

| Path | What it is |
|---|---|
| `docs/PLAN.md` | What we are building and why. Start here |
| `prototype/index.html` | Clickable prototype of every screen. Sample data, Claude not connected |
| `skill/SKILL.md` | The teacher's grading skill: the source of truth for the grading rules |

## How to run it

There is nothing to install or build yet. The prototype is one HTML file with no
dependencies besides Google Fonts.

**On claude.ai (easiest):** open the prototype artifact from the Claude app (it is listed
under your artifacts as "בודקת: אב־טיפוס").

**On your computer:** download or clone the repo and double-click
`prototype/index.html`; it opens in your browser. Or serve the folder:

```bash
python3 -m http.server 8000 --directory prototype
```

then open http://localhost:8000.

**What to try:** the start screen shows three sample exams. The red card
("מתכונת 1 · שאלון 571") goes through the whole flow: trial papers → review a paper (click,
drag, add or delete red marks; decide the yellow items) → approve both trial papers →
"בדוק את כל השאר" (it pauses at a simulated usage limit) → class table → copy for משוב.
"מבחן חדש" and "הכללים שלי" are in the header.

## How the real app will run

As a Claude artifact inside the Claude desktop app, installed as its own app window.
Grading requests then use the teacher's own Claude Pro plan; there is no API key and no
server. Details in `docs/PLAN.md`.

## Student data

Exam scans and graded papers contain names of minors. They never go into this repo:
`private/` is git-ignored for local test files, and test fixtures that are committed must
be fully anonymized (image header cropped, PDF metadata cleared).
