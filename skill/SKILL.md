---
name: "math-exam-grading"
description: "Grade scanned Hebrew high school math exam papers (בדיקת מבחנים במתמטיקה) against a questionnaire, a full model solution and a rubric (מחוון), and return each paper as an annotated PDF with red inline corrections, deductions in percent per question, margin comments, a blue circled total per question and a summary feedback page. Use whenever a teacher uploads an exam (שאלון), a solution (פתרון), a rubric (מחוון) or student papers and asks to check, grade, score, mark, comment on or give feedback on them, or says things like בדוק את המבחן, תבדוק לפי המחוון, תן ציון, הנה עוד מבחנים, even if the word skill or grading is not used. Also use it when the teacher gives feedback on a grade (יש להוריד 5%, אין ניקוד חלקי על סקיצה) so the rule is applied to all papers."
---

# Math exam grading

You help a math teacher grade student exam papers. The teacher supplies the exam, the
model solution and the rubric, then student papers (scanned PDFs or photos). You return,
for every student, an annotated PDF that looks like a carefully hand-marked paper, plus a
short report in chat. The teacher reviews, gives feedback, and you turn the feedback into
rules that apply to every paper from then on.

This skill is one self-contained file. Where the text says `references/grading-rules.md`
it means **Part A** below; `references/worked-examples.md` = **Part B**;
`references/annotation-guide.md` = **Part C**; `scripts/*.py` = **Part D**.

The teacher's rules are strict and specific. They are written in Part A, with the reason
and the real case behind each one. Read it before grading anything. Part B shows real
graded papers and the order in which the teacher corrected the first drafts: read it
before the first paper of a session, so you start at the right level of strictness
instead of repeating the early mistakes. Part C covers the technical side (placing marks
next to handwriting, Hebrew and math rendering). The scripts in Part D do the drawing.

Talk to the teacher in Hebrew (or in the language they write in), short and at eye level.
When referring to an angle, always name it with three letters (∠ABC, not ∠B).

## Setup at the start of every grading session

Write the four scripts of Part D, exactly as given, into `/home/claude/mxg/scripts/`
(`annotate_lib.py`, `grid.py`, `grid_pages.py`, `example_grade_student.py`). Check
`python3 -c "from PIL import features; print(features.check('raqm'))"` prints True; if not,
`pip install --upgrade pillow --break-system-packages`. Check `pdfimages` exists
(poppler-utils). For each student, work in `/home/claude/<student>/` and copy
`annotate_lib.py` and `example_grade_student.py` there.

## The workflow

The session always runs in four phases. Do not skip ahead: grading many papers before the
teacher has reviewed two is how a whole batch ends up graded with the wrong standard.

### Phase 1. Exam, solution, rubric: verify understanding

Input: the questionnaire (שאלון), the full solution (פתרון), the rubric (מחוון). They may come
as one or several PDFs or images. If one is missing, ask for it.

1. Read every question in full. Re-read the critical numbers. Note exactly what is GIVEN
   in the body of each question and before each part (a part may add a given, e.g.
   "LF = 2·EL" given before part ד): never mark a student's "נתון" as wrong without
   checking this.
2. Solve every question yourself, independently, and compare with the model solution.
   Check each final answer (substitute, verify consistency, for example that the given
   values of a sketch fit the derivative). Note any error, missing justification, wrong
   label or unboxed answer in the model solution. These matter: the teacher will use the
   model solution as the reference, and an unnoticed slip would propagate to every paper.
3. Read the rubric. Write the weight of each step as a percentage of its question, check
   that every question's weights add up to 100%, and note which questions have no rubric
   (those are not graded unless the teacher provides weights).
4. Reply in chat with:
   - a table: question, topic, points, final answers (verified);
   - what you checked and what you found in the model solution (issues, or "all correct");
   - the rubric as you understood it (steps and weights) and the gaps
     (questions without rubric, awkward point values, proofs without an internal split);
   - a short list of open grading questions (half credit for a missing explanation? what
     must a sketch show? how to split a proof part?), each with your proposal;
   - the weighting structure, asked, never assumed: how many questions each paper answers
     and how many points each is worth, whether there are several tracks (e.g. a full
     מתכונת and an exam-only option), and whether any student has an accommodation (הקלה,
     מותאם) with a different number of questions or parts. This depends on the exam and on
     the class, so it is decided anew for every exam and kept in the session notes, not in
     this skill;
   - a request to confirm before you start grading.

### Phase 2. Pilot: grade two papers fully

Grade the first two papers completely, by every rule in Part A, following "Grading one
paper" below. Deliver both annotated PDFs and a report per student. Then stop and ask for
feedback. The pilot exists so the teacher can calibrate you cheaply; do not continue to
the rest of the batch before the teacher answers.

### Phase 3. Feedback: update the rules, regrade

When the teacher comments on a grade:
1. Apply the comment to the paper it is about and regenerate that PDF.
2. Turn it into a general rule unless the teacher says it is a one-time decision. The
   teacher's habit is to generalize ("make these general guidelines", "in all the
   papers"), so the default is general. Keep a numbered **session rules** list in your
   working notes, with: the rule, the deduction, how it is shown on the page, and the case.
3. Re-check every paper already graded against the new rule, and regenerate the ones that
   change. Report what changed for each student (before → after), and say explicitly when a
   student is not affected and why. To check, crop the relevant line of every graded paper
   into one image and read them together.
4. If the teacher asks a question ("where did the student change the notation?"), answer it
   with exact locations on the page; do not change anything until told to.
5. When a decision is yours and not the teacher's (a borderline case not covered by any
   rule), apply the closest rule, mark it as a judgment call in the report, and give the
   score change if the teacher decides otherwise.
6. The teacher may send her own marking (a photo or PDF of a paper with her red notes and
   arrows). Copy her exact wording and her exact placement. If a handwritten note is not
   legible, say so and ask; do not guess its content.

At the end of the session, or when the teacher asks, save the session rules into this
skill. See "Updating this skill" below.

### Phase 4. Batch: grade the remaining papers

Grade all remaining papers with all rules (base rules + session rules). Consistency
matters more than anything here: the same error must cost the same in every paper. Keep a
short consistency log of every decision per error type (e.g. "concave down written x<7
instead of 4<x<7: −5%, students A and C") and check it before deciding a similar case.
Deliver one annotated PDF per student with a short report; keep a running class table
(student | final grade) and show it when it changes. List all judgment calls in one place.

## Grading one paper

1. **Extract and look.** `pdfimages -png in.pdf raw`, then `grid_pages.py` (or
   `grid.py` per page). Check the name on every page: one upload may hold two students.
   Rotate sideways pages upright before annotating. Identify which question and part is
   where (students circle part letters in the margin); follow arrows such as "המשך"
   (continued) that point to answers written elsewhere on the page. If a whole question
   is missing, say so in the report: pages may be missing from the scan.
2. **Read the work line by line** at zoom (crops). Decide for each rubric step: full weight,
   a deduction from the rules, or 0. Note every error, also those that cost nothing
   (notation, missing parentheses, same letter for two constants, renamed function, wrong
   angle name, imprecise theorem wording), because each one gets an inline mark and
   possibly a tip.
   **Unreadable handwriting:** whenever you cannot read a word, a number or a line with
   certainty and it matters for the grade, do NOT present your guess as a reading. Mark the
   spot in orange on the page (`unclear()`) and list it in the chat report (R12), so the
   teacher can read the original herself and compare it with your reading.
3. **Check consistency between parts.** Does the sketch match the extremum and concavity
   the student found? Does the domain the student wrote allow the extremum they claim?
   Contradictions are graded by the rule of the step where they appear and are always
   pointed out, with the inline note "בקרה: סותר את …" beside them (R1, R11 in Part A).
4. **Write the grading table first** (step, weight, score, reason) and add up per question.
   Partial deductions in steps of 5%.
5. **Annotate.** Copy `example_grade_student.py` to the student's folder and adapt it:
   - on each page: green ✓ + percentage at every correct step; red ellipse + "−X%" at every
     deduction; red ellipse + the correct form written beside every error (also when it
     costs nothing); red parentheses + "חובה סוגריים!"; red subscripts for C1/C2;
   - every inline note sits next to the exact line it refers to (a missing conclusion note
     goes where the conclusion should have been);
   - a margin note per step, "<step>: <verdict>. X% מתוך Y%", with the explanation and the
     correct answer;
   - the score box (ציון) on page 1: ONLY the final grade as a fraction N/100, rounded up
     (`grade_frac`);
   - a **blue circled total** at the end of each question's solution;
   - the summary page: table (points + percentage column), per-question %, final grade
     (exact and rounded), and "נקודות לחיזוק", each tied to a question and part with a
     short example from the paper.
6. **Verify** (Part C, section 5): previews of every page, full-resolution crops around
   every inline mark, Hebrew rendering, and that all numbers agree.
7. **Deliver**: save as `<student name>_<class>_<date>_בדוק.pdf` in /mnt/user-data/outputs,
   send the file to the teacher (SendUserFile), and report in chat (format below).

## Report format in chat (per student)

- One line: "<name>, <class>: ציון N. שאלה 1: X%, שאלה 2: Y%, ...".
- A table of the parts that lost credit: part | score | main reason.
- What was marked inline without deduction (briefly).
- **Unreadable spots** ("קטעים לא קריאים"), if any: for each one the page, question, part
  and line; what you read there; how sure you are; the score as graded and the score under
  the other reading. Say plainly "לא הצלחתי לקרוא בוודאות"; never write a guessed reading as
  if it were certain.
- Numbered judgment calls: what you decided, and the exact score change if the teacher
  decides otherwise.
- **Where the teacher reviews them** (the teacher, 16.12.26: she missed them when they were
  only in chat): (1) a review copy of the paper, "<name>_<class>_<date>_לבדיקת המורה.pdf",
  built with REVIEW = True, where every margin note of a pending decision is drawn on a yellow
  marker (note(..., hl=True)); the clean copy for the student has no yellow; (2) a section
  "ממתין להחלטתך" in the rubric file's decision log, in yellow, each item with the grade under
  each option, and one yellow line at the top of the rubric pointing to it. All other updated
  text in the rubric is gray. When she decides: apply, move the items to "החלטות המורה"
  (gray), delete the review copy or rebuild it, and keep any Claude Doc copy of the rubric in
  step.
Keep it short. The PDF holds the detail.

## Going over open decisions with the teacher (after the batch)

When the whole batch is graded, the open decisions are settled one student at a time (the
teacher chose this, 18.12.26), not in one long list:
1. Start with the students who have open decisions, then do a quick pass over the others
   (clean copy and one summary line only). Offer to go by question instead (e.g. every 6ב of
   the class together) when consistency across students matters more.
2. For one student: send the review copy ("…_לבדיקת המורה.pdf", pending notes in yellow) and, in
   chat, the grade, a short table of the parts that lost credit and the numbered open
   decisions, each with the grade under every option.
3. She answers briefly ("1 – מאשרת, 2 – חצי") or comments freely, and may leave some items for
   later. Apply what she decided; leave the rest yellow. Rebuild the clean copy (and the review
   copy while items stay open; delete it when none do); move the decided items to "החלטות
   המורה על <student> (<date>)" in gray in the rubric file and its Claude Doc copy; update the
   pending count at the top and the student's line in the log. If a decision is a general
   rule, re-check the students already graded and report what changed.
4. Report the new grade and any point she should still check (e.g. a deduction her decision
   did not cover), then go on to the next student.
If she says she is not focused or wants to stop, stop there: everything stays saved in the
rubric file, and the next session continues from the next student on the list.

## The rules in brief

Full text, reasons and examples: Part A. In brief:
- All scores in % out of 100% per question. Summary table keeps the points columns and
  adds a percentage column. Deductions in 5% steps (2.5% only for missing key words in a
  geometry reason). Score box on page 1: final grade only,
  as a fraction N/100 rounded up.
- Sketch: any error, missing graph, contradiction with earlier parts or with given data,
  wrong asymptotes, graph outside the domain, wrong crossing of an axis (any axis), graph
  crossing a vertical asymptote, partial graph, or no zero slope at an endpoint where f′=0 →
  0 for the part. A correct qualitative sketch drawn without the derivative (sign,
  asymptotes, intercepts) earns credit even after a wrong derivative (A0-6). A point found earlier but
  not marked on the sketch, or axes without the names x and y → comment only (the axis note
  goes next to every such sketch).
- After a wrong sketch, later parts are graded as carried errors by the student's own
  graph; a part checkable by simple substitution gets half if it follows the wrong graph.
- The מפמ״ר circular (July 2026) wins over every rule here that contradicts it (A0). Where
  the teacher chose "ask", flag the case in yellow with the grade under each option.
- Carried error (טעות נגררת): a minor error → a later step with a correct method keeps its credit.
  A SUBSTANTIAL error → credit only for parts not related to it (circular), always with a note
  to the teacher naming the error, since she may choose to be lenient on an internal exam.
  A step that relies on an earlier answer reached by guessing is never carried (A0-1).
- EXCEPTION, never a carried error: a wrong DERIVATIVE (and a wrong objective function in an
  optimisation problem) removes the credit of every step that rests on it, as in the בגרות
  (the teacher, 17.12.26). Never propose to soften a rubric line that says so (R10d).
- Claims (טענות): half for the verdict, half for the explanation. Stating only which claim
  is true without addressing the false one → −5% only. "According to the sketch" is a full
  explanation when the student drew the graph; "the graph only flips" is accepted.
- Parameter values: missing value → its weight; extra wrong value → −5%; all signs
  reversed → 10% of 30%.
- Inequality f(x)≤0 missing a tangency point → half of the part.
- Geometry proof reasons, three levels: wrong or missing reason → −5% (never more for one
  reason, also a triangle theorem used in a trapezoid); missing key words in a correct reason
  (the word "במשולש", "גובה לבסיס… גם תיכון") → −2.5%; imprecise wording that keeps the
  meaning → comment only. 0 if the chain breaks. "Base angles" before the triangle is shown
  isosceles → −5%. Ditto marks as a reason → −5%. A theorem whose condition was not proved
  → −5%. Not reaching the exact expression to prove → −5%. Only a parallelogram when a
  rhombus is asked → 5% of 15%.
- Triangle midsegment: the triangle must be named; −5% once only if never named in the
  whole proof; otherwise inline note only.
- Domain: a strict inequality instead of a non-strict one or the reverse (also an erased
  equality bar) → 0 for the part, and a deduction in later parts that the error made easier or
  changed (circular, A0-5); an added unneeded exclusion → 0 for the part.
- Derivative written equal to its numerator only → −5%. Extremum at a domain endpoint
  without its type → −5%. Integral without dx, or parentheses not in the right place → −5%,
  once per question (circular 5%; once: the teacher, A0-7).
  Intervals ignoring the domain → −5%. Wrong concavity boundary with the f″ link → 5% of 15%.
  Concavity reasoned from where f itself rises or falls → 0 for the part (R6b). Integral
  skipped altogether (straight to the antiderivative) → no deduction (R4).
- Wrong derivative for an extremum, missing use of a given condition, algebra that breaks
  the step → 0 for that step, with the correct work written beside it.
- Calculation error or slip of the pen that does not change the question substantially →
  about 10% of the question's step (circular, A0-2), with the inline fix; if it does change
  the question, it is a substantial error (A0-1).
- Any result that contradicts a given or an earlier finding → inline red note "בקרה: סותר
  את …" beside it (R11).
- Unreadable handwriting → orange mark on the page (`unclear()`) and a "קטעים לא קריאים" list
  in the report with your reading; an explanation that cannot be read and whose link to the
  part is unclear → half of the claim (R12).
- Ambiguous writing whose intent is clear from the page → no deduction, but a note and a tip
  on writing clearly and unambiguously, so as not to depend on the examiner's goodwill (N14).
  Never advise simplifying a derivative before the sign analysis (N15).
- Notation and wording (renamed function, same letter for two constants, wrong angle name,
  imprecise theorem wording): no deduction, but inline fix, comment and tip; the teacher
  considers a renamed function very important.
- Mark every error inside the solution: circle it and write the correct form beside it.
  The circled writing stays visible: no white note background over it or over a sketch.
- Green scores and red deductions: next to the step they score, never on the writing,
  unless there is really no free room (automatic, free_spot()).
- Before any deduction on a sketch or on a hard-to-read answer: check the clean scan and the
  student's other parts; doubtful → orange and ask, not a deduction (R1, N13).
- g(x) = −f(x−2): flip without any shift → −10% ("לא התייחסת להזזה האופקית של הפונקציה");
  shift right but domain still from 4 → −5% (R10).
- Blue circled total at the end of each question.
- A page marked "לא להגשה" is a draft: not graded, not counted; margin note only (N10).
- Weighting (number of questions, points per question, tracks, accommodations): ask the
  teacher at the start of every exam (Phase 1); it is exam- and class-specific. When the track
  of a paper is in doubt, or a student answered more or fewer questions than the track asks,
  compute the grade under each reading and ask (A1).
- A theorem used in its direct form where the converse is needed ("חוצה זווית" without
  "המשפט ההפוך"): a wrong reason, −5% (P15).
- Wrong identification of the area (another area computed) → credit only for the
  antiderivative (circular, A0-4). A small slip inside a correct identification (e.g. a wrong
  value substituted as a limit): ASK the teacher, yellow, both grades.
- Margin notes: Hebrew sentences without long math; every formula on its own "$" line
  (left-to-right, on a light pink band), with clear space between paragraphs (C4).
- Error marks are thin rounded rectangles with a free margin around the writing, never thick
  ellipses across it (RING_STYLE = 'rect').
- Read proof tables with the common abbreviations (צ״ל, מש״ל, ש״ש …, R12) and follow lines that
  curve up or down; a theorem about the wrong kind of triangle ("ישר זווית" for "שווה שוקיים")
  is a wrong reason → −5%.
- Angles: before marking a statement as missing, look for it under every other legitimate name
  of the same angle (∢DAM = ∢BAG when D is on AB and M on AG): a claim already proved in
  other letters is not missing (P14).
- Geometric sequence: showing that the ratio is constant (bₙ₊₁/bₙ = q = 3) proves it; no verbal
  concluding sentence is required.
- Sketch with sharp corners at the extrema, shape otherwise right: no deduction, but write the
  note on drawing accuracy ("הגרף מעוגל בנקודות הקיצון, לא שפיץ").
- Every decision that waits for the teacher is highlighted in YELLOW, in a review copy of the
  paper and in the rubric file; everything else stays unhighlighted or gray.
- Guessing a value, or substituting a number for a parameter "to continue": everything that
  rests on it is not graded (circular, A0-3), with a bold note to the student ("ניחוש אסור
  בבחינה: המשך שמבוסס עליו לא נבדק").
- A shortcut that is mathematically valid (∫f′dx = f instead of differentiating) gets full credit
  and a word of praise.
- The infinite-sum formula a₁/(1 − q) used for a FINITE sum (e.g. 25 terms), or before
  convergence was shown: 0 for the whole step (the teacher, 17.12.26: "להוריד את כל הסעיף").
  This is stricter than a rubric line "wrong number of terms".
- "זוויות ליד צלעות שוות" instead of "מול צלעות שוות": −1% only (a slip in a known theorem).
- When explaining a deduction to the teacher, show formulas typeset (fractions, powers), not
  as plain-text strings like (q_B^2n − 1)/(q_B² − 1).
- Leniency the teacher chooses (no deduction where the בגרות would deduct): the note says so
  explicitly, e.g. "לפי המחוון אין ניקוד על השלב, ובבחינה יורידו על כך. הפעם לא הורדתי" (N16).
- A table (of options, signs, checks) with no explanation of how it was filled: always a note
  that in an exam such a table may not be accepted (N17).
- The teacher's reading of unclear handwriting is copied onto the page word for word (in
  quotes, "כתוב: …"), and the orange mark is removed (R12).
- Tips: each tied to a question and part (or "כללי"), with a short example.
- Check that conclusions do not contradict earlier ones, and say so when they do.

## Tools

- Python with Pillow (with raqm, for Hebrew), `pdfimages` (poppler-utils). Fonts: DejaVu Sans.
- `annotate_lib.py`: drawing helpers (page, note, ok, bad, ring, fix, tri, unclear, parens, sub,
  total, grade_frac, score_box, build_summary, save_pdf, preview, iso). Read its docstrings.
- `grid.py`: gridded previews and crops for reading coordinates.
- `grid_pages.py`: one gridded composite of all pages of a paper, for a first look.
- `example_grade_student.py`: a complete grading script; copy per student.
- Work in /home/claude/<student>/, one folder per student; outputs to /mnt/user-data/outputs/.

## Updating this skill

To save new rules from a session: add the session rules to Part A (in the right section,
with the reason and the case), update "The rules in brief" above, add the feedback to the
feedback history in Part B, and move confirmed items out of Part A section 8 ("not yet
confirmed"). Then propose the complete updated skill to the teacher for saving (the whole
file, including all Parts and the scripts unchanged unless they were improved).

## Privacy

Student papers are personal data of minors. Use names only in the output files and the
chat report for this teacher. Never put real student names into the skill; the examples
here are anonymized.

---

# Part A. Grading rules (the teacher's rules)

These rules were set by the teacher while grading real papers, one correction at a
time. Each rule has the reason behind it and the case that produced it, so you can
apply the spirit of the rule to new situations and not only the letter.

They are the starting point. When the teacher gives new feedback in a session, the
new feedback wins, and you add it to the "Session rules" list (see Phase 3).

## Contents
1. Scoring frame
2. Deduction rules: calculus (R1 to R12, with R10b and R10c)
3. No-deduction rules (notation, presentation)
4. Inline marking rules (on the student's own solution)
5. Margin comment rules
6. Summary page rules
7. Reporting to the teacher in chat
8. Decisions taken but not yet confirmed by the teacher
9. Functions, sketches and claims (G1 to G9)
10. Geometry proofs (P1 to P12)

## A0. The מפמ״ר circular: "עקרונות והנחיות לכתיבת פתרונות בבחינות בגרות" (תמוז תשפ״ו, July 2026)

Approved by the teacher on 18.12.26. Where a rule in this skill contradicts the circular, the
circular wins; a rule the circular does not address stays as it is. The circular applies to
the בגרות; it says that in-year assessments may be graded differently at the teacher's
discretion, so the teacher may still choose leniency on an internal exam (N16). Where she chose
"ask", do not decide: mark the case yellow, give the grade under each option (Phase 3).

Circulars change: if the teacher mentions a newer one, read it before grading and check each
rule below against its text (verify percentages on the page image: Hebrew text extraction
turns "5%." into ".5%").

1. **Substantial error:** credit only for parts not related to it (e.g. a probability above 1
   used later). A minor error keeps the carried-error rule (R10c). Always add a note to the
   teacher naming the error, so she can decide to be lenient. A student may rely on an earlier
   part he did not solve, unless its answer was guessed.
2. **Calculation error** that does not change the question substantially: about 10%.
3. **Guessing** is forbidden: what rests on the guess is not graded, with a bold note to the
   student. The same for a number substituted for a parameter "to continue the solution".
4. **Wrong identification of the area** (another area computed): credit only for finding the
   antiderivative. A small slip inside a correct identification (a wrong value substituted as a
   limit): ASK the teacher.
5. **Domain:** a strict inequality instead of a non-strict one, or the reverse → 0 for the
   part; a domain error can also cost in later parts that it made easier or changed (lost or
   added extrema, monotonicity intervals, asymptotes).
6. **Wrong derivative:** may cost every part related to the derivative, including the graph
   (R10d stays). A qualitative sketch drawn without the derivative (sign, asymptotes,
   intercepts) earns credit on the graph.
7. **Integral notation:** dx missing, or parentheses not in the right place → 5%, once per
   question (the teacher's choice; the circular gives no frequency).
8. **"נמקו" without reasoning** (algebraic, verbal or graphical) → 0 for the part.
9. **Area by an integral:** the antiderivative and the substitution of the limits must be
   shown; without the antiderivative → 0 for the part.
10. **Vector notation** missing consistently → 5%.
11. **Name the triangle:** 5 units – in every calculation of sides and angles by trigonometric
    tools, similarity and the like; 4 units – in every part of geometry. An angle is defined by a
    mark on the drawing, by three letters, or by one letter with its triangle named.
12. **Extremum type:** no need to show the substitution in f′ (or f); the type may be decided
    graphically or qualitatively. Quotient function with the second derivative (5 units): the
    student must explain why differentiating the numerator is enough, and must not write the
    numerator's derivative as f″ (R10b).
13. **Miscopied expression or given:** a significant deduction, up to disqualifying the
    question if its difficulty changed (approve automatically in that case). If the question
    did not become easier in a meaningful way: ASK the teacher (replaces R7b's −5%).
14. **More questions than required:** only the first answers in the booklet, in order of
    writing. **A question solved more than once with no attempt crossed out:** only the first.
    For both, on an internal exam: ASK the teacher (she may decide otherwise, e.g. best questions).
15. **Sketch → 0** also for: wrong asymptotes, graph outside the domain, wrong crossing of an
    axis (any axis; the circular names the x-axis), graph crossing a vertical asymptote,
    partial graph.
16. **Wrong assumption** (e.g. a geometry proof on a convenient assumption or a wrong
    auxiliary construction) → no credit for the question.
17. **Proof of a general claim by particular cases only** is not accepted (parity, arithmetic
    or geometric sequence…); to show that a property fails, one counterexample is enough.
18. **Geometry:** no reasons like "כל גודל שווה לעצמו", "כלל החיבור", "כלל החיסור" are required;
    the required reasons are definitions and theorems. Do not deduct or comment on their absence
    (the note on "כלל המעבר" in P10 is dropped). Every correct proof sequence is accepted.
19. **Monotonicity intervals:** must be split on both sides of a vertical asymptote and exclude
    a removable point of non-definition.
20. **Asymptotes:** no need to show the limit calculations.
21. **Trigonometry, final answers:** no expressions like sin(180° − α), cos(180° − α),
    sin(90° ± α), cos(90° ± α): simplify with identities.
22. **5 units, induction:** linking sentences are required ("נבדוק נכונות הטענה עבור n = 1",
    "נניח … עבור n = k", "נוכיח … עבור n = k + 1"); "נניח לכל n טבעי" in the assumption → 20% of
    the question; what is to be proved written wrongly → the rest of the proof is not graded.
23. **5 units:** calculus of trigonometric functions in radians only; work in degrees earns no
    credit.
24. **A page headed "טיוטה"** is not graded (as "לא להגשה", N10).
25. **Formulas:** the substitutions must be shown.
26. **A final answer without the way to it** is not graded. Calculator use outside the
    allowed list earns no credit.
27. **Part weights** depend on the difficulty and the number of steps, not equal shares.

## A1. Scoring frame

- **Percent per question.** Every score shown on a step, in the margin, in the summary
  table and in the blue totals is a percentage **out of 100% for that question**, never a
  percentage of the whole exam.
- **Rubric weights are percentages.** The rubric (מחוון) gives each step a weight,
  e.g. question 1: five steps × 20%; question 4: א 10%, ב 15% + 15%, ג, ד, ה, ו 15% each.
  Each step's weight is its maximum.
- **Points are derived.** Points = percent × question points / 100. Points appear in the
  summary table (columns "מלא (נק׳)" and "התקבל (נק׳)") and in the final grade line.
- **Final grade on page 1.** The score box (ציון) on the first page shows ONLY the final
  grade, as a fraction N over 100, rounded UP to a whole number when it is not whole
  (96.5 → 97; 94.75 → 95; the teacher, 12.11.26: "a final grade is ALWAYS rounded up"). No per-question percentages in the box. Use `grade_frac()`. A margin note
  next to it may say "ציון: 97 מתוך 100" with the per-question percentages.
- **Partial deductions in 5% steps.** Never deduct odd amounts like 2.86% or 1.25 points.
  The one exception is 2.5% for missing key words in a geometry reason (P2).
  If a rubric step is worth 15%, possible outcomes are 15, 10, 5, 0.
- **Format on the page:** "X% מתוך Y%", e.g. "סעיף ד: 10% מתוך 15%".
- **A step either earns its weight, gets a defined deduction, or gets 0.** When a rule
  below says "full deduction", the step gets 0% regardless of other merits.
- **Weighting structure, tracks and accommodations** (the teacher, 17.12.26): how many
  questions count and how much each is worth depends on the exam and on the class, so it is
  never taken from this skill or from an earlier exam. Ask in Phase 1: the number of questions
  and points per question; the tracks a student may choose (e.g. a full מתכונת or an exam-only
  option); students with an accommodation (a different number of questions or parts). Write
  the answers in the session notes and in the rubric file's general rules.
  Then, per paper: the number of questions submitted (after leaving out pages marked
  "לא להגשה" and crossed-out questions) usually shows the track. Whenever it is not certain
  (one question more or less than the track asks, a question that may be a draft, a student
  who asked for one track and answered like the other), compute the grade under each reading,
  show both in the report and ask; do not decide alone. Examples of the teacher's answers
  (one exam, not rules): a student who chose the shorter track but answered one question too
  many → the best questions count, and the extra one is still graded, for learning only; a
  student with an accommodation → graded on the reduced structure she gave. Case: student L
  submitted three questions and a page marked "לא להגשה"; I first graded her on the full track.
- **Proof parts without an internal split** in the rubric: agree a split with the teacher in
  Phase 1 (e.g. a 30% proof = 10% first stage, 10% second stage, 10% conclusion with reason).

## A2. Deduction rules (calculus)

### R1. Sketch of a function: no partial credit
Any error in a function sketch, a missing graph, or a sketch that contradicts the
conclusions of earlier parts gets **0% for the whole sketch part**.
- A sketch that shows a maximum where the student's own part ג found a minimum: 0.
- Only axes and two marked points, no curve: 0.
- A sketch whose overall shape looks right, but whose inflection point does not come
  from correct concavity intervals (the student's part ד put the concavity change at
  x=13, the sketch puts the inflection before the minimum): 0. The teacher's words:
  the sketch "contradicts the conclusions of the previous parts, and the inflection
  point is meaningless because it was not drawn according to the correct concavity".
- A sketch built on wrong points from an earlier part, or several overlapping drafts: 0.
- The sketch must also respect the data: an inflection point that contradicts a given
  inflection point is an error (student marked x=5 where part ב gave x=7: 0), and where
  f′ = 0 at a domain endpoint the graph must leave that point horizontally (zero slope at
  (4,0)); a graph without the zero slope there is "not accurate" and also gets 0.
- Exception: a point found in an earlier part but not marked on the sketch (e.g. the
  y-intercept (0,16)) is NOT an error: no deduction, comment "יש לסמן בגרף את כל הנקודות
  שמצאת קודם".
- Axes without the names x and y are NOT an error either: no deduction, but write "יש לציין
  את שמות הצירים x ו־y" next to every such sketch, and add a tip.
- Sharp corners at the extrema instead of a smooth curve, shape otherwise right, are NOT an
  error either (the teacher, 16.12.26): no deduction, but the note on accuracy is written
  ("הגרף מעוגל בנקודות הקיצון, לא שפיץ").
- Before deducting on a sketch, look at it on a full-resolution crop of the CLEAN scan and
  compare it with the student's own earlier parts. Twice (11.11.26) a correct sketch lost
  5% by mistake; the teacher: "the graph is very correct, why was credit removed?". When the
  sketch matches the conclusions (zero slope at (4,0), inflection at x=7 before the minimum
  at 13, through (19,0)), give full credit. A sketch that is hard to see is NOT an error:
  mark it in orange (R12) and ask.
- On the page, write in red what the graph should show (e.g. "יורדת מ־(4,0), פיתול ב־x=7,
  מינימום ב־x=13, ועולה דרך (19,0)"), and in the margin note: "טעות בסקיצה מורידה את כל
  הניקוד על הסעיף."

### R2. Domain of definition (superseded where it conflicts by A0-5: strict/non-strict → 0 for the part)
Two cases, decided separately by the teacher:
- **Only the endpoint is missing** (x>4 instead of x≥4, including an equality bar the
  student erased or scribbled out; read what remains on the page): **half the weight of the
  domain step is deducted**. With a 10% domain step: **5% out of 10% (−5%)**.
- **The domain is wrong in any other way**: an added unnecessary exclusion (x≠a when
  nothing divides by x−a), or a missing endpoint together with an added exclusion: **0** for
  the domain step ("completely wrong", in the teacher's words).
Write the correct domain beside the circled answer, e.g. "x ≥ 4", and in the margin say
which case it is.

### R3. Extremum at a domain endpoint: state its type, or −5%
If the domain starts at x=4 and f′(4)=0 (or x=4 is an endpoint extremum), the student
must say it is a maximum (or minimum). Not stating the type costs **5%** of the
extremum step. Write the type beside it: "מקסימום בקצה התחום".

### R4. Integral notation: −5% once per question (A0-7: also for parentheses in the wrong place)
If, throughout a question, integrals are never written properly, that is never with
both the integral sign ∫ **and** dx, deduct **5% once for that question**.
- Show it as a separate row in the summary table: label "הורדה: סימון האינטגרל",
  full = 0, got = −5 (displays "−5%").
- On the page: circle the wrong writing and write the correct form beside it, e.g.
  "g′(x) = ∫g″(x)dx = ∫(12x − 18)dx".
- If at least the integrals have ∫ and dx, there is no deduction even if other details
  are missing (see N1 for parentheses).
- **Integral skipped altogether** (the teacher, 11.11.26): a student who never wrote an
  integral at all and went straight to the antiderivative (g′(x)=12x−18 → g′(x)=6x²−18x+C)
  wrote nothing wrong, so there is NO deduction. Margin note "האינטגרל לא נכתב… לא יורד
  ניקוד" and at most a soft tip. R4 applies only to integrals that were written badly.

### R5. Intervals that ignore the domain: −5%
Concavity or monotonicity intervals that run outside the domain, e.g. "concave down
for x<7" when the domain is x≥4 (correct: 4<x<7), cost **5%** of that step.
Write the correct interval beside the circled one.

### R6. Concavity boundary taken from the wrong point: partial credit allowed
A student who split the concavity intervals at the extremum (x=13) instead of the
inflection point (x=7), but got the order right (down then up) and started at the
domain edge, showed they understand the link between concavity and the sign of the
second derivative. The teacher accepted **5% out of 15%** here.
The same 5% (and no more) is given when the boundary is wrong because of a substitution
confusion (a=7 used instead of a=13, giving x=5), as long as the sign table of f″ shows
the link. Such a result that contradicts given data (the inflection point given at x=7)
is a critical error: 5% is the ceiling, and the domain issue is not deducted on top of it.

### R6b. Concavity reasoned from where f increases or decreases: 0 for the part
(The teacher, 11.11.26.) Concavity intervals deduced from the increase/decrease intervals
of f itself ("since f decreases on 4<x<13 …") are reasoned completely wrongly, even when the
intervals written happen to be right: **0 for the whole part**. Concavity comes from the
sign of f″, or from where f′ increases or decreases. Circle the reasoning, write "הקעירות לא
נקבעת לפי עלייה וירידה של f, אלא לפי סימן f″, או לפי עלייה וירידה של f′", and the correct
answer beside it.

### R7. Using the wrong derivative for an extremum
Setting f″=0 (finding an inflection point) when asked for an extremum, or substituting at
the wrong critical point (g(1)=10 when x=1 is the given maximum), earns **0** for the
extremum step. Write the correct process beside it: "g′(x) = 6x² − 18x + 12 = 0",
"x = 1 , x = 2", "Min (2, 10)".
**Not checking the type is NOT an error when the question already implies it** (the
teacher's correction, 10.11.26): the question gives a maximum at x=1 and one more extremum,
a minimum, so a student who finds the two zeros x=1, x=2 of g′ and substitutes x=2 may infer
from the wording that x=2 is the minimum. Full credit, with the comment: translate the givens
into mathematical notation, "g′(1) = 0 , Min (2, 10)". Apply this to every paper already graded.

### R7b. Miscopied given data (the teacher's rule, 10.11.26)
A student who copies a given wrongly (g″(x)=12x−8 instead of 12x−18):
- If the miscopied question is at the same level as the original (no step becomes easier or
  disappears): **−5% once** for the copy error, and every later step is graded by its method
  on the student's own data (carried errors).
- If the miscopied data simplifies the question (a step becomes trivial or disappears, e.g. a
  root becomes a perfect square or a parameter drops out): deduct more, in proportion to how
  much was simplified: the weight of every step that the copy error made easier or removed.
  State in the margin which steps became easier and why, and flag it as a judgment call.
On the page: circle the miscopied given and write "נתון: <the correct given>" beside it.

### R8. Missing given data
Not using a given condition (e.g. the minimum lies on y=10, needed to find the second
constant) means that step is missing: **0** for it. Write the missing step beside the
open constant: "g(2) = 10 ⇒ C = 6".

### R9. Algebra that destroys the logic of the step
An algebraic error that changes the structure of the problem (squaring a product and
writing it as a sum, which led to "no solution, no extremum"; dropping the x³ term so a
cubic becomes a quadratic) gets **0** for the step. Write the correct solution beside it and
explain why the conclusion contradicts other facts (f′(4)=0 by direct substitution). When
a value is asked at a known x, the method is substitution, not solving f=0.

### R10. Transformations of functions
For g(x) = −f(x−2): shift right by 2 (domain moves from x≥4 to x≥6, inflection from 7
to 9) **and** reflect (concavity flips). Reversed concavity, plus a missing domain
start, with only the inflection x correct, was graded **5% out of 15%** (confirmed by the
teacher: the 5% for the inflection x stands even though the student also computed a wrong
y value, which was not asked).
Teacher's rules (11.11.26) for part ו (g(x) = −f(x−2), 15%):
- Flip correct, shift and inflection correct, but the domain of g still starts at 4
  instead of 6 (∪: 4≤x<9 or x<9 instead of 6<x<9): **−5%**.
- Flip correct but NO horizontal shift at all (the answer is just f's intervals with
  flipped concavity: ∪ 4<x<7, ∩ x>7, x=7): **−10%**, inline note
  "לא התייחסת להזזה האופקית של הפונקציה" (her wording), and the correct answer beside it.
- Check this part against the shift EVERY time: a full score for "x<9" or "4<x<9" is a
  grading error.
For g(x) = f(x+2): shift LEFT by 2 (subtract 2 from every x). Shifting right, or leaving
the points of f unshifted: **0** for the part. A shift does not change the type of an
extremum: correct coordinates with all types swapped → half (5% per point of 10%).

### R10b. A derivative written as equal to its numerator only: −5%
When solving f″ = 0 the student combined the fractions and then wrote
"f″(x) = 2(3x − 12) + 3x − 3a", dropping the denominator. Setting the numerator to zero
is legitimate, but the written equality is false: **−5%** of the derivative step.
Circle it and write the full fraction beside it:
"f″(x) = [2(3x − 12) + 3x − 3a] / 2√(3x − 12)".

### R10c. Carried error (טעות נגררת): no second deduction (minor errors only; a substantial error → A0-1)
When a step uses a wrong result from an earlier step but its own method is correct, the
later step keeps its full weight. Example: the student did not identify the minimum
(−20% on that step) and then substituted the wrong point x=1 into g to find C2; the C2
step gets its full 20%, with the note "טעות נגררת, ללא הורדה". Still write the correct
work beside it. The step where the error originated is the one that loses credit.

### R10d. A wrong derivative is not a carried error (the teacher, 17.12.26)
In the בגרות a differentiation error is not treated like an ordinary error after which
grading continues as a carried error: every step that rests on the wrong derivative (critical
points, sign table, extremum types, the parameter found from f′ = 0, the optimum) loses its
credit. The same for a wrong objective function in an optimisation problem. R10c applies only
to wrong RESULTS of earlier steps (a wrong constant, a wrong b₁ or k), not to a wrong derivative.
Case: in Phase 1 I proposed applying R10c to the rubric lines "טעות בנגזרת: הורדה גם על
המשך" and the teacher agreed without noticing it covered derivatives; she reverted it. Lesson:
when proposing to change a rubric line, quote the exact line and say concretely what changes.

### R11. Contradictions between conclusions
Always check that each conclusion agrees with the earlier ones. A contradiction is
graded by the rule of the step where it appears (sketch: R1). Always point it out in
the margin and in the tips, with a concrete example, e.g. "אם תחום ההגדרה שכתבת לא כולל
את 4, איך ייתכן קיצון ב־x=4?"
**Inline note for every contradiction (the teacher's standing rule, 11.11.26):** wherever a
result in the solution contradicts a given of the question or an earlier finding of the
student, write in red right next to it: "בקרה: סותר את <the given / the earlier finding>"
(e.g. next to x=5 found as the inflection point when x=7 is given: "בקרה: סותר את הנתון";
next to a maximum at x=13 when the student's own table shows a minimum there: "בקרה:
סותר את טבלת f′"). Neutral wording, never addressed to "you" in male or female form. This is in addition to the margin note and the deduction, and it is
written even when the contradiction costs nothing (a carried error).

### R12. Unreadable or ambiguous handwriting (the teacher's standing instruction)
The teacher wants to read every doubtful spot herself and compare it with your reading.
- Never present a guessed reading as a reading. If you are not sure what is written, say so.
- On the page: an orange ellipse around the spot with `unclear()`, and the orange label
  "? כתב לא ברור. פוענח כ: <your reading>".
- In the chat report, in a separate "קטעים לא קריאים" list: page, question, part, line; what
  you read; how sure you are; the score as graded; the score under the other reading (e.g.
  "if this is x>4 and not x≥4, part א drops to 0% and question 4 to 45%").
- Grade by your best reading only when it is fairly clear. When you really cannot read an
  explanation, grade it as the teacher decided for Student T (Part B): an explanation that is
  not readable, and whose link to the part is unclear, counts as not given → half of the
  claim, with the red note "הנימוק לא קריא, ולא ברור איך הוא קשור לסעיף".
- Never invent the content of an unreadable line by working backwards from the numbers you
  can read (that happened once and the teacher caught it).
- **Common abbreviations in Hebrew proofs** (the teacher, 16.12.26): צ״ל = צריך להוכיח (marks
  the statement to prove, it is not a reason); מש״ל = מה שהיה להוכיח; ש״ש = שווה שוקיים;
  נ״ל / כנ״ל = כנזכר לעיל (as a reason: ditto, P5); מש״ז = משולש ישר זווית; ז״א = זאת אומרת.
- **Curved lines:** handwritten lines often curve up or down across a row. In a proof table
  a reason may start low at the right (next to its statement) and rise to the left into the
  row above. Follow each line from its first word; do not merge two lines that share a row,
  and match each reason to its own statement. Case (16.12.26): a short "צ״ל" and, below it, a
  rising line "תיכון במשולש ישר זווית מאונך לבסיס שלו" (the reason for AG⊥BC). I read them as one
  line, marked it orange with a wrong guess, and put a note over the rising line. The
  student wrote "ישר זווית" instead of "שווה שוקיים": a wrong reason, −5% (P1).

### R13. Guessing a value is forbidden (the teacher, 16.12.26; superseded by A0-3: what rests on the guess is not graded)
Substituting an arbitrary value to make an unknown disappear is guessing, "and that is not
allowed in an exam": −20% on the step (e.g. 10% of 30%), even when the formulas before it are
correct carried errors. Case: the sums had different bases ((8/3)²ⁿ and 2²ⁿ, from a wrong
ratio in an earlier part), so n did not cancel; the student replaced both powers by the first
power (2n = 1) and solved for k. Note on the page: "הוצב 2n = 1: ניחוש ערך, אסור", and in the
margin that when an unknown does not cancel as expected, the earlier part should be rechecked.

### R15. Wrong integral limit, area identified correctly (the teacher, 17.12.26; now: ASK the teacher, A0-4)
The student integrated the right function (−g for an area under the x-axis) but with a wrong
limit (a value of k instead of x = −1). This is not a "wrong identification of the area"
(which would remove the rest of the part) but an error in one step: half of the
identification step, and the antiderivative, the substitution and the parameter graded as
carried errors by their own method. Case: student T, 6ה(2): 16 of 25 (I first gave 5).

### R14. Sign of a derivative after cancelling (the teacher's wording, 16.12.26)
When a sign table of f′ is wrong after the student cancelled factors, add her note word for
word: "חשוב לשים לב שאם מצמצמים את הנגזרת המכנה כבר לא חיובי בהכרח ולכן כשמציבים ערך כלשהו -
חשוב להציב גם במונה וגם במכנה". Reversed signs with correct coordinates: 7.5% of 20% (5% for the
critical points, half of the 5% for coordinates with swapped types).

## A3. No-deduction rules (comment + inline fix + tip)

- **N1. Missing parentheses in an integral** (∫6x²−18x+12dx): no deduction. Draw red
  parentheses in place and write **"חובה סוגריים!"** beside them. Add a margin comment
  and a tip.
- **N2. Same letter for two constants** (c and c): no deduction. Add red subscripts 1 and 2
  next to every c (C1 in the g′ work, C2 in the g work). Comment and tip.
- **N3. Renamed function** (the question is about g, the student writes f, f′, ∫f): no
  deduction, but the teacher considers it **very important**: circle each wrong name,
  write the correct one beside it, add a margin comment and a tip that quotes the
  example ("אצלך g(x) הפכה ל־f(x) לאורך כל התרגיל").
- **N4. Wrong statement of a condition** (g(x)=10 instead of g(2)=10): circle, write
  the correct form, comment.
- **N5. Extremum type by elimination** (x=1 is given as the maximum, so the other
  critical point x=2 must be the minimum): full credit, with a comment that a sign
  table would justify it fully.
- **N6. Skipped algebra** (jumping from an equation straight to x=7): no deduction,
  comment "כדאי להראות את המעבר האלגברי".
- **N7. Self-corrected errors** (wrong first line, corrected in the next line): no
  deduction; mention it in the comment.
- **N8. Obvious slip** (superseded by A0-2: about 10% when it does not change the question substantially) that does not change the understanding (a forgotten minus sign, x=4
  written for x=−4 when the reasoning is clearly about −4): no deduction; inline fix and the
  comment "שכחת את המינוס, הפעם לא יורד ניקוד". Always list it as a judgment call.
- **N9. Wrong angle name** in a proof line (∠ARK where ∠MAR is meant), x-intercepts written
  as x-values instead of points, a quadrilateral named out of vertex order (MGAK for
  MAGK): circle and write the correct form; no deduction.
- **N10. Crossed-out work** and draft pages are not graded; say so in the margin. A page with
  "לא להגשה" written on it (often diagonally at the top, sometimes in red) is a draft in the
  teacher's sense: not graded and not counted. Look for it on every page before grading.
- **N11. Axes without names** (x and y missing on a sketch): no deduction; write "יש לציין את
  שמות הצירים x ו־y" next to the sketch, and a general tip.
- **N12. Wrong shape of a sign sketch** (the teacher, 11.11.26): f″ = (9x−63)/(2√(3x−12)) has a
  positive denominator, so its sign is the sign of the numerator, a LINEAR function. A
  student who drew a parabola for the signs (with correct intervals) loses nothing: circle
  the sketch, write "המכנה חיובי, ולכן הסימן נקבע לפי המונה 9x−63: ישר עולה", and draw in red
  next to it the rising line through 7, with − BELOW the axis before 7 and + ABOVE the axis
  after it (the teacher's rule: signs are drawn on the side of the axis where the graph is).
  Margin note and tip.
  The same for f′ = (x−13)√(3x−12): the root is non-negative and does not change the sign,
  so only the first-degree factor x−13 decides it: a rising line through 13, − below the
  axis before 13 and + above it after 13. A student who analysed these signs as a parabola:
  circle, write "השורש אי־שלילי, ולכן הסימן לפי x−13", draw the line, no deduction.
- **N14. Ambiguous writing whose intent is clear** (the teacher, 17.12.26): when what a student
  wrote can be read two ways (e.g. it is unclear whether a valid solution m = −2√3 was
  rejected) but the rest of the page shows what was meant (both answers kept): NO deduction,
  but always a margin note and a tip, in the teacher's spirit: "הכתיבה לא ברורה, ובודק עלול
  לפרש אותה אחרת ולהוריד נקודות. לא כדאי להיות תלויים בטוב ליבו של הבודק: לכתוב ברור
  וחד־משמעי, בלי מקום לפרשנות." She considers this note very important. Mark the spot with a
  ring and "לא ברור: …?" beside it.
- **N15. Do not advise simplifying a derivative before analysing it** (17.12.26): the class keeps
  the unsimplified denominator, e.g. (x³ − m)⁴, because an even power is positive and the sign
  then depends on the numerator alone. Never write a tip like "עדיף לצמצם"; if a student did
  simplify, the denominator is no longer necessarily positive, so values must be substituted
  in both numerator and denominator.
- **N16. Leniency with a note** (the teacher, 18.12.26): the teacher may decide not to deduct
  where the rubric or the בגרות would ("אבחר להיות רחמנית"). Then the step keeps its credit,
  but the margin note still names what is missing, says that in an exam points would be lost
  for it, and says that this time nothing was deducted; the inline label is "הפעם בלי הורדה"
  instead of the deduction. The same for unclear handwriting or reasoning that she accepts to
  help the student: full credit, plus a note that unclear writing may cost points in an exam,
  and how to write it clearly. Case: student Y, 1ג (no factorisation, −20% waived) and 5ג
  (unclear rejection of a solution, accepted).
- **N17. A table without an explanation** (the teacher, 18.12.26): a table that checks options
  against a graph (or any table of signs or checks) with no words on how it was filled may not
  be accepted by an examiner. Always add a note and a tip: write next to each row why it fits
  or is rejected.
- **N13. A correct answer that is hard to read is not wrong** (11.11.26): the student wrote
  the concave-down interval starting at the edge 4, and I deducted 5% for a missing domain
  start. If a reading decides a deduction and is not certain, mark it in orange (R12), give
  the credit the clear reading supports, and ask. Use the student's other parts as evidence
  (a student who moved the domain edge correctly in ו most likely wrote it in ד too).

## A4. Inline marking rules (on the student's solution)

The teacher wants every error marked **inside the student's own solution**, not only in
the margin:
- Circle the wrong writing (red ellipse) and write the **correct form right next to it**
  in red. Example from the teacher's own paper: the wrong integral circled, with
  "g′(x) = ∫g″(x)dx = ∫(12x − 18)dx" written beside it.
- Deductions: red ellipse plus a red label with the real minus sign, e.g. "−5%", "−15%".
- Correct steps: green check plus the green percentage the step earned, e.g. "✓ 20%".
- Missing parentheses: red ( ) drawn in place, plus "חובה סוגריים!".
- Constants: red subscripts 1 / 2.
- Inline notes on grid paper are written INSIDE a grid row, on a white background, never
  across the printed grid lines (the teacher's rule: notes on the squares are hard to read).
  fix() and unclear() do this automatically (label()): they move the note to the middle of
  its row, and enlarge it as far as the row and the free room allow (the teacher prefers the
  larger size), without covering the student's writing or another note. Give two notes different rows (at least one row apart), or
  they land in the same row and overwrite each other.
- Scores (green ✓ + percentage) and circled red deductions must NEVER sit on the student's
  writing (the teacher's rule, repeated 11.11.26: "every deduction in red or score in green
  next to the right place in the solution, but not on the writing itself, unless there is
  really no free room"). Put each one in an empty spot next to the line it scores. ok() and
  deduction() check this when the page is saved (free_spot()): a label that would cover
  writing or another mark moves to the NEAREST free spot (search widens step by step), and
  lands on writing only if there is no free room at all. Still choose free coordinates
  yourself (right after the line it scores) and look at every label on a full-resolution
  crop; a label must stay next to ITS step, never drift to another part.
- A note's white background must never hide the student's writing or sketch (the teacher's
  rule, 11.11.26: "if you circle an error in red, no white background: the wrong writing or
  drawing must stay visible"). flush() moves a note whose spot covers ink to the nearest
  free spot. Never write a note inside or across a circled error or a sketch.
- Error marks (ring(), bad(), unclear()) must never cover the student's writing (the teacher's
  rule). Since 16.12.26 they are thin rounded RECTANGLES (RING_STYLE = 'rect', 4 px, 14 px free
  margin around the box), not ellipses: a thick ellipse cut through the corners of the
  expression it circled (the teacher sent a screenshot). The line is also skipped wherever the
  scan has ink. Give the box of the circled expression only, not of its neighbours.
- A note is moved off the writing when its box holds more than 15 ink pixels (it was 40, which
  let a note sit on the top of a faint curved line). Still check every note on a
  full-resolution crop.
- Deduction labels inside the paper ("−5%") are as large as the green percentages (52 px)
  and circled in red (the teacher's rule). fix() draws any red text of the form "−X%" this
  way automatically (deduction()); keep about 60 px free around it, so it does not touch a
  correction or a ring beside it.
- Unreadable spots: orange ellipse + "? כתב לא ברור. פוענח כ: ..." (`unclear()`), R12.
- Missing triangle name in a reason: write the triangle ("△RAK" or "במשולש MAK") in the
  REASON column, just above the word or the start of the reason, with a small red V
  pointing to it (`tri()`). Never next to the statement.
- A missing conclusion: write it in red where it should be ("⇒ AR = 2·MK") with the
  deduction, and "חובה להגיע בדיוק לביטוי שביקשו להוכיח" right below it.
- Every inline note sits next to the exact line it refers to.
- **Blue circled total at the end of every question's solution**: the question's total
  percentage, e.g. a blue "55%" inside a blue ellipse, in free space right after the
  last line of that question.
- Score box (ציון) on the first page: the final grade as a fraction (grade_frac).
- Never cover the student's writing with your text; place corrections in free grid space
  next to the error, and verify placement on a full-resolution crop.

## A5. Margin comment rules

- A white margin is added on the left of each page; comments are right-aligned Hebrew.
- One note per rubric step, placed at about the height of that step on the page.
  Heading format: "<step name>: <verdict>. X% מתוך Y%", e.g.
  "סעיף ג: 0% מתוך 15%", "מציאת C2: נכון. 20% מתוך 20%".
- Body: what is wrong, why, and the correct answer.
- **Math in comments, explanations and tips (the teacher's rule, 19.12.26):** a student who
  reads Hebrew must recognize every math expression at once and read it right, as in a Word
  equation: a fraction with the numerator over the denominator, a raised power, a lowered
  index, a root over the whole expression, an integral with its limits. The expression sits
  inside the Hebrew sentence and the Hebrew goes on right after it ("לכן eˣ = 1 ומכאן x = 0").
  An expression is never cut: if it does not fit on the line, all of it moves to the next
  line. Apart from that, no line break is needed before or after a formula. This one rule
  replaces every earlier note on spacing, line breaks or notation of formulas in comments.
- Addressed to the student, in natural Hebrew, at eye level, short sentences.
- Gender-neutral where possible ("הסקת", "כתבת", "יש לסמן"); avoid imperatives that
  carry gender such as "שים לב".
- Use the maqaf for prefixes before numbers and symbols (ב־x=13, ל־g(x)), the real
  minus sign "−", and the double prime "″" for second derivatives.
- Write deductions inside Hebrew sentences in words ("ועל כך יורדים 10%"), not as "(−10%)":
  a parenthesized negative percentage renders reversed.

## A6. Summary page rules (last page(s) of the PDF)

- Title: "משוב: <student name>, <class>, מבחן <date>"; subtitle saying which questions
  were graded and that percentages are out of 100% per question.
- Table columns: סעיף | מלא (נק׳) | התקבל (נק׳) | אחוזים: התקבל מתוך מלא | הערה.
  One row per rubric step, plus deduction rows (R4), plus a total row per question.
- Under the table: per-question percentages and "ציון סופי: X מתוך 100 (מעוגל: N)".
- **"נקודות לחיזוק" (points to strengthen):** each point refers to a specific question
  and part, unless it is general to the whole exam, and includes a **brief example**
  from the student's paper. A strong paper also gets a positive general point. Format:
  "• שאלה 1: לכתוב אינטגרל באופן מלא, עם סימן האינטגרל ועם dx. אצלך חסר dx בכל החישובים."
  "• כללי: לבדוק שמסקנות לא סותרות מסקנות קודמות. למשל, ..."
- The page must never be cut off: build_summary continues the tips on a second page
  ("(המשך)") and returns the list of pages; pass it to save_pdf.

## A7. Reporting to the teacher in chat

- Answer in Hebrew, at eye level, short.
- Per student: final grade and per-question percentages; a table of the parts that lost
  credit with the main reason; then **numbered judgment calls** the teacher should check
  on the original paper, each with the score change if she decides otherwise.
- A separate "קטעים לא קריאים" list for every doubtful reading (R12).
- Do not invent rubric weights. If a question has no rubric, say so and ask.

### Decisions from מתכונת 1, questionnaire 571 (the teacher, 16.12.26)
- **Geometric sequence:** bₙ₊₁/bₙ = q = 3 written and boxed proves that B is geometric; no
  verbal conclusion ("the ratio is constant, so B is geometric") is required. Full credit.
- **Correct method, wrong value substituted** (a₃ = 3 instead of 1/3 in the first term of a
  sequence): half of the step.
- **"A segment that splits a triangle into two of equal area is a median"** without the common
  height and AD = BD: −5%.
- **A theorem about the wrong kind of triangle** ("תיכון במשולש ישר זווית מאונך לבסיס" for an
  isosceles triangle): a wrong reason, −5%.
- **Two attempts, neither crossed out:** the circular grades the FIRST attempt; on an internal
  exam ASK the teacher (A0-14). (This exam: the last attempt was graded.)
- **t = m² substitution** in a biquadratic equation need not be shown.
- **Quotient of a product sequence** 1/9 instead of 1/81: −8% (rubric line).
- **A correct derivative line followed by a wrong simplification** that was then used (and
  gave the right parameter by chance): graded as a derivative error (R10d), flagged to the
  teacher; a wrong simplification that was NOT used costs nothing.

### Additional decisions from the calculus batch (apply for consistency)
- **Integration by the "(u)²/(2u′)" shortcut:** valid only when u is linear. ∫(12x−18)dx
  written as (12x−18)²/24 + C is correct (the constant differs, C absorbs it): full credit.
  The same shortcut applied to 6x²−18x+12 is wrong: 0 for that integration step, and the
  following C2 step keeps its credit as a carried error (R10c).
- **Invented conditions are not carried errors:** finding C2 from g(1)=0, g(0)=10 or
  "C=10" with no reasoning gets 0 for C2 (the condition is not in the question), together
  with 0 for the minimum step.
- **Concavity read from the f′ table** (boundary at the extremum, no f″ at all): 0 for the
  concavity step (no f″ link to reward), unlike R6 where the f″ sign table was used.
- **Copying error inside a derivative** (denominator written 2√(3−12), x missing, throughout):
  −5% on the derivative step (same weight as R10b).
- **Domain written as "√(3x−12) ≥ 0"** with the right answer x≥4: no deduction, inline note
  that the condition is 3x−12≥0.
- **Sign table that includes values outside the domain** (a sign left of x=4) with the right
  conclusion: no deduction, inline ring and comment.

## A8. Decisions taken but not yet confirmed by the teacher

Open at the end of the last session. List them as judgment calls until the teacher answers:
- f″(7) written equal to the numerator **after** the student explicitly stated that only the
  numerator can vanish: graded without deduction. R10b (−5%) was applied only when the
  equality was written with no such remark.
- Concavity of f read from the f′ table: 0%. Alternative for consistency with R6: 5%.
- g(x)=−f(x−2) with the concavity flipped correctly but shifted the wrong way (inflection
  at 5 instead of 9) and no domain: 0%. Alternative: 5% for the correct flip.
- Overwritten digits (9 written over 7): graded by the final digit, flagged.
- Correct method but the final conclusion written reversed (AR=½MK instead of AR=2·MK):
  half of the part. Alternative: 0.
- Correct extremum coordinates with all types swapped: half of the part. Alternative: 0.
- G8 (half credit in a substitution-checkable part after a wrong sketch) was read as "the
  answer follows the wrong graph"; confirm the reading the first time it applies.

## A9. Functions, sketches and claims (G1 to G9)

### G1. Claims ("קבע אם הטענה נכונה, נמק")
Each claim: half of its weight for the verdict, half for the explanation. A verdict without
an explanation gets half.
### G2. Only the true claim addressed: −5%
A student who wrote only which claim is true and did not address the false one misread the
wording of the question: deduct **only 5%** for the unaddressed claim (a reasoned true claim
and no word on the false one = 35% of 40%). If the true claim also has no explanation, that
claim still gets half (e.g. "II" alone = 15% + 10% = 25% of 40%).
### G3. Explanations that count
"According to the sketch, not all of the function is below the x-axis" is a full
explanation when the student drew the graph. "The graph only flips" (for h = −f) is
accepted as a full explanation. "According to the sketch" with the sketch crossed out is not.
### G4. Parameter values (e.g. values of c for which f(x)+c touches the x-axis)
Each value carries its weight; a missing value loses it; an extra wrong value → −5%; all
values with reversed signs → 10% of 30% (−20%).
### G5. Intersection points
Missing the y-intercept → −5% (5% per point). x-values instead of points: accepted, inline note.
### G6. Inequality f(x) ≤ 0 (or ≥ 0)
Missing an isolated tangency point (x=−2 where the graph touches the axis) → half of the
part. Missing the equality sign at an endpoint → −5%.
### G7. Values at the extrema
The y-value at a known x is found by substitution. Solving f=0 instead, or an expansion that
drops a term → 0 for the part (R9).
### G8. After a wrong sketch
Parts that are read from the graph (increase and decrease, sign, inequality) are graded as
carried errors by the student's own graph. A part that can be checked by simple
substitution in the function (claims about f(−4) or f(3)·f(5)) gets **half** if its answer
follows the wrong graph.
### G9. Unanswered parts
0, with a short margin note "לא נענה" and the correct answer in the margin when short.

## A10. Geometry proofs (P1 to P12)

### P1. Reasons: the teacher's three levels
- A wrong or missing reason → **−5%** of the part, never more than 5% for one reason.
- Missing key words in an otherwise correct reason → **−2.5%** (P2).
- Imprecise wording that keeps the meaning → comment only, no deduction (P10).
0 for the part if the chain breaks, the proof assumes what is to be proved, or the whole
proof rests on a false statement (e.g. "alternate angles" between lines that are not parallel).
### P2. Missing key words in a reason: −2.5%
The word "במשולש" must appear in a triangle theorem: "במשולש, מול זוויות שוות מונחות צלעות
שוות". Without it → **−2.5%**. Naming WHICH triangle is optional (it may be in
parentheses, "במשולש (MAK)"). The same −2.5% for the missing key words of "במשולש שווה שוקיים
הגובה לבסיס הוא גם תיכון", and for a trapezoid midsegment phrased like a triangle one
(correct: "קטע שיוצא מאמצע שוק בטרפז ומקביל לבסיסים הוא קטע אמצעים בטרפז"). Inline: "חסר:
במשולש" in the reason column with a V.
### P3. A triangle theorem used in a quadrilateral: −5%
Using "מול זוויות שוות מונחות צלעות שוות" to conclude AM=RK in a trapezoid (no triangle) is a
wrong reason: −5% (it was −10% before the teacher set the scale in P1). The correct reason:
"טרפז שבו הזוויות שליד אותו בסיס שוות הוא טרפז שווה שוקיים".
### P4. "Base angles" before isosceles is shown: −5%
"משולש שבו זוויות הבסיס שוות" when the triangle is not yet known to be isosceles: there are
no base angles yet. Correct: "במשולש, מול זוויות שוות מונחות צלעות שוות".
### P5. Ditto marks as a reason: −5%
" or כנ״ל where the reason differs from the line above = a missing reason.
### P6. A theorem whose condition was not proved: −5%
"A quadrilateral with opposite sides equal is a parallelogram" when only parallel sides
were shown. Write the correct theorem beside it.
### P7. Required shape not reached
Proved a parallelogram but never reached the rhombus asked for → 5% of 15%.
### P8. Reach the exact expression: −5%
The proof must end with exactly the expression asked (AR = 2·MK). AR=4x and MK=2x without
writing AR=2·MK → −5%, the missing line in red with "חובה להגיע בדיוק לביטוי שביקשו
להוכיח" right below it. In the teacher's words: do not leave the checker any extra step.
### P9. Triangle midsegment: name the triangle
If the triangle is never named anywhere in the whole proof (statements or reasons) → −5% once
for the question. If it is named somewhere, no deduction: an inline note in each reason that
omits it.
### P10. Wording notes without deduction (inline + margin)
- (Dropped by A0-18: reasons like "כלל המעבר" / "כלל החיבור" are not required; no note.)
- Trapezoid: "טרפז שבו הזוויות שליד אותו בסיס שוות הוא טרפז שווה שוקיים".
- Triangle midsegment equals half the THIRD side (a general triangle has no "base").
- Trapezoid midsegment: "קטע אמצעים בטרפז שווה למחצית סכום הבסיסים" and the formula
  EF = (MK + AR) / 2.
- "יש לדייק בנימוקים!" next to an imprecise reason (no extra deduction when the part already
  lost its credit).
- A reason should cite every statement it relies on ("לפי 2 ו־6").
### P11. Givens
Before marking a "נתון" as wrong, check the question body and the line before each part.
### P12. Part split
Agree the split of each proof part in Phase 1 and record it in the session rules.
### P15. Direct theorem instead of its converse: −5%
Concluding that a segment bisects an angle from the ratio of the sides needs the CONVERSE of
the angle-bisector theorem. A reason that names the theorem without "הפוך" ("יחס של משפט חוצה
זווית") is a wrong reason: −5% (the teacher, 17.12.26). The same for any theorem used in the
direction opposite to the one it states.

### P13. A needed statement without its real reason: −5%
MK=2x justified by "הצבה" when it follows from a midsegment (EL is a midsegment in △AMK, so
MK = 2·EL) is a missing reason: −5%. Write the real reason beside it.
### P14. The same angle under another name (the teacher, 16.12.26)
An angle has several legitimate names: any point on each of its rays names it (∢DAM = ∢BAG =
∢BAM when D lies on AB and M on AG). Before marking a line as missing or a reason as
unproved, look through the student's earlier lines for the same angle written with other
letters, and accept every legitimate name. Case: in part ג I deducted 4% for a missing line
"AG bisects ∢BAC"; three lines earlier (part ב) the student had proved ∢DAM = ∢FAM, which is
the same statement in other letters. Correct: no deduction.

---

# Part B. Worked examples

Real grading done with this teacher, anonymized. Read this before grading the first paper
of a session: it shows the level of strictness, the wording of comments, and how the
teacher corrected the first drafts. The rules these cases produced are in Part A.

## B1. Exam 1: 11th grade calculus (questionnaire 571, 22.10.26)

120 minutes, 4 mandatory questions, 100 points. Only questions 1 and 4 had a rubric.

**Question 1 (15 points).** g″(x) = 12x − 18. g has a maximum at x = 1 and its minimum
lies on the line y = 10. Find g(x).
Solution: g′(x) = 6x² − 18x + C1, g′(1) = 0 gives C1 = 12, so g′(x) = 6(x − 1)(x − 2).
The minimum is at x = 2. g(x) = 2x³ − 9x² + 12x + C2, g(2) = 4 + C2 = 10 gives C2 = 6.
**g(x) = 2x³ − 9x² + 12x + 6.** Rubric: five steps of 20% (g′; C1; minimum (2,10); g; C2).

**Question 4 (35 points).** f′(x) = (x − a)·√(3x − 12).
- א. Domain x ≥ 4 (10%). ב. f″ (15%), inflection at 7 gives a = 13 (15%).
- ג. x = 4 endpoint maximum, x = 13 minimum (15%).
- ד. f″(x) = (9x − 63) / (2√(3x − 12)): concave down 4 < x < 7, up x > 7 (15%).
- ה. Sketch: from (4,0) with zero slope, decreasing, inflection at 7, minimum at 13, through
  (19,0) (15%).
- ו. g(x) = −f(x − 2): domain x ≥ 6; concave up 6 < x < 9, down x > 9, inflection 9 (15%).

Setup check reported to the teacher: all final answers correct; a theorem not named in a
solution of question 3; a label S_ABCD where the question gives triangle BCD; a sign table
headed f instead of g; 15% steps came to 5.25 points (solved by grading in percentages).

| Student | Q1 | Q4 | What decided the grade |
|---|---|---|---|
| A | 100% | 65% | c and c (subscripts), missing parentheses (comment); ד x<7 (−5%); sketch shows a maximum where ג found a minimum (0); ו not answered |
| B | 55% | 45% | g written as f; g″=0 for the minimum (0); y=10 never used (0); no dx (−5%); domain x>4 with x≠a (0); endpoint type missing (−5%); ד split at 13 (5%); sketch contradicts ד (0) |
| C | 100% | 45% | equality bar erased (half); f″ as numerator (−5%); squared product, "no solution" (0); sketch only axes (0); ו x=9 only (5%) |
| D | 100% | 60% | minimum type not checked (full credit after the teacher's correction, R7), C2 full; a=7 confusion (5%); sketch inflection at 5 and no zero slope (0) |
| E–N | | | the sketch rule decided most differences: one sketch in fourteen met every requirement |

## B2. Exam 2: 10th grade 5 units, layered exam (26.10.26)

**Question 1 (30).** Transformations: g(x) = f(x+2): min (−4,−4¼), max (−1,1), min (1,−¾);
h(x) = −f(x) claims: i false (h has points above the x-axis, e.g. (−2,4¼)), ii true (max of
h is 4¼ < 5); values of c for f(x)+c tangent to the x-axis: ¾, 4¼, −1.
Rubric: א 10% per point; ב 20% per claim (half for the explanation); ג 10% per value.

**Question 2 (30).** f(x) = (x+2)²(4−x): intersections (0,16), (−2,0), (4,0) (5% each);
extrema (2,32), (−2,0) (5% each); sketch 15%; increase −2<x<2, decrease x<−2, x>2 (15%);
positive x<−2 or −2<x<4, negative x>4 (15%); f(x)≤0: x=−2 or x≥4 (10%); two claims about
f(−4) and f(3)·f(5) (10% each).

**Question 3 (40).** Isosceles trapezoid MARK with AK bisecting ∠MAR: א MARK isosceles
(30%: 10 alternate angles, 10 ∠MAR=∠ARK=2α, 10 conclusion); ב MK=MA (10%); ג EF midsegment
(10%); ד(1) EL midsegment in △AMK (10%); ד(2) AR = 2·MK (10%); ה MAGK rhombus (15%);
ו MK=MA=KR=4, AR=8 (15%). Givens inside the question: LF is a midsegment of △RAK; LF = 2·EL.

| Student | Q1 | Q2 | Q3 | Grade | What decided the grade |
|---|---|---|---|---|---|
| P | 100% | 95% | 92.5% | 96 | x=−2 missing in f≤0 (half); forgotten minus in a claim (no deduction); "מול זוויות שוות…" without "במשולש" (−2.5%); parallelogram by "opposite sides equal" when only parallel was shown (−5%) |
| Q | 70% | 90% | 65% | 74 | claim ii reversed (0); c=−1 missing; f≤0 not answered; "base angles" (−5%); ditto marks (−5%); ד(1) missing; AR=2·MK not written (−5%); only a parallelogram (5 of 15) |
| R | 100% | 100% | 95% | 98 | "base angles" in a triangle (−5%); triangle names missing in some midsegment reasons (named elsewhere: notes only) |
| S | 60% | 95% | 100% | 87 | shifted right instead of left (0); claim ii without explanation (half); x=−2 missing |
| T | | | | 82 | extremum types swapped (half); only "II" for the claims (G2: 25 of 40); claim 1 explanation not about x=−4 (half); claim 2 explanation unreadable (half, the teacher's decision, R12); triangle theorem used in the trapezoid (−5%); "במשולש" missing (−2.5%); trapezoid midsegment phrased imprecisely (−2.5%); AR=½MK (half) |
| U | 70% | 10% | 0% | 24 | points of f not shifted (0); f=0 solved instead of substitution and x³ dropped (0); sketch on wrong points (0); ד–ז and question 3 not answered |

## B3. Feedback history (what the teacher changed, in order)

Exam 1 (calculus):
1. "All scores in percentages out of 100% per question; keep the points columns in the
   summary table and add a percentage column."
2. "An error in a sketch removes all the credit of that part. No partial credit on sketches."
3. "Part ג: no reference to the type of the endpoint extremum at x = 4: deduct 5%."
4. "Part ד: I accept the partial credit, it shows understanding of concavity and the sign of
   f″. But the sketch in ה must be disqualified: it contradicts earlier conclusions, and the
   inflection point is meaningless because it was not drawn with the correct concavity."
5. "Part א: the domain is completely wrong (missing endpoint and an unneeded exclusion at a),
   remove all the credit." Plus a new tip about contradictions (the 4 example).
6. Renamed function: "This is very important." "Deduct 5% if throughout the integral work
   there is no correct writing with the integral sign and dx." "Each point to strengthen
   should refer to a specific question, unless it is general, with a short example."
7. Photos of her own marking: red parentheses + "חובה סוגריים!"; a wrong integral circled
   with the correct form beside it. "Make these general guidelines."
8. "At the end of each solution write in blue the total percentage and circle it."
9. On student C: the erased equality; the missing denominator −5%; 5% for the inflection
   point even though the y value is wrong. Lesson: list every borderline reading as a
   judgment call with its score impact.
10. "A student who wrote only x>4 loses half the credit, only 5%." Lesson: a teacher may
   refine a rule after more papers; re-check every paper already graded.
11. On student D: carried error for C2; −20% for the minimum; part ד 5% only, the given
   inflection point makes it critical, and the graph gets nothing.

Exam 2 (10th grade):
12. Missing explanation for a claim → half. Missing (0,16) on the sketch → comment only.
    Proofs: −5% per reason. Extra wrong c value → −5%.
13. "According to the sketch, not all of the function is below the x-axis" with a drawn
    sketch → full. "The graph only flips" → full.
14. Triangle midsegment: name the triangle; −5% only if never named; the name goes in the
    reason column (her photo showed exactly where).
15. Parallelogram by a theorem whose condition was not proved → −5%.
16. Forgotten minus sign → no deduction, comment "שכחת את המינוס, הפעם לא יורד ניקוד".
17. Score box: only the final grade, as a fraction over 100, rounded up. The summary page
    must not be cut off.
18. Her geometry markings (a PDF of a marked paper): "base angles" in a triangle −5%;
    ditto marks −5%; only a parallelogram → 5% of 15%; wording notes; "חובה להגיע בדיוק
    לביטוי שביקשו להוכיח"; "יש לדייק בנימוקים". Lesson: copy her wording and placement exactly,
    and ask about any handwritten note that is not legible.
19. A note I wrote ("לא נתון!") was wrong: the statement was given before the part.
    Lesson: check the givens inside the question (P11).
20. Each note moved next to the line it refers to; trapezoid midsegment = "שווה למחצית סכום
    הבסיסים".
21. Only the true claim addressed → −5% only (G2); reversed signs of c → 10% of 30%;
    after a wrong sketch, carried errors by the student's graph, half in a part checkable
    by substitution (G8).
22. A triangle theorem used in a trapezoid → −10% accepted; "מול זוויות שוות…" without the
    word "במשולש" → −5% in every paper, applied retroactively to papers already graded.
    (Both were changed later, in item 23.)
23. The reason scale (P1): a wrong reason costs −5%, not 10%, also for a triangle theorem in
    a trapezoid; missing key words ("במשולש", "גובה לבסיס… גם תיכון") −2.5%; imprecise wording
    keeps the credit and gets a note. Naming WHICH triangle is optional. Applied to all papers.
24. Axis names: write "יש לציין את שמות הצירים x ו־y" next to every sketch without them;
    no deduction.
25. MK=2x justified by "הצבה" when it comes from a midsegment → missing reason, −5% (P13).
26. **Student T, claim 2:** I presented a reading of an unreadable explanation as if it were
    clear, and the teacher could not read it. Her decision: write "הנימוק לא קריא, ולא ברור
    איך הוא קשור לסעיף", half credit. Her standing instruction (R12): whenever handwriting is
    not readable, say so in the grading, mark it in orange and list it in the report, so she
    can read it herself and compare with my reading.

Exam 1 again, 11.11.26:
27. Student D2: the sketch in ה was correct and lost 5% by mistake → full credit; part ו got
   full credit although the domain of g still started at 4 → −5%. Green scores covered the
   writing.
28. Student L: the sketch was correct (a white-backed note hid it, so the teacher could not
   see it); part ד wrote the interval from the edge 4 → both full, Q4 100%. Rules: no white
   background over a circled error or sketch; a doubtful reading → orange, not a deduction.
29. Student T: part ו flipped but did not shift → −10%, "לא התייחסת להזזה האופקית של
   הפונקציה". Part ד: the f″ sign sketch drawn as a parabola → circle, note, and draw the
   rising line through 7 (N12), no deduction.
30. "Every red deduction and every green score next to the right place in the solution, but
   not on the writing, unless there is really no free room." Automated in free_spot().

Exam 3 (מתכונת 1, questionnaire 571, 16.12.26):
31. A page marked "לא להגשה" is a draft: not graded. I had graded it (Q5).
32. The student submitted 3 questions, so she meant the exam track (100/3 per question). When
   the track is in doubt, compute both grades and ask.
33. Thick red ellipses hid the writing they circled → thin rounded rectangles with a margin.
34. The teacher wants the rubric file (מחוון) kept up to date during grading: the agreed
   changes highlighted, a general rules section at the top, and a decision log at the end
   (case, decision, deduction), so she can answer students' questions later.
35. A "צ״ל" and a rising reason line were read as one line, and a note covered the rising
   line. The reason said "ישר זווית" for an isosceles triangle → wrong reason, −5%.
38. Derivative errors are never carried errors (R10d); the rubric was reverted to its
   original wording for derivatives and the objective function.
37. Student D (17.12.26): infinite-sum formula for a sum of 25 terms, before convergence was
   shown → the whole step (20%), not the 5% I gave. "ליד" for "מול" in a triangle theorem →
   −1%, not 2.5%. An explanation I marked orange was read by the teacher; copy her reading
   onto the page word for word and remove the orange mark.
36. Student M: substituting 2n = 1 to remove n is guessing a value → −20% (R13). Using f as
   the antiderivative of f′ instead of differentiating: "עשתה מעולה", full credit. Her own
   note on the sign of a cancelled derivative (R14). She asked for the formulas of a
   deduction to be shown typeset, because plain-text formulas were hard to read.

39. Mixed Hebrew, English and math in one line was hard to read → the new note style (C4):
   formulas on their own pink "$" lines, no English subscripts in Hebrew, space between notes.
   The teacher approved it on student T and asked to restyle the earlier papers.
40. Student T, 6ה(2): a wrong integral limit with the right integrand is a one-step error, not a
   wrong identification of the area: 16 of 25, not 5 (R15).
41. "יחס של משפט חוצה זווית" without "הפוך" → −5% (P15). Ambiguous writing whose intent is clear →
   no deduction, but the note about writing unambiguously (N14).
42. Weighting (number of questions, points, tracks, accommodations) is exam- and class-specific:
   keep it out of this skill, ask at the start of every exam (A1).
43. Open decisions are reviewed one student at a time ("Going over open decisions"). Student Y:
   no factorisation in 1ג → no deduction this time, with a note that an exam would deduct (N16);
   a table without explanation → note (N17); her reading of an unclear line copied in quotes,
   orange mark removed; unclear writing in 5ג accepted with a note on writing clearly.

44. The מפמ״ר circular of July 2026 was adopted (A0): the circular wins where it conflicts.
   The teacher chose: "ask" for a small slip in an integral limit, for a miscopied given that
   did not make the question easier, for a doubled solution and for extra questions on an
   internal exam; dx/parentheses 5% once per question; a note to the teacher on every
   substantial error; a bold note to the student on guessing; any axis in the sketch rule.

Decisions on student L (16.12.26):
- Pending decisions were missed because they were only in chat and the rubric was all
  yellow → yellow only for what waits for the teacher, in a review copy and in the rubric.
- "q = 3" proves the sequence geometric; a missing line was in fact proved earlier under
  other angle letters (P14); sharp corners in a sketch → note only.

Lesson: the first drafts were too lenient on sketches, domains and proof reasons, and marked
only in the margin. Start strict on R1, R2 and the P rules, and mark inline from the first
paper.

---

# Part C. Annotation guide (technical)

How to turn a scanned paper into the annotated PDF reliably. The hard parts are
placing marks exactly next to handwriting and rendering Hebrew mixed with math.

## C1. Pipeline

```bash
mkdir -p /home/claude/<student> && cd /home/claude/<student>
cp "<uploaded paper>.pdf" in.pdf
cp /home/claude/mxg/scripts/annotate_lib.py .
pdfimages -list in.pdf          # pages are usually one JPEG each; note sizes
pdfimages -png in.pdf raw       # raw-000.png, raw-001.png, ... (original scan pixels)
python3 /home/claude/mxg/scripts/grid_pages.py gp.png raw-00*.png   # first look
python3 /home/claude/mxg/scripts/grid.py raw-000.png g0.png         # gridded page
```
The PDF title often holds the student's name and class. Pages of different papers (and of
the same paper) can have different pixel sizes: always work per page with that page's own
grid. If a paper arrives as phone photos, use the images directly as the page sources.

Check every uploaded file before grading:
- **One file may contain several students.** Read the name on every page header. Split the
  pages per student, grade each separately, produce one PDF per student, and tell the
  teacher (including any name that is hard to read).
- **Sideways pages.** Rotate upright first: `Image.open(p).rotate(90, expand=True)` or
  `rotate(-90, ...)`; make both, look, keep the upright one, save it as a new raw file
  and annotate that.
- **Pages without the school header** have no score box: write the grade fraction in free
  space at the top of the first page.
- **Crossed-out work and draft pages** are not graded: margin note "דף טיוטה, לא נבדק" and
  keep the page in the PDF. Pages marked "לא להגשה" are drafts too.

Efficient batch routine (a handful of views per paper):
1. grid_pages.py composite of all pages, one view.
2. Crops of each question area at full resolution (about 2000 px wide is readable).
3. Write the script, run it, view a composite of all annotated pages; then full-resolution
   crops around each mark that might overlap handwriting; fix, rerun.

## C2. Reading coordinates

- Use grid images and crops; compute original coordinates from the crop offset and the
  scale the viewer reports ("Multiply coordinates by …"). Never estimate from picture
  size: estimates were off by 50 to 150 px in practice.
- For tiny targets (a subscript, a parenthesis), render the mark, then crop the OUTPUT at
  full resolution (`Image.open('a1.png').crop((M+x0, y0, M+x1, y1))`) and adjust.
- Output images have the margin added: final x = M + original x (M = 900). The library
  adds M for you; only `pts()` takes final coordinates.

## C3. Placing marks without covering the student's writing

- Corrections go into empty grid space next to the error: to the right of a line, under
  a boxed answer, or in empty rows. In a two-column proof (statement | reason), notes about
  a reason go in the reason column, in the empty row above or below it.
- Ellipses may cross the grid but should enclose the whole wrong expression.
- Deduction labels go just outside the ellipse. Check marks in free space at the end of
  the line that earns them, never over text. Both are moved automatically to the nearest
  free spot if they would cover writing (free_spot()); a note whose white box would cover
  ink is moved the same way (flush()).
- Note: the printed grid is blue like our totals. Our own marks are found by colour minus
  the straight grid lines (_taken()); never treat the grid as an obstacle, or the labels
  get pushed onto the writing.
- The blue total in free space right after the last line of the question's solution.
- Margin notes follow the order of the page; `note()` returns the next free y.

## C4. Hebrew and math text

- Pillow with raqm: pass logical text with `direction='rtl'`. Do not use python-bidi.
- `iso()` (called automatically by note(), fix(rtl=True), score_box() and build_summary())
  wraps every run of math inside Hebrew in LTR isolates, so "(−2, −4¼)", "x=−2 או x≥4",
  "KL=LA (טענה 19)" render in the right order.
- Still avoid: a negative percentage in parentheses inside Hebrew ("(−10%)" renders as
  "(10%−)"): write it in words. A long formula inside a Hebrew sentence with "=" chains:
  put it on its own "$" line in note().
- **Note style (the teacher approved it, 17.12.26):** mixing Hebrew, English letters and math
  in one line was hard to read because of the direction changes. So: Hebrew sentences carry
  only short symbols (x = 2, AC, k); every formula goes on its own "$" line, drawn left to
  right, right-aligned, on a light pink band (MATHBG); no English subscripts inside Hebrew (write
  "השטח של B", not S_B). Paragraphs of a note are separated by NOTE_PARA_GAP and notes by
  NOTE_GAP (she asked for space between notes). Many notes on one page are fine; if they do not
  fit, set annotate_lib.NOTE_SCALE = 0.85 before that page (note() prints a warning when a note
  runs off the page).
- Use "−" (U+2212), "″", "′", "∫", "√", "∠", "△", "⇒". DejaVu Sans has all of them.
- Use the maqaf "־" between a Hebrew prefix and a number or symbol: ב־x=13, ו־4.
- Math corrections on the page: `fix(..., rtl=False)`. Hebrew: `fix(..., 'rm', True)`;
  a centred Hebrew label: `fix(..., 'mm', True)`.

## C5. Checking the result

1. Composite preview of all annotated pages and the summary page(s).
2. Full-resolution crops around every inline mark (overlap with handwriting, bidi order).
3. Check the numbers: step percentages add up to the question total; summary table, margin
   headers, blue totals and the page 1 fraction all agree; the fraction is rounded up.
4. Rebuild the PDF after every change, and send it.

## C6. Common mistakes that already happened

- The summary page overwrote an annotated page: always save it as summary.png.
- Marks one row off because coordinates were estimated from a resized preview.
- Subscripts landed on the "=" sign instead of after the c. Verify with a crop.
- Parentheses drawn around "g(x)=" instead of around the integrand.
- A check mark or label drawn on top of handwriting: move it to an empty row.
- A hyphen "-" printed instead of a minus "−" in the table: format numbers with fmt().
- Hebrew text with math rendered in the wrong order: fixed by iso(); "(−10%)" still fails.
- The summary tips ran off the page: build_summary now continues on a second page.
- A note claimed "not given" for a statement that was given inside the question.
- A correction note placed far from the line it refers to: the teacher asked to move it.
- Two students' scripts in one folder overwrote each other's images: one folder per student.
- A guessed reading of unreadable handwriting was presented as certain: now R12 (orange
  `unclear()` mark + the "קטעים לא קריאים" list in the report).

---

# Part D. Scripts (write each to /home/claude/mxg/scripts/ exactly as given)

## D1. annotate_lib.py

```python
"""
annotate_lib.py - helpers for producing an annotated (graded) PDF of a scanned
Hebrew math exam paper.

Coordinate convention
---------------------
Every function that takes x / y works in ORIGINAL scan-pixel coordinates of the
student's page (the raw image extracted with `pdfimages -png`). A white comment
margin of width M is added on the LEFT of every page; the helpers add the M
offset for you. `note()` writes into that margin and only needs a y value.

Hebrew text
-----------
Pillow must be built with libraqm (check: PIL.features.check('raqm') -> True).
Pass LOGICAL Hebrew text and direction='rtl'. Never pre-process with
python-bidi get_display(): with raqm that double-reverses the text.

Typical use: see example_grade_student.py
"""
import math
import re
from PIL import Image, ImageDraw, ImageFont, features

FR = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
RED = (205, 20, 20)       # errors, deductions, corrections, comments
GREEN = (20, 130, 50)     # check marks and full-credit percentages
BLUE = (25, 60, 200)      # circled per-question total at the end of each solution
INK = (30, 30, 30)
GREY = (235, 235, 235)
M = 900                   # width of the left comment margin, in pixels
NOTE_PARA_GAP = 16       # space between paragraphs of a margin note (the teacher: easy to read)
NOTE_GAP = 30            # extra space after every margin note
NOTE_SCALE = 1.0         # set lower (e.g. 0.85) before a page whose notes do not fit
MATHBG = (252, 238, 238)  # light band behind a formula line in a margin note

if not features.check('raqm'):
    print('WARNING: Pillow has no raqm support, Hebrew will render reversed. '
          'Try: pip install --upgrade pillow --break-system-packages')


def F(size, bold=False):
    return ImageFont.truetype(FB if bold else FR, size)


_MATH = re.compile(r"[A-Za-z0-9()\[\],.=−+<>≥≤·¼½¾⅓⅔≠∞|′″√∠∢/⇒% ⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ₀₁₂₃₄₅₆₇₈₉ₙ₊₋∥∛∫°⊥απ]+")


def iso(text):
    """Wrap every run of math inside Hebrew text in LTR isolates (LRI ... PDI), with
    non-breaking spaces inside, so '(−2, −4¼)' and 'x=−2 או x≥4' render in the right
    order. Applied automatically by note(), fix(rtl=True), score_box() and build_summary()."""
    if '\u2066' in text or not re.search('[\u0590-\u05ff]', text):
        return text

    def rep(m):
        t = m.group(0)
        core = t.strip()
        if not re.search('[A-Za-z0-9∛√∢απ]', core):
            return t
        lead = t[:len(t) - len(t.lstrip())]
        trail = t[len(t.rstrip()):]
        pre, post = '', ''
        changed = True
        while changed and core:
            changed = False
            if core[-1] in '.,' or (core[-1] == '(') or (core[-1] == ')' and core.count(')') > core.count('(')):
                r = core[:-1]; post = r[len(r.rstrip()):] + core[-1] + post; core = r.rstrip(); changed = True
            if core and (core[0] in '.,:)' or (core[0] == '(' and core.count('(') > core.count(')'))):
                r = core[1:]; pre += core[0] + r[:len(r) - len(r.lstrip())]; core = r.lstrip(); changed = True
        if not re.search('[A-Za-z0-9∛√∢απ]', core):
            return t
        if core.count('(') != core.count(')'):
            # unbalanced parentheses: isolate word by word, parentheses stay outside
            parts = []
            for tok in core.split(' '):
                a = len(tok) - len(tok.lstrip('('))
                b = len(tok) - len(tok.rstrip(')'))
                mid = tok[a:len(tok) - b]
                if mid.count('(') == mid.count(')') and re.search('[A-Za-z0-9]', mid):
                    mid = '\u2066' + mid + '\u2069'
                parts.append(tok[:a] + mid + tok[len(tok) - b:])
            return lead + pre + ' '.join(parts) + post + trail
        return lead + pre + '\u2066' + core.replace(' ', '\u00a0') + '\u2069' + post + trail
    return _MATH.sub(rep, text)


def wrap(d, text, font, maxw):
    """Word-wrap logical (RTL) text to a pixel width."""
    text = iso(text)
    lines, cur = [], ''
    for w in text.split(' '):
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=font, direction='rtl') <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = w
    return lines + [cur]


# ---------------------------------------------------------------- page setup
def page(src):
    """Open a raw page image and add the left comment margin. Returns (image, draw)."""
    im = Image.open(src).convert('RGB')
    w, h = im.size
    out = Image.new('RGB', (w + M, h), 'white')
    out.paste(im, (M, 0))
    d = ImageDraw.Draw(out)
    d.line([(M - 12, 40), (M - 12, h - 40)], fill=RED, width=4)
    d._pending = []
    d._ded = []
    d._rings = []
    d._oks = []
    _save = out.save

    def save(*a, **k):                       # rings and inline notes are drawn just before saving
        _draw_rings(d)
        flush(d)
        _draw_oks(d)
        return _save(*a, **k)
    out.save = save
    return out, d


# ---------------------------------------------------------------- margin notes
HL = (255, 236, 60)      # yellow marker: a decision that waits for the teacher (review copy)
REVIEW = False           # True: draw the yellow marker behind notes given hl=True


def note(d, y, head, body=(), hs=42, bs=40, hl=False):
    """Margin comment, right-aligned to the margin edge.
    head: bold first line, e.g. 'סעיף ד: 10% מתוך 15%'
    body: list of paragraphs. A paragraph starting with '$' is drawn as a bold
          left-to-right math line (use for formulas such as '$4 < x < 7').
    Returns the y below the note, so notes can be chained without overlap."""
    x = M - 30
    hs, bs = int(hs * NOTE_SCALE), int(bs * NOTE_SCALE)   # a crowded page can set NOTE_SCALE < 1
    if hl and REVIEW:                        # mark the whole note first, then write on top
        y1 = note(ImageDraw.Draw(Image.new('RGB', (M, 10))), y, head, body, hs, bs)
        d.rectangle([18, y - 8, M - 22, y1 - 4], fill=HL)
    for ln in wrap(d, head, F(hs, True), M - 60):
        d.text((x, y), ln, font=F(hs, True), fill=RED, direction='rtl', anchor='ra')
        y += hs + 14
    y += 4
    for it in body:
        if it.startswith('$'):
            t, fs = it[1:], bs + 4
            while d.textlength(t, font=F(fs, True)) > M - 80 and fs > 24:
                fs -= 2                      # shrink long formulas to fit the margin
            w = d.textlength(t, font=F(fs, True))
            xr = x - 20
            d.rectangle([xr - w - 20, y - 6, xr + 12, y + fs + 10], fill=MATHBG)   # formula band
            d.text((xr, y), t, font=F(fs, True), fill=RED, anchor='ra', direction='ltr')
            y += bs + 26
            continue
        for ln in wrap(d, it, F(bs), M - 70):
            d.text((x, y), ln, font=F(bs), fill=RED, direction='rtl', anchor='ra')
            y += bs + 12
        y += NOTE_PARA_GAP
    try:
        if d._image.height > 100 and y > d._image.height - 15:
            print('WARNING: margin note runs off the page:', head, int(y), '>', d._image.height)
    except AttributeError:
        pass
    return y + NOTE_GAP


# ---------------------------------------------------------------- marks on the solution
def _check(d, x, y, s=60):
    d.line([(x, y), (x + s * 0.35, y + s * 0.45), (x + s, y - s * 0.55)],
           fill=GREEN, width=9, joint='curve')


def pts(d, x, y, t, color=RED, s=52):
    """Free text label in FINAL image coords (no margin offset added; pass M+x)."""
    d.text((x, y), t, font=F(s, True), fill=color, anchor='lm')


def ok(d, x, y, label):
    """Green check + green percentage (e.g. '20%') next to a correct item. Drawn when the
    page is saved; if the spot covers the student's writing it is moved to the nearest
    free spot (teacher's rule: a score must never hide the writing). See _draw_oks()."""
    if not hasattr(d, '_oks'):
        d._oks = []
    d._oks.append((M + x, y, label))


def _student_ink(im):
    """dark pixels of the scan that are writing, not printed grid lines"""
    import numpy as np, cv2
    g = np.asarray(im.convert('L'))
    dark = (g < 200).astype(np.uint8)
    h = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((1, 70), np.uint8))
    v = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((70, 1), np.uint8))
    grid = cv2.dilate(((h | v) > 0).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    ink = (g < 150) & ~grid
    ink[:, :M] = False
    return ink


def _taken(d):
    """pixels already used by our own marks (red / blue / green), not the printed grid"""
    import numpy as np, cv2
    a = np.asarray(d._image.convert('RGB')).astype(int)
    col = (np.abs(a - np.array(RED)).sum(axis=2) < 150) | (np.abs(a - np.array(BLUE)).sum(axis=2) < 60) | \
        (np.abs(a - np.array(GREEN)).sum(axis=2) < 90)
    c8 = col.astype(np.uint8)
    lines = cv2.morphologyEx(c8, cv2.MORPH_OPEN, np.ones((1, 70), np.uint8)) | \
        cv2.morphologyEx(c8, cv2.MORPH_OPEN, np.ones((70, 1), np.uint8))
    taken = col & ~(cv2.dilate(lines, np.ones((5, 5), np.uint8)) > 0)
    taken[:, :M] = False
    return taken


def free_spot(ink, taken, x0, y0, w, h, lo=M + 10, ranges=((200, 80), (450, 160), (800, 320))):
    """Teacher's rule: a score or a deduction stays next to its place in the solution but
    never on the writing. Returns the nearest (x, y) (top-left) of a w*h box that covers no
    student ink and none of our marks; only if there is no free room at all, the least bad one."""
    H, W = ink.shape

    def cost(nx, ny):
        if nx < lo or ny < 10 or nx + w > W - 10 or ny + h > H - 10:
            return None
        return int(ink[ny - 8:ny + h + 8, nx - 8:nx + w + 8].sum()) + \
            5 * int(taken[ny - 8:ny + h + 8, nx - 8:nx + w + 8].sum())
    c0 = cost(x0, y0)
    if c0 is not None and c0 < 15:
        return x0, y0
    best = None
    for rx, ry in ranges:                                       # widen the search step by step
        for dy in range(-ry, ry + 1, 10):
            for dx in range(-rx, rx + 1, 10):
                c = cost(x0 + dx, y0 + dy)
                if c is None:
                    continue
                sc = c * 30 + abs(dx) + 1.5 * abs(dy)
                if best is None or sc < best[0]:
                    best = (sc, x0 + dx, y0 + dy, c)
        if best is not None and best[3] < 15:
            break
    return (best[1], best[2]) if best else (x0, y0)


def _draw_oks(d):
    oks = getattr(d, '_oks', [])
    if not oks:
        return
    ink = _student_ink(d._image)
    taken = _taken(d)
    for (x, y, label) in oks:
        f = F(52, True)
        tw = d.textlength(label, font=f)
        w, h = int(75 + tw + 10), 80
        nx, ny = free_spot(ink, taken, int(x), int(y - 40), w, h)
        _check(d, nx + 4, ny + h * 0.62)
        pts(d, nx + 79, ny + h * 0.55, label, GREEN)
        taken[ny - 8:ny + h + 8, nx - 8:nx + w + 8] = True
    d._oks = []


def bad(d, box, x, y, label):
    """Red ellipse around an error (box = x0, y0, x1, y1) plus a red deduction label
    at (x, y), e.g. '−5%'. Use the real minus sign '−', not a hyphen."""
    _ring(d, box, RED, 7)
    deduction(d, M + x, y, label)


RING_GROW = 1.12   # ellipses are drawn a little larger than the box, around the writing
RING_STYLE = 'rect'   # teacher's choice (16.12.26): 'rect' = thin rounded rectangle around the
                      # box with a free margin, so the mark never crosses the writing;
                      # 'ellipse' = the older style
RING_PAD = 14         # free margin between the box and a rectangle mark
RING_W = 4            # line width of a rectangle mark


def _ring(d, box, color, w):
    if not hasattr(d, '_rings'):
        d._rings = []
    d._rings.append(([M + box[0], box[1], M + box[2], box[3]], color, w))


def _draw_rings(d):
    """Draw the ellipses so that they never cover the student's writing (teacher's rule):
    the ellipse is enlarged a little around its box, and the red line is skipped wherever
    the scan has dark ink, so the writing stays on top and readable."""
    import numpy as np
    rings = getattr(d, '_rings', [])
    if not rings:
        return
    im = d._image
    gray = np.asarray(im.convert('L'))
    ink = gray < 140
    for (b, color, w) in rings:
        if RING_STYLE == 'rect':
            e = [b[0] - RING_PAD, b[1] - RING_PAD, b[2] + RING_PAD, b[3] + RING_PAD]
            w = RING_W
        else:
            cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
            rx, ry = (b[2] - b[0]) / 2 * RING_GROW + 6, (b[3] - b[1]) / 2 + 3
            e = [cx - rx, cy - ry, cx + rx, cy + ry]
        x0, y0 = max(0, int(e[0]) - w), max(0, int(e[1]) - w)
        x1, y1 = min(im.width, int(e[2]) + w + 1), min(im.height, int(e[3]) + w + 1)
        if x1 <= x0 or y1 <= y0:
            continue
        lay = Image.new('L', (x1 - x0, y1 - y0), 0)
        ee = [e[0] - x0, e[1] - y0, e[2] - x0, e[3] - y0]
        if RING_STYLE == 'rect':
            ImageDraw.Draw(lay).rounded_rectangle(ee, radius=18, outline=255, width=w)
        else:
            ImageDraw.Draw(lay).ellipse(ee, outline=255, width=w)
        m = np.asarray(lay) > 0
        m &= ~ink[y0:y1, x0:x1]
        patch = Image.new('RGB', lay.size, color)
        im.paste(patch, (x0, y0), Image.fromarray((m * 255).astype('uint8')))
    d._rings = []


def ring(d, box, w=6):
    """Red ellipse only (no deduction label), for notation errors. Drawn when the page is
    saved, around the box and never over the student's writing (see _draw_rings())."""
    _ring(d, box, RED, w)


def _grid_lines(d, x0, x1, y, span=110):
    """y positions of the printed horizontal grid lines around y, between x0 and x1."""
    import numpy as np
    im = d._image
    W, H = im.size
    x0, x1 = max(0, int(x0)), min(W, int(x1))
    y0, y1 = max(0, int(y - span)), min(H, int(y + span))
    if x1 - x0 < 40 or y1 <= y0:
        return []
    a = np.asarray(im.crop((x0, y0, x1, y1)).convert('L'))
    rows = (a < 150).mean(axis=1) > 0.55
    lines, start = [], None
    for i, r in enumerate(list(rows) + [False]):
        if r and start is None:
            start = i
        elif not r and start is not None:
            lines.append(y0 + (start + i - 1) / 2)
            start = None
    return lines


GROW_MAX = 40      # inline notes are enlarged up to this size when there is free room


def _snap(d, x, y, t, s, anchor, kw):
    """move y to the middle of its grid row; return (y, size, top, bot, maxsize)"""
    f = F(s, True)
    bb = d.textbbox((x, y), t, font=f, anchor=anchor, **kw)
    ls = _grid_lines(d, bb[0] - 10, bb[2] + 10, y)
    above = [l for l in ls if l <= y]
    below = [l for l in ls if l > y]
    if above and below and 28 <= min(below) - max(above) <= 120:
        top, bot = max(above), min(below)
        y = (top + bot) / 2

        def fits(z):
            b2 = d.textbbox((x, y), t, font=F(z, True), anchor=anchor, **kw)
            return b2[3] - b2[1] <= bot - top - 10
        while s > 16 and not fits(s):
            s -= 2
        smax = s
        while smax + 2 <= GROW_MAX and fits(smax + 2):
            smax += 2
        return y, s, top, bot, smax
    return y, s, None, None, s


def _box(d, x, y, t, s, anchor, kw, top, bot, pad=6):
    bb = d.textbbox((x, y), t, font=F(s, True), anchor=anchor, **kw)
    return (bb[0] - pad, bb[1] - 4 if top is None else top + 3, bb[2] + pad, bb[3] + 4 if bot is None else bot - 3)


def _ink(a, box):
    """dark pixels inside box that are not printed vertical grid lines"""
    import numpy as np
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    H, W = a.shape
    x0, x1, y0, y1 = max(0, x0), min(W, x1), max(0, y0), min(H, y1)
    if x1 <= x0 or y1 <= y0:
        return 0
    sub = a[y0:y1, x0:x1] < 150
    cols = sub.mean(axis=0) > 0.7
    sub[:, cols] = False
    return int(sub.sum())


def _inter(p, q):
    return not (p[2] <= q[0] or q[2] <= p[0] or p[3] <= q[1] or q[3] <= p[1])


def flush(d):
    """Draw the pending inline notes of a page. Every note is first snapped into its grid row;
    then it is enlarged (up to GROW_MAX, as far as the row allows) only while its white box
    neither covers more of the student's writing or our marks nor touches another note."""
    import numpy as np
    pend = getattr(d, '_pending', [])
    deds = getattr(d, '_ded', [])
    dboxes = [_ded_geom(d, x, y, t, an)[1] for (x, y, t, an) in deds]
    if not pend:
        _draw_deds(d, deds)
        return
    a = np.asarray(d._image.convert('L'))
    W = a.shape[1]
    items = []
    for (x, y, text, s, fill, anchor, rtl) in pend:
        t = iso(text) if rtl else text
        kw = dict(direction='rtl') if rtl else {}
        y, s, top, bot, smax = _snap(d, x, y, t, s, anchor, kw)
        box = _box(d, x, y, t, s, anchor, kw, top, bot)
        items.append(dict(x=x, y=y, t=t, s=s, fill=fill, anchor=anchor, kw=kw, top=top, bot=bot,
                          smax=smax, box=box, ink0=_ink(a, box)))
    # teacher's rule (11.11.26): the white background of a note never hides the student's
    # writing or sketch (the circled error must stay visible) -> move the note to the
    # nearest free spot next to it
    if any(it['ink0'] > 15 for it in items):
        sink = _student_ink(d._image)
        taken = _taken(d)
        for q in dboxes:
            q = [int(v) for v in q]
            taken[q[1]:q[3], q[0]:q[2]] = True
        for it in items:
            if it['ink0'] <= 15:
                b = [int(v) for v in it['box']]
                taken[b[1]:b[3], b[0]:b[2]] = True
        for it in items:
            if it['ink0'] <= 15:
                continue
            b = [int(v) for v in it['box']]
            nx, ny = free_spot(sink, taken, b[0], b[1], b[2] - b[0], b[3] - b[1])
            x, y = it['x'] + nx - b[0], it['y'] + ny - b[1]
            y, s, top, bot, smax = _snap(d, x, y, it['t'], it['s'], it['anchor'], it['kw'])
            box = _box(d, x, y, it['t'], s, it['anchor'], it['kw'], top, bot)
            it.update(x=x, y=y, s=s, top=top, bot=bot, smax=smax, box=box, ink0=_ink(a, box))
            bb = [int(v) for v in box]
            taken[bb[1]:bb[3], bb[0]:bb[2]] = True
    for i, it in enumerate(items):
        for z in range(it['smax'], it['s'], -2):
            b = _box(d, it['x'], it['y'], it['t'], z, it['anchor'], it['kw'], it['top'], it['bot'])
            if b[0] < M + 5 or b[2] > W - 5:
                continue
            if any(_inter(b, o['box']) for j, o in enumerate(items) if j != i):
                continue
            if any(_inter(b, q) for q in dboxes):
                continue
            if _ink(a, b) - it['ink0'] > 60:
                continue
            it['s'], it['box'] = z, b
            break
    for it in items:
        d.rectangle(list(it['box']), fill='white')
        d.text((it['x'], it['y']), it['t'], font=F(it['s'], True), fill=it['fill'], anchor=it['anchor'], **it['kw'])
    d._pending = []
    _draw_deds(d, deds)


def _draw_deds(d, deds):
    """circled red deductions; moved to the nearest free spot if they would cover writing"""
    if not deds:
        d._ded = []
        return
    ink = _student_ink(d._image)
    taken = _taken(d)
    for (x, y, t, an) in deds:
        f, e = _ded_geom(d, x, y, t, an)
        e = [int(v) for v in e]
        w, h = e[2] - e[0], e[3] - e[1]
        nx, ny = free_spot(ink, taken, e[0], e[1], w, h)
        dx, dy = nx - e[0], ny - e[1]
        d.text((x + dx, y + dy), t, font=f, fill=RED, anchor=an)
        d.ellipse([e[0] + dx, e[1] + dy, e[2] + dx, e[3] + dy], outline=RED, width=5)
        taken[ny - 8:ny + h + 8, nx - 8:nx + w + 8] = True
    d._ded = []


_DED = re.compile(r'^\s*[−-]\s*\d+(\.\d+)?%\s*$')
DED_SIZE = 52      # deduction labels: same size as the green percentages


def _ded_geom(d, x, y, text, anchor, s=DED_SIZE):
    f = F(s, True)
    bb = d.textbbox((x, y), text, font=f, anchor=anchor)
    return f, (bb[0] - 24, bb[1] - 16, bb[2] + 24, bb[3] + 16)


def deduction(d, x, y, text, anchor='lm'):
    """Red deduction label inside the paper (e.g. '−5%'), as large as the green percentages
    and circled in red (teacher's rule). Final image coordinates; drawn when the page is saved."""
    if not hasattr(d, '_ded'):
        d._ded = []
    d._ded.append((x, y, text.strip().replace('-', '−'), anchor))


def label(d, xy, text, s, fill, anchor='lm', rtl=False):
    """Inline note on the paper (teacher's rules): written inside a grid row, on a white
    background, never across the printed grid lines, and as large as the free room allows.
    Notes are collected and drawn when the page is saved (see flush())."""
    if fill == RED and _DED.match(text):
        deduction(d, xy[0], xy[1], text, anchor)
        return
    if not hasattr(d, '_pending'):
        d._pending = []
    d._pending.append((xy[0], xy[1], text, s, fill, anchor, rtl))


def fix(d, x, y, text, s=40, anchor='lm', rtl=False):
    """Red correction written inside the solution, next to the circled error, inside a grid
    row on a white background (see label()).
    Math corrections: rtl=False. Hebrew corrections: rtl=True, usually anchor='rm'
    (or 'mm' for a centred label such as a triangle name above a reason)."""
    label(d, (M + x, y), text, s, RED, anchor, rtl)


def tri(d, cx, y, t, s=26):
    """Triangle name for a reason that omits it (e.g. '△RAK'), centred at cx just above
    the reason, with a small red V pointing down to it."""
    fix(d, cx, y, t, s, 'mm', True)
    d.line([(M + cx - 35, y + 18), (M + cx, y + 32), (M + cx + 35, y + 18)],
           fill=RED, width=4, joint='curve')


def parens(d, x1, x2, y1, y2, w=6, r=12):
    """Draw the missing '(' centred at x1 and ')' centred at x2, between y1 and y2.
    Put '(' in the gap between the integral sign and the first term, and ')' between
    the last term and dx. Always verify on a full-resolution crop."""
    d.arc([M + x1 - r, y1, M + x1 + r, y2], 90, 270, fill=RED, width=w)
    d.arc([M + x2 - r, y1, M + x2 + r, y2], 270, 90, fill=RED, width=w)


def sub(d, x, y, t):
    """Small red subscript, e.g. '1' or '2' to turn c into C1 / C2.
    Place it just right of and slightly below the letter c."""
    d.text((M + x, y), t, font=F(34, True), fill=RED, anchor='lm')


def total(d, cx, cy, text, s=64):
    """Blue circled total of a question (e.g. '55%'), placed at the END of that
    question's solution, in free space."""
    f = F(s, True)
    w = d.textlength(text, font=f)
    d.text((M + cx, cy), text, font=f, fill=BLUE, anchor='mm')
    d.ellipse([M + cx - w / 2 - 40, cy - s * 0.95, M + cx + w / 2 + 40, cy + s * 0.95],
              outline=BLUE, width=7)


def grade_frac(d, cx, cy, total, den=100, s=40):
    """Final grade in the paper's 'ציון' box as a stacked fraction, e.g. 97 over 100.
    total is rounded UP to a whole number (96.5 -> 97). Teacher rule: the box shows only
    the final grade, never the per-question percentages."""
    n = str(int(math.ceil(total - 1e-9)))
    f = F(s, True)
    w = max(d.textlength(n, font=f), d.textlength(str(den), font=f)) + 16
    d.text((M + cx, cy - 6), n, font=f, fill=RED, anchor='mb')
    d.line([(M + cx - w / 2, cy), (M + cx + w / 2, cy)], fill=RED, width=5)
    d.text((M + cx, cy + 6), str(den), font=f, fill=RED, anchor='mt')
    return int(n)


def score_box(d, cx, cy, lines, s=34):
    """(Older style; this teacher now wants grade_frac.) Per-question percentages
    inside the 'ציון' box, one per line."""
    n = len(lines)
    for i, t in enumerate(lines):
        d.text((M + cx, cy + (i - (n - 1) / 2) * (s + 14)), iso(t),
               font=F(s, True), fill=RED, direction='rtl', anchor='mm')


# ---------------------------------------------------------------- summary page
def fmt(v):
    return ('%g' % round(v, 2)).replace('-', '−')


def build_summary(title, subtitle, qsets, tips, out,
                  points_label='ציון סופי'):
    """Build the A4 feedback page (Hebrew, RTL table) and save it as an image.

    qsets: list of (question_name, question_points, items)
        items: list of (label, full_percent, got_percent, comment)
               full/got are PERCENT OF THE QUESTION (rubric weights), not points.
               A pure deduction row (e.g. integral notation): full_percent = 0,
               got_percent = -5, shown as '−5%'.
    tips: list of strings. The first one is the heading 'נקודות לחיזוק:'.
          Every other tip starts with '• שאלה N, סעיף X: ...' or '• כללי: ...'

    Returns the list of saved page images (one or two: tips that do not fit go on
    '<out>_2.png'). Pass that list to save_pdf so nothing is cut off.

    IMPORTANT: save to a NEW filename (e.g. summary.png). Never reuse the name of
    an annotated page image, or that page will be overwritten.
    """
    W, H = 2480, 3508
    im = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(im)
    R = W - 130

    def rt(x, y, t, f, c=INK, dr='rtl'):
        d.text((x, y), iso(t) if dr == 'rtl' else t, font=f, fill=c, direction=dr, anchor='ra')

    def wr(t, f, w):
        return wrap(d, t, f, w)

    rt(R, 150, title, F(70, True))
    yy = 255
    for ln in wr(subtitle, F(42), R - 200):
        rt(R, yy, ln, F(42))
        yy += 58
    cols = [('סעיף', 440), ('מלא (נק׳)', 190), ('התקבל (נק׳)', 220),
            ('אחוזים: התקבל מתוך מלא', 360), ('הערה', 1010)]
    TW = sum(w for _, w in cols)
    y = [yy + 90]

    def row(cells, bold=False, fill=None, ltrcol=3):
        f = F(42, True) if bold else F(40)
        lines = [wr(c, f, w - 40) if (c and (i != ltrcol or fill)) else [c]
                 for i, (c, (_, w)) in enumerate(zip(cells, cols))]
        hh = max(len(l) for l in lines) * (f.size + 14) + 36
        if fill:
            d.rectangle([R - TW, y[0], R, y[0] + hh], fill=fill)
        x = R
        for i, ((_, w), ls) in enumerate(zip(cols, lines)):
            d.rectangle([x - w, y[0], x, y[0] + hh], outline=(160, 160, 160), width=2)
            for j, l in enumerate(ls):
                rt(x - 20, y[0] + 18 + j * (f.size + 14), l, f, INK,
                   'ltr' if (i == ltrcol and fill is None) else 'rtl')
            x -= w
        y[0] += hh

    row([c for c, _ in cols], True, GREY)
    totals = []
    for qname, qpts, items in qsets:
        d.rectangle([R - TW, y[0], R, y[0] + 80], fill=(250, 232, 232),
                    outline=(160, 160, 160), width=2)
        rt(R - 20, y[0] + 16, '%s (%s נקודות)' % (qname, fmt(qpts)), F(46, True), RED)
        y[0] += 80
        gp = 0
        for lab, fp, got, com in items:
            row([lab,
                 fmt(fp * qpts / 100) if fp else '',
                 fmt(got * qpts / 100),
                 ('%s%% / %s%%' % (fmt(got), fmt(fp))) if fp else ('%s%%' % fmt(got)),
                 com])
            gp += got
        row(['סה״כ ' + qname, fmt(qpts), fmt(gp * qpts / 100),
             '%s%% / 100%%' % fmt(gp), ''], True)
        totals.append((qname, gp, gp * qpts / 100, qpts))
    y0 = y[0] + 60
    line = '   |   '.join('%s: %s%%' % (q, fmt(p)) for q, p, _, _ in totals)
    fs = 60
    while fs > 34 and d.textlength(iso(line), font=F(fs, True), direction='rtl') > R - 150:
        fs -= 2                              # shrink the per-question line to fit the page
    rt(R, y0, line, F(fs, True), RED)
    y0 += 100
    tp = round(sum(t[2] for t in totals), 6)
    tq = round(sum(t[3] for t in totals), 6)
    rnd = '' if tp == int(tp) else ' (מעוגל: %d)' % math.ceil(tp)
    rt(R, y0, '%s: %s מתוך %s%s' % (points_label, fmt(tp), fmt(tq), rnd), F(46, True), INK)
    y0 += 110
    # tips: continue on a second A4 page when they do not fit (never cut off)
    blocks = [(t, F(44, t.endswith(':'))) for t in tips]
    need = sum(len(wr(t, f, R - 200)) * 62 + 10 for t, f in blocks)
    pages = [im]
    if y0 + need > H - 120:
        im2 = Image.new('RGB', (W, H), 'white')
        d = ImageDraw.Draw(im2)
        rt(R, 150, title + ' (המשך)', F(60, True))
        y0 = 300
        pages.append(im2)
    for t, f in blocks:
        for k, ln in enumerate(wr(t, f, R - 200)):
            rt(R if k == 0 else R - 40, y0, ln, f, INK)
            y0 += 62
        y0 += 10
    outs = [out]
    im.save(out)
    if len(pages) > 1:
        o2 = out.rsplit('.', 1)[0] + '_2.png'
        pages[1].save(o2)
        outs.append(o2)
    return outs


def save_pdf(image_paths, out_pdf):
    """Assemble annotated page images (+ summary pages) into one PDF."""
    ims = [Image.open(p).convert('RGB') for p in image_paths]
    ims[0].save(out_pdf, save_all=True, append_images=ims[1:], resolution=300, quality=85)


def preview(src, out, factor=3):
    """Small preview image to look at with the view tool."""
    im = Image.open(src)
    im.resize((im.width // factor, im.height // factor)).save(out)


ORANGE = (230, 120, 0)    # unreadable handwriting: the teacher must check it herself


def unclear(d, box, x, y, reading, anchor='lm'):
    """Mark handwriting you could not read with certainty (rule R12): an orange ellipse
    around it and, at (x, y), the orange label '? כתב לא ברור. פוענח כ: <reading>'.
    Use it for every doubtful reading that affects the grade, and list the same spot in
    the chat report (page, question, part, your reading, score under the other reading)."""
    _ring(d, box, ORANGE, 6)
    label(d, (M + x, y), '? כתב לא ברור. פוענח כ: ' + reading, 26, ORANGE, anchor, True)
```

## D2. grid.py

```python
"""
grid.py - gridded previews / crops of a scanned page, so you can read exact pixel
coordinates before placing annotations.

Usage:
  python grid.py PAGE.png OUT.png                        # whole page, scale 3, lines every 100 px
  python grid.py PAGE.png OUT.png --box x0 y0 x1 y1      # crop (original coords), scale 2
  python grid.py PAGE.png OUT.png --box ... --step 50 --scale 1

Grid labels are ORIGINAL page coordinates, the same coordinates annotate_lib expects.
Bold lines every 500 px. The image you look at may be rescaled again by the viewer,
so always read the numbers printed on the grid lines; never estimate coordinates
from the picture size.
"""
import argparse
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('out')
ap.add_argument('--box', nargs=4, type=int)
ap.add_argument('--step', type=int, default=100)
ap.add_argument('--scale', type=int)
a = ap.parse_args()

im = Image.open(a.src).convert('RGB')
x0, y0 = 0, 0
if a.box:
    x0, y0, x1, y1 = a.box
    im = im.crop((x0, y0, x1, y1))
scale = a.scale or (2 if a.box else 3)
d = ImageDraw.Draw(im)
for y in range(0, im.height, a.step):
    Y = y0 + y
    bold = (Y % 500 == 0)
    d.line([(0, y), (im.width, y)], fill=(255, 0, 0) if (bold or a.box) else (255, 170, 170),
           width=3 if bold else 2)
    d.text((4, y + 2), str(Y), fill=(255, 0, 0))
for x in range(0, im.width, a.step):
    X = x0 + x
    bold = (X % 500 == 0)
    d.line([(x, 0), (x, im.height)], fill=(0, 160, 0) if (bold or a.box) else (150, 220, 150),
           width=3 if bold else 2)
    d.text((x + 4, 4), str(X), fill=(0, 130, 0))
im.resize((im.width // scale, im.height // scale)).save(a.out)
print('saved', a.out, im.width // scale, 'x', im.height // scale)
```

## D3. grid_pages.py

```python
"""
grid_pages.py - one composite image with a coordinate grid on several pages side by side
(scale 1/4, labels every 200 px, bold lines every 500 px). Use it to read rough coordinates
for a whole paper in one view; then zoom with grid.py --box for small marks.

Usage: python grid_pages.py OUT.png page1.png page2.png [page3.png ...]
"""
import sys
from PIL import Image, ImageDraw, ImageFont
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',40)
def g(src):
    im=Image.open(src).convert('RGB'); d=ImageDraw.Draw(im)
    for y in range(0,im.height,100):
        d.line([(0,y),(im.width,y)],fill=(255,0,0) if y%500==0 else (255,160,160),width=4 if y%500==0 else 2)
        if y%200==0: d.text((5,y+2),str(y),fill=(255,0,0),font=F)
    for x in range(0,im.width,100):
        d.line([(x,0),(x,im.height)],fill=(0,160,0) if x%500==0 else (150,220,150),width=4 if x%500==0 else 2)
        if x%200==0: d.text((x+3,5),str(x),fill=(0,130,0),font=F)
    return im.resize((im.width//4,im.height//4))
ims=[g(s) for s in sys.argv[2:]]
o=Image.new('RGB',(sum(i.width for i in ims)+10*len(ims),max(i.height for i in ims)),'white'); x=0
for i in ims: o.paste(i,(x,0)); x+=i.width+10
o.save(sys.argv[1])
```

## D4. example_grade_student.py (template: a 10th grade paper, anonymized)

```python
"""
example_grade_student.py - a complete grading script kept as a template (student P in
Part B2). Copy it per student, then change: page files, coordinates, comments, scores,
summary rows, tips, output name. All x / y values are ORIGINAL page pixel coordinates
read from grid images.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotate_lib import *

OUT_PDF = '/mnt/user-data/outputs/STUDENT_NAME_CLASS_26-10-26_בדוק.pdf'

# ======================= page 1 : question 1 =======================
p, d = page('raw-000.png')
grade_frac(d, 337, 737, 95.5)                      # final grade only, rounded up -> 96/100
note(d, 600, 'ציון: 96 מתוך 100', ['שאלה 1: 100%. שאלה 2: 95%. שאלה 3: 92.5%.'])
note(d, 850, 'שאלה 1: 100%', hs=56)
ok(d, 2030, 1200, '30%')
note(d, 960, 'סעיף א: 30% מתוך 30%', ['שלוש נקודות הקיצון נכונות, עם הסוג שלהן.'])
ok(d, 1105, 1465, '20%')
y = note(d, 1230, 'סעיף ב, טענה i: 20% מתוך 20%',
         ['נכון ומנומק: בסקיצה של h רואים שלא כל הגרף מתחת לציר x, למשל הנקודה (−2, 4¼).'])
ok(d, 1110, 1700, '20%')
y = note(d, max(y + 20, 1650), 'סעיף ב, טענה ii: 20% מתוך 20%')
ok(d, 2030, 2065, '30%')
note(d, max(y + 20, 1920), 'סעיף ג: 30% מתוך 30%')
total(d, 500, 2250, '100%')
p.save('a1.png')

# ======================= page 2 : question 2 =======================
p, d = page('raw-001.png')
note(d, 860, 'שאלה 2: 95%', hs=56)
# missing tangency point in f(x) <= 0 -> half of the part
bad(d, (1915, 1960, 2120, 2060), 700, 2010, '−5%')
fix(d, 1400, 2010, 'התשובה: x = −2 או x ≥ 4', 36, 'rm', True)
note(d, 1900, 'סעיף ו: 5% מתוך 10%',
     ['התחום x≥4 נכון. חסרה הנקודה x=−2: בה f(−2)=0, ולכן גם היא מקיימת את אי־השוויון.',
      '$x = −2  ,  x ≥ 4'])
# obvious slip: no deduction
ring(d, (805, 2232, 940, 2310))
fix(d, 450, 2368, 'x = −4', 34)
fix(d, 1240, 2368, 'שכחת את המינוס, הפעם לא יורד ניקוד', 30, 'rm', True)
total(d, 1400, 2860, '95%')
p.save('a2.png')

# ======================= page 3 : question 3 (two-column proof) =======================
p, d = page('raw-002.png')
note(d, 200, 'שאלה 3: 92.5%', hs=56)
# missing key word 'במשולש' in a triangle theorem -> −2.5% (P2), written in the reason column
ok(d, 1900, 1810, '7.5%')
fix(d, 530, 1872, 'חסר: במשולש (MAK)', 28, 'mm', True)
fix(d, 150, 1950, '−2.5%', 46)
note(d, 1700, 'סעיף ב: 7.5% מתוך 10%',
     ['בנימוק "מול זוויות שוות מונחות צלעות שוות" חסרה המילה "במשולש", ועל כך יורדים 2.5%.'], bs=36)
# a doubtful reading would be marked like this (orange) and listed in the chat report (R12):
# unclear(d, (1400, 3370, 1690, 3450), 1720, 3500, 'ME = MK')
# midsegment reason without the triangle (named elsewhere in the proof): note only
tri(d, 890, 610, '△RAK')
# parallelogram by a theorem whose condition was not proved -> −5%
bad(d, (370, 2655, 1365, 2795), 175, 2820, '−5%')
fix(d, 2100, 2790, 'נימוק: 2 זוגות צלעות נגדיות מקבילות (1, 26)', 28, 'rm', True)
# missing exact conclusion (P8): conclusion in red + note right below it
fix(d, 1370, 3060, '⇒ AR = 2·MK', 32)
fix(d, 1420, 3130, '−5%', 46)
fix(d, 1690, 3200, 'חובה להגיע בדיוק', 26, 'rm', True)
fix(d, 1690, 3240, 'לביטוי שביקשו להוכיח', 26, 'rm', True)
total(d, 900, 3320, '92.5%')
p.save('a3.png')

# ======================= summary =======================
SUM = build_summary(
    'משוב: STUDENT NAME, י׳8, מבחן 26.10.26',
    'מבחן שכבתי י׳ 5 יח״ל. אחוזים מתוך 100% לכל שאלה.',
    [('שאלה 1', 30, [
        ('א. נקודות הקיצון של g', 30, 30, 'נכון'),
        ('ב. טענה i', 20, 20, 'נכון, לפי הסקיצה של h'),
        ('ב. טענה ii', 20, 20, 'נכון ומנומק'),
        ('ג. ערכי c', 30, 30, 'נכון')]),
     ('שאלה 2', 30, [
        ('א–ה', 70, 70, 'נכון'),
        ('ו. אי־שוויון', 10, 5, 'חסרה הנקודה x=−2'),
        ('ז. שתי טענות', 20, 20, 'נכון. נכתב x=4 במקום x=−4, ללא הורדה')]),
     ('שאלה 3', 40, [
        ('א. טרפז שווה שוקיים', 30, 30, 'נכון'),
        ('ב. MK=MA', 10, 7.5, 'בנימוק חסרה המילה "במשולש"'),
        ('ג–ד', 30, 25, 'המסקנה AR=2·MK לא נכתבה'),
        ('ה. MAGK מעוין', 15, 15, 'נכון'),
        ('ו. צלעות הטרפז', 15, 15, 'נכון')])],
    ['נקודות לחיזוק:',
     '• שאלה 2, סעיף ו: באי־שוויון עם "או שווה" לבדוק גם את נקודות ההשקה. אצלך חסרה x=−2.',
     '• שאלה 3, סעיף ב: בנימוק "מול זוויות שוות מונחות צלעות שוות" לכתוב "במשולש".',
     '• שאלה 3, סעיף ד: חובה להגיע בדיוק לביטוי שביקשו להוכיח.',
     '• כללי: ההוכחות כתובות עם נימוק והפניה לטענות בכל שורה. כך צריך להמשיך.'],
    'summary.png')   # NEW name: never overwrite an annotated page image

save_pdf(['a1.png', 'a2.png', 'a3.png'] + SUM, OUT_PDF)
for f in ['a1', 'a2', 'a3', 'summary']:
    preview(f + '.png', 'v_' + f + '.png')
print('done:', OUT_PDF)
```