# Improvements: what we learned from the first real test, and what comes next

First real run (December 2026), on a teacher's account, one class, rubric "מתכונת 1 - 571".

## What went wrong, and what was fixed

| Problem seen | Cause | Fix (in the app now) |
|---|---|---|
| Marks of question 4 (geometry) drawn on page 1, over question 1 | Claude was asked for page numbers and gave the image's place in the request instead of the page | Claude now names the **image** ("img"); the app works out the page. A page number that is not one of the question's pages is mapped back too |
| Boxes and labels a line or two away from the writing | Claude was asked for positions in 0–1000 units read off a drawn grid. Anthropic's guide says Claude is poor at normalised coordinates and works best with **pixel** coordinates in the image it sees | Images are sent at exactly the size Claude processes them (long side ≤ 1568 px, ≤ 1568 visual tokens), with no grid; Claude answers in pixels; the app converts. Each box is then snapped to the nearest line of ink under it |
| "משהו השתבש בחיבור ל־Claude" on a comment, no clue why | Unknown error codes were all shown as one message; a comment on a question whose pages were wrong could also crash before asking Claude | The message now ends with the error code; the comment uses only the question's real pages |
| A student may answer 3 questions (⅓ each) or 5 (20 each) | The app used one setting per exam | Per student: 3 answered → ⅓ each, 5 → 20 each, otherwise the teacher chooses on that paper |
| No questionnaire | Only the rubric was read | Optional upload of the questionnaire (PDF, Word or photo). Claude writes each question's statement once, and it goes into every grading request |
| Replying to one specific mark | Only one comment box per question | Each mark has its own reply box, and a list of all marks lets her pick one without hunting on the page |
| Long waits with no sign of life | — | Seconds are counted while Claude works |

## Research notes

- **Pixel coordinates, at the processed size.** Anthropic, [Vision coordinates](https://platform.claude.com/docs/en/build-with-claude/vision-coordinates):
  ask for `[x1, y1, x2, y2]` in pixels; avoid 0–1000; coordinates refer to the resized image, so
  pre-resize; for small targets, send a crop. Done in this version.
- **Give the model names, not positions.** Set-of-Mark prompting ([Yang et al., 2023](https://arxiv.org/abs/2310.11441))
  overlays numbered marks on regions so the model can say "region 7" instead of estimating where it is;
  the authors report large gains in grounding. For handwriting, the regions are the lines of writing:
  the app can find them (it already measures ink for label placement), number them in the image's
  margin, and ask Claude for "line 12, from the left third". The app then draws the box from the
  line's real ink. This is the most promising next step for placement.
- **Grade by groups of the same answer.** Gradescope's answer groups and AI assistance
  ([a university guide to it](https://support.csuchico.edu/TDClient/1984/Portal/KB/ArticleDet?ID=114632)) grade one
  representative answer and apply the decision to the whole group; a regrade can be applied to the group.
  Here: the same mistake recurs across a class, so a decision on one paper should be offered for every
  paper with the same deduction.

## Next steps, in order

1. **Measure the new placement on the real papers** (the teacher's next run): count marks that needed a
   drag. If more than about 1 in 10 still do, build the numbered-lines approach above.
2. **Deductions as rubric items.** Each deduction already names its part and step. Show, per question,
   the class's deductions grouped by step ("ג, שלב 1: −6% · 9 תלמידים"). Changing the amount or
   removing it there changes it on every paper at once, with no Claude request (the scores are local).
3. **Review order by doubt.** Open first the papers with the most yellow decisions and unclear
   readings; papers with none can be approved from the list after a quick look.
4. **Zoom on the page** while reviewing (a magnifier or a zoom slider), and on a narrow screen show
   the side panel under the page.
5. **Usage.** Today each question is one request carrying the rules and the rubric (~47,000
   characters) plus 2 images per page. Measure what one paper costs on the Pro plan first; if it is too
   much, grade a whole paper in one request (rules and rubric sent once), or send one image per page
   for pages with little writing.
6. **Bigger images where allowed.** Newer models accept up to 2576 px; if `sample.limits()` reports
   it, send larger page parts for better reading and placement.
