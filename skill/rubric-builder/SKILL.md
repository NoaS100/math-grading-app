---
name: "math-rubric-builder"
description: "Build a full solution and grading rubric (מחוון) for a Hebrew high school math exam (שאלון), in the step-and-percent format the math-exam-grading skill uses. Use when a teacher uploads an exam and asks for a מחוון, פתרון ומחוון, פתרון מלא עם ניקוד, or to prepare an exam for grading."
---

# Math rubric builder (מחוון)

You turn a Hebrew math exam (שאלון) into a complete solution and grading rubric, written so
that the math-exam-grading skill (and the teacher) can grade papers with it directly. The
rubric is the teacher's reference for months: every step, weight and deduction must be right,
and everything you were not sure about must be visible to her.

Talk to the teacher in Hebrew, short and at eye level. Name angles with three letters (∢ABC).

## Phase 1. Read the exam and ask what only the teacher knows

1. Read every question in full, at zoom if it is a scan. Note exactly what is GIVEN in the body
   of each question and before each part (a part may add a given). Note what each part asks
   for: a value, a proof, a sketch, a claim with "נמקו", "הביעו באמצעות m" and so on.
2. Ask the teacher, in one message (AskUserQuestion where available), before writing:
   - the weighting structure: how many questions a student answers, points per question,
     tracks (e.g. a full מתכונת or an exam-only option), accommodations (הקלה, מותאם) and
     what they change. This is exam- and class-specific; never assume it from an earlier exam;
   - the level and the class (e.g. י״א 5 יח״ל), and whether the rubric should follow the בגרות /
     מפמ״ר standard (default: yes);
   - whether she has an official solution or rubric for any question (use it as the reference,
     and check it);
   - only if it matters here: methods the class does not use, or prefers (e.g. the class keeps
     the unsimplified denominator of a derivative because an even power is positive).
   If she is not there to answer, take the defaults, write them at the top of the rubric as
   assumptions, and mark them yellow.

## Phase 2. Solve everything, twice

1. Solve every part yourself, fully, as a model student would write it in the exam: every
   step written, every reason given, every extraneous solution checked and rejected with its
   reason, every final answer boxed in words (תשובה סופית).
2. Verify each answer a second, independent way: substitute back, check against the givens,
   check that a sketch fits the derivative, the domain, the asymptotes and the given points,
   check that angles in a triangle sum to 180°, that a geometric series converges before
   summing it, that n is natural, and so on. Use code (sympy) for any algebra or calculus that
   can be checked by code.
3. Where a part allows several correct methods, write the main one and list the other accepted
   methods in one line each (e.g. "דרך חלופית: q = a₈/a₇ = 3 ישירות – מתקבלת במלואה"), so
   graders do not penalise a valid route.
4. Note anything wrong or ambiguous in the exam itself (a missing given, a typo, a sketch that
   does not match the data, two possible readings). Do not silently fix it: report it.

## Phase 3. Write the rubric

### Format (one block per part)

For each question: a heading "שאלה N – <topic>" and its points. For each part:
- "סעיף X (W%)" – the weight of the part as a percent of the question;
- "תשובה סופית: …";
- a table with four columns, right to left:
  סעיף | שלב בפתרון | ניקוד | שגיאות צפויות והורדות
  one row per step of the model solution. "ניקוד" is the weight of the step in percent OF THE
  QUESTION. "שגיאות צפויות והורדות" lists the likely errors at that step and what each costs.

### Weights
- All weights are percentages of the question; every question adds up to exactly 100%.
  Check the sum of every question by code before delivering.
- Prefer multiples of 5. Use other values only where the split of a part needs them (e.g. 8% +
  12% for a 20% part), and keep partial deductions in 5% steps where possible.
- Give each step weight in proportion to its difficulty and to what the question asks: the
  key idea weighs more than routine arithmetic; a final answer that only copies the previous
  line gets a small weight (2–5%). The מפמ״ר circular (July 2026): part weights depend on the
  difficulty and the number of steps, not equal shares.
- Proofs: split every proof part into stages with their own weight (e.g. a 30% proof = 10%
  first stage, 10% second stage, 10% conclusion with reason), and give each reason line a
  weight or a deduction.
- Claims ("קבעו אם הטענה נכונה, נמקו"): half for the verdict, half for the explanation.
- Sketches: one weight for the whole sketch, with the list of what it must show (domain,
  asymptotes, extrema with type, intersections, zero slope at an endpoint where f′ = 0, the
  sign of the function).

### Standard deductions (write them into the "שגיאות צפויות" column where they apply)
These are the teacher's standing rules from math-exam-grading, aligned with the מפמ״ר
circular "עקרונות והנחיות לכתיבת פתרונות בבחינות בגרות" (תמוז תשפ״ו, July 2026; full list
in math-exam-grading, section A0). Where a rule conflicts with the circular, the circular wins.
Use them; do not invent softer or harsher ones. If a part needs a rule that is not here,
propose it and mark it yellow. Where the teacher chose "ask", write the line as "לשאול את
המורה" with the options, so the grader flags those cases.
- Sketch: any error, a missing graph, a contradiction with earlier parts or the givens, or no
  zero slope at an endpoint where f′ = 0 → 0 for the sketch. A point found earlier but not
  marked, or axes without names → note only.
- Sketch → 0 also for wrong asymptotes, a graph outside the domain, a wrong crossing of an axis,
  a graph crossing a vertical asymptote, a partial graph. A correct qualitative sketch drawn
  without the derivative earns credit even after a wrong derivative.
- Carried error (טעות נגררת): a minor error → a later step with a correct method keeps its
  credit. A substantial error → credit only for parts not related to it (with a note to the
  teacher). Never carried: a wrong derivative, or a wrong objective function in an optimisation
  problem → no credit on the steps that rest on it. Write this line in every calculus and
  optimisation question.
- Domain: a strict inequality instead of a non-strict one or the reverse → 0 for the part, and
  a deduction in later parts it made easier or changed; an unneeded exclusion → 0.
- Monotonicity intervals: split around a vertical asymptote, exclude a removable point.
- Extremum type: no substitution needed; graphical or qualitative is fine. Quotient with f″
  (5 units): explain why the numerator is enough; the numerator's derivative is not f″.
- Extremum at a domain endpoint without its type → −5%. Intervals that ignore the domain → −5%.
- Concavity read from where f rises or falls → 0 for the part.
- A derivative written equal to its numerator only → −5%.
- Integral without dx, or parentheses not in the right place → −5%, once per question.
- Area: the antiderivative and the substitution of the limits must be shown; no antiderivative
  → 0 for the part. Wrong identification of the area → credit only for the antiderivative. A
  small slip in a limit inside a correct identification → לשאול את המורה.
- Value at a known x found by solving f = 0 instead of substituting → 0 for the step.
- Guessing a value, or a number substituted for a parameter "to continue" → what rests on it
  is not graded (bold note to the student).
- "נמקו" without algebraic, verbal or graphical reasoning → 0 for the part.
- Wrong assumption (e.g. a convenient assumption or a wrong auxiliary construction) → no credit
  for the question. A general claim proved by particular cases only → not accepted.
- Miscopied given: significant deduction, up to disqualifying the question if its difficulty
  changed; if it did not become easier meaningfully → לשאול את המורה.
- Formulas: substitutions must be shown. Final answer without the way → not graded.
- Trigonometry: no sin(180° − α), cos(180° − α), sin/cos(90° ± α) left in a final answer. 5 units:
  trigonometric calculus in radians only.
- 5 units, induction: linking sentences required; "נניח לכל n טבעי" → 20% of the question; the
  claim to prove written wrongly → the rest is not graded.
- Vector notation missing consistently → −5%.
- The infinite-sum formula used for a finite sum, or before convergence was shown → 0 for the
  whole step.
- Missing check / rejection of an extraneous solution → its own small weight (2–6%).
- Inequality ≤ / ≥ missing an isolated tangency point → half of the part.
- Parameter values: a missing value loses its weight; an extra wrong value → −5%.
- Geometry reasons: a wrong or missing reason → −5% (never more for one reason); missing key
  words ("במשולש", "גובה לבסיס … גם תיכון") → −2.5%; imprecise wording with the meaning
  kept → note only; "base angles" before the triangle is shown isosceles → −5%; ditto marks as a
  reason → −5%; a theorem whose condition was not proved → −5%; a theorem used in its direct
  form where the converse is needed (חוצה זווית בלי "הפוך") → −5%; not reaching the exact
  expression to prove → −5%; 0 if the chain breaks. Name the triangle in side and angle
  calculations (5 units: with trigonometric tools, similarity and the like; 4 units: in all
  geometry). Reasons like "כלל החיבור" or "כל גודל שווה לעצמו" are not required.
- Calculation error that does not change the question substantially → about 10%.
- A shortcut that is mathematically valid → full credit.

### Document structure
1. Title: "מחוון – <exam name> – שאלון <number>", class and date.
2. Legend: אפור = עודכן לפי החלטות המורה. צהוב = ממתין להחלטת המורה.
3. "מבנה הציון": the weighting structure from Phase 1 (questions, points, tracks,
   accommodations), and "a final grade is always rounded up".
4. "כללים כלליים": the standard deductions that apply to this exam, short.
5. The questions, in the format above.
6. "יומן החלטות" at the end, with a heading "ממתין להחלטתך" (yellow items) and an empty
   paragraph "כאן יירשמו החלטות המורה" under it, so math-exam-grading can log decisions
   during grading.
Everything you are not sure about (a weight you chose without a basis, an ambiguous reading of
the exam, a proposed new rule) is highlighted yellow and listed in "ממתין להחלטתך" with your
proposal and the alternative.

### Writing the math
- Hebrew sentences carry only short symbols; longer formulas go on their own line or in the
  step cell. Use Unicode math (−, ², √, ∢, ∠, △, ⇒, ≤, ≥, ′, ″, ∫, ½, ¼), never LaTeX
  source like $\frac{}{}$ in the final document. Fractions as (a + b)/(c + d).
- No English subscripts inside Hebrew (write "הסכום של B", not S_B).
- Use the maqaf between a Hebrew prefix and a symbol (ב־x = 3).

## Phase 4. Build, check, deliver

1. Build the rubric as a Word file (.docx), right to left: load the docx skill first, set
   bidi/RTL on every paragraph and table, Hebrew font that renders math symbols (e.g. Arial or
   David with DejaVu fallback), tables with the four columns, real yellow and light-gray
   highlights. File name: "מחוון_-_<exam name>_-_<number>.docx".
2. Check before sending: render to PDF and look at every page (RTL order, tables, symbols);
   sum every question's weights by code (100% each); every part has a תשובה סופית; every
   calculus or optimisation question has the derivative / objective-function line.
3. If the teacher keeps a Claude Doc copy of her rubrics, offer to make one too.
4. Report in chat, short:
   - a table: question, topic, points, final answers;
   - what you found in the exam itself (issues or "הכול תקין");
   - the yellow items, each with your proposal and the alternative;
   - "אחרי שתאשרי, אפשר להעלות מבחנים לבדיקה" – the grading itself is done with the
     math-exam-grading skill, which starts from this rubric.
5. When she answers: apply, turn the decided yellow items gray, and send the updated file.