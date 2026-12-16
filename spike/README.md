# Grading engine spike (16.12.26)

Goal: check that the app can grade a real paper the way the skill does, with Claude running
on the teacher's own plan through an artifact page.

## Files

| File | What it does |
|---|---|
| `engine.js` | Runs in the browser: PDF → pages, the images Claude sees, the prompt, .docx rubric → text (equations kept), drawing the marks, the feedback page, the PDF |
| `index.html` | Test page: upload a paper and the rubric, pick a question and its pages, grade, download the PDF |
| `rules.md` | Part A of `skill/SKILL.md` (her grading rules), sent with every request |
| `views.py` | Python version of the image maker, used to check what Claude sees |

Run it locally with any static server (`python3 -m http.server --directory spike`); grading
itself only works inside Claude, where the page can ask Claude.

## How a question is graded

1. Each selected page is cut into 2 overlapping bands. Each band is downsized to the
   platform's ~1.2 MP, with a magenta grid in page units (x 0..1000 across the width).
2. One request per question: the rules (38 KB), the rubric's general rules + that
   question's section + the decision log, and the band images (4 images for 2 pages,
   ~47,000 characters of text). Tier `complex`.
3. Claude returns JSON: parts → steps (weight, score, what it read, why), marks with boxes
   in page units, pending decisions with the score under each option, unclear readings,
   tips.
4. The browser draws it: red rounded boxes, corrections and circled deductions placed in
   free space by an ink map of the scan, green checks, a blue circled total, margin notes
   per part, a yellow highlight for pending items (review copy), and a feedback page.

## Results on a real paper (student 1, question 2, sequences)

The JSON for this test was written by Claude in this coding session from exactly the
1.2 MP images the app sends, without looking at the skill's grade first.

- **Reading:** every line of the question was readable in half-page bands, including the
  crossed-out first attempt and the work continued on the next page.
- **Grading:** 75%, identical to the skill's grade step by step (א(1) 15, א(2) 10, ב 20,
  ג 16, ד 14). One borderline case (2n terms with ratio 3: one error or two?) came out as a
  pending decision with both scores.
- **Placement:** 11 of 13 marks were on the right expression. Two were misread from the
  grid, by about 80 units. Free-space placement keeps labels off the writing after the ink
  threshold fix.
- **Rubric:** a .docx reader that drops equations (mammoth) is useless here; the custom
  reader keeps them as linear text (`a_1=(1)/(27)`, `m=±√(12)`).

## Open

- **Real run on her Pro plan:** time per question and how much of the usage limit one
  paper takes. Only she can measure this (artifact link in the session).
- **Placement accuracy:** options are a second, cheap "check your boxes" request with the
  boxes drawn on the bands, and dragging marks in the review screen (planned anyway).
- **Model on the platform:** the `complex` tier is requested; `modelTierApplied` will show
  what answered.
- **Page map step:** which question is on which page (and pages scanned out of order, as
  in this paper) should be one quick request per paper before grading.
