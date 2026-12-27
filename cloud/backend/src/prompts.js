// Prompts that exist only in the cloud version (the artifact's prompts are in the shared module, copied from engine.js).
// Rolling her rubric corrections forward: a cheap text-only filter, then a check with the pages for what it lets through.
//
// Every prompt here is { fixed, rest }: `fixed` is the same for every paper of the exam that gets this question and these
// corrections (her rules, the exam's decisions, the rubric, the corrections), and comes FIRST, so the API can serve it from
// the prompt cache; `rest` is this paper's own part (its graded result, its images). The fake Claude joins the two.
const decisions = examNotes => examNotes?.length ? `\nTHE TEACHER'S DECISIONS FOR THIS EXAM:\n${examNotes.map(r => `- ${r}`).join('\n')}\n` : '';
const yourRules = rules => rules?.length ? `\nTHE TEACHER'S NEWEST RULES (they win when they conflict):\n${rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n` : '';
const corrList = cs => cs.map((c, i) => `${i + 1}. ${c}`).join('\n');

/** Stage 2: does this correction concern this graded question? Text only, the everyday model. */
export function filterPrompt({ q, rubric, statement, corrections, previous }) {
  const fixed = `You help a math teacher in Israel. She corrected the rubric (מחוון) of an exam after some papers were
already graded. For one graded question of one paper, decide whether her correction COULD change its grade or its
texts. You do not change anything; another step does that, looking at the paper itself.

THE RUBRIC FOR QUESTION ${q}:
<rubric>
${rubric.head}

${rubric.section}
</rubric>
${statement ? `\nQUESTION ${q} AS GIVEN IN THE EXAM:\n${statement}\n` : ''}
HER CORRECTIONS (newest last; they win over the rubric):
<corrections>
${corrList(corrections)}
</corrections>

ANSWER "touches":
- "no" ONLY when you are sure: the correction is about another question or another part, or about a case that this
  paper clearly does not have according to the result below (for example, it accepts another final answer and the
  student's final answer, as read, is a third one).
- "yes" when it clearly changes this paper.
- "maybe" in every other case: when you are not sure, when what the student wrote is not in the result, when a step
  was read as unclear. When in doubt, the answer is "maybe", never "no".
REPLY WITH ONLY ONE JSON OBJECT: {"touches":"no|yes|maybe","why":"short English reason"}`;
  const rest = `
HOW QUESTION ${q} OF THIS PAPER WAS GRADED (no images; "read" is what the student wrote, as read):
<result>
${JSON.stringify(previous)}
</result>`;
  return { fixed, rest };
}

/** Stage 3: apply the corrections to one question, looking at its pages. The strong model. */
export function refixPrompt({ q, rules, sessionRules, examNotes, rubric, statement, corrections, views, previous, points }) {
  const fixed = `You help a math teacher in Israel. Question ${q} of this student's paper was already graded. She has since
corrected the rubric (מחוון) of this exam. Apply her corrections to this paper, looking at the student's work.
Never write the student's name.

THE TEACHER'S RULES (general, from her grading skill):
<rules>
${rules}
</rules>
${yourRules(sessionRules)}${decisions(examNotes)}
THE RUBRIC FOR QUESTION ${q}:
<rubric>
${rubric.head}

${rubric.section}
</rubric>
${statement ? `\nQUESTION ${q} AS GIVEN IN THE EXAM:\n${statement}\n` : ''}
HER CORRECTIONS TO THE RUBRIC (newest last; she is the authority; they win over the rubric above):
<corrections>
${corrList(corrections)}
</corrections>

TASK:
- If the corrections do not change this paper, return the result unchanged and "changed": false.
- Otherwise change only what they require: step weights, step scores, deduction amounts, and the texts for the
  student that go with them. Everything else stays as it is. A deduction that no longer applies: remove its mark.
  A new deduction: a "deduct" mark on the line it is about, with a short "why".
- A step's score and its marks must agree: weight − score = the sum of its deductions.
- Positions: "img" + pixel "box" in the images listed below, as in the result you are given.
REPLY WITH ONLY ONE JSON OBJECT:
{"result": { …the full result, same shape… }, "changed": true,
 "answer": "Hebrew, one short sentence: what changed on this paper (before → after), or why nothing changed"}`;
  const imgs = views.map((v, i) => `image ${i + 1}: ${v.w}×${v.h} px, page ${v.page}, ${v.y0 < 1 ? 'top' : 'bottom'} part of the page`).join('\n');
  const rest = `
REFRESH WITH THE PAGES. The question is worth ${points} points of the exam; scores are percent of the question.
THE IMAGES (parts of the student's pages, in order):
${imgs}
HOW QUESTION ${q} WAS GRADED BEFORE (positions in the same img + pixel form):
<result>
${JSON.stringify(previous)}
</result>`;
  return { fixed, rest };
}

/* ------------------------------------------------------------ the class survey (PLAN.md §10) */
/** The map call (which question is on which page) already sees every page of the paper. The same call also returns a
 * fingerprint of every part: the final answer as read, how sure, the way in a word or two, and flags. The pages are
 * downsized here, so this is for the survey only, never for a grade. Not cacheable: the images come first in the call. */
export function surveyMapPrompt(base, { questions }) {
  const parts = questions.map(q => `${q.q}: ${(q.parts || []).map(p => p.part).join(', ')}`).join('; ');
  return `${base}

CLASS SURVEY FINGERPRINT (in the same reply). For every part of every question this student answered, add one entry
to "prints". The parts of each question: ${parts}.
- "answer": the final answer of the part as written, short (math in plain text), or "" if there is none;
- "sure": "high" only if you can read it clearly at this size, else "medium" or "low";
- "method": the way the student went, in 1-3 words (e.g. "נוסחת השורשים", "השלמה לריבוע", "ניסוי וטעייה");
- "flags": any of "empty", "crossed", "draft", "two_answers" (two different final answers, none crossed out), "unclear";
- "img" and "box": where the final answer is, in pixels of that image, [x1,y1,x2,y2].
Never write the student's name. This is a quick look for the teacher's class survey, not grading.
Add to the JSON object: "prints":[{"q":2,"part":"א","answer":"x = 3","sure":"high","method":"פירוק לגורמים","flags":[],"img":1,"box":[x1,y1,x2,y2]}]`;
}

/** One question, the whole class, text only, the strong model. Students are labels (S1, S2, …): no names, no images.
 * fixed: the rubric, the question and her decisions so far; rest: the class's fingerprints. */
export function analysisPrompt({ q, rubric, statement, examNotes, students, points }) {
  const fixed = `You help a math teacher in Israel BEFORE she grades question ${q} of an exam. You see, for every student
of the class, a fingerprint of their answer to each part (read from small scans: answers may be misread; "sure" says how
well). Compare the class with the rubric and find what she should decide now, so the rubric is right before any paper is
graded. The question is worth ${points} points of the exam.

THE RUBRIC FOR QUESTION ${q}:
<rubric>
${rubric.head}

${rubric.section}
</rubric>
${statement ? `\nQUESTION ${q} AS GIVEN IN THE EXAM:\n${statement}\n` : ''}${decisions(examNotes)}
LOOK FOR (each finding has one "kind"):
- "value": a final value that comes back on several papers and differs from the rubric's;
- "rubric_wrong": the rubric itself is probably wrong. Solve the part yourself, fully, and say what you got. Never decide this by
  counting students: a majority with the same answer is a reason to recompute, not evidence;
- "method": a way of solving that several students used and the rubric does not cover;
- "common_error": the same error on several papers (what it is, and what the rubric says it costs, if it says);
- "carried": an error in an early part that carries into later ones (טעות נגררת): how should the later parts be graded?
- "ambiguous": wording in the rubric that two graders could read in two ways, with the cases in this class it decides.
Leave out what the rubric already decides clearly. Low-"sure" readings count only as a hint.

For each finding give 2-3 options she can choose, the one you recommend FIRST, each with the change to the rubric as one
structured decision, or null for "keep the rubric as it is":
 {"kind":"answer","part":"ב","answer":"x = 2","replaces":false}      another final answer is right (replaces: instead of the rubric's)
 {"kind":"weights","changes":[{"part":"א","weight":30},{"part":"ב","weight":70}]}   the parts' weights (they add up to 100)
 {"kind":"method","part":"ב","method":"short Hebrew description","credit":100}       a way of solving and the percent of the part it earns
 {"kind":"deduction","part":"ב","error":"short Hebrew description","amount":5}      an error and the percent of the question it costs
 {"kind":"text","text":"Hebrew, one line"}                                          anything else
"pct": the percent of the question at stake for each student it concerns. "students": the labels it concerns.
"general": true if this looks like a rule for all her exams, not only this one.
REPLY WITH ONLY ONE JSON OBJECT:
{"findings":[{"kind":"value","parts":["ב"],"text":"Hebrew: what you found, short","question":"Hebrew: the question for the teacher",
  "students":["S3","S7"],"pct":10,"general":false,
  "options":[{"label":"Hebrew","decision":{…}},{"label":"Hebrew","decision":null}],
  "check":"for rubric_wrong: your own solution, short"}]}`;
  const rest = `
THE CLASS (one line per student; label: fingerprints of question ${q}):
<class>
${students.map(s => `${s.label}: ${JSON.stringify(s.prints)}`).join('\n')}
</class>`;
  return { fixed, rest };
}

/** Where each question is on the printed questionnaire, once per exam, so her screens can show "השאלה המקורית". The everyday
 * model with the questionnaire's pages (the exam itself, not a student's paper: no student data). */
export function locatePrompt({ questions, views }) {
  return { fixed: `TASK: find each question in the printed exam paper (the questionnaire the students got).
The images are the pages of the questionnaire, ${views.map((v, i) => `image ${i + 1} = page ${v.page}, ${v.w}×${v.h} px`).join('; ')}.
The questions of this exam: ${questions.map(q => `${q.q}${q.topic ? ' (' + q.topic + ')' : ''}`).join(', ')}.
For each question give the page it starts on and one box around the whole question as printed (its number, the text, its
parts and any drawing), in the pixels of that image. A question that goes on to the next page: the box on its first page,
down to the bottom. A question you cannot find: leave it out.
Answer with JSON only: {"questions":[{"q":2,"img":1,"box":[x0,y0,x1,y1]}]}`, rest: '' };
}

/** "איך אני בודקת": her rule in her words → one clear rule, its topic, and at most one question to her. Text only. */
export function rulePhrasePrompt({ text, topics }) {
  return { fixed: `TASK: phrase the teacher's grading rule.
A high-school math teacher in Israel wrote a grading rule in her own words. Write it as ONE clear rule in Hebrew, short, in the
form "<when>: <what to do>" (for a deduction, the percent of the question, as she said it; never a number she did not give).
Keep her meaning exactly: do not add cases, do not make it stricter or softer.
Topics of her exams: ${topics.join(', ') || 'none yet'}. Choose the one the rule is about, or "בכל השאלות" for every question,
or "ההערות לתלמיד" for how the notes to the student are written.
If one thing is truly unclear (for example: once per part, or for every step), ask ONE short question with two or three answers;
else question is "".
Answer with JSON only: {"text":"…","topic":"…","question":"…","options":["…","…"]}`, rest: `
<her_words>
${text}
</her_words>` };
}

/** a PDF rubric, as page images: copied into plain text before Claude reads it (the same words as the app's, app/screens-exam.js) */
export function transcribePrompt(n) {
  return `These ${n} images are the pages, in order, of a teacher's rubric (מחוון) for a Hebrew high school math
exam: the questions, the model solution, how points are split between parts and steps, and the deductions.
Copy ALL of it into plain text, exactly, in reading order: every question number, part letter, step, weight and percentage,
every deduction line, and the solution. Hebrew stays Hebrew. Write formulas in a plain linear form (x^2, (x+1)/(x−1), √x,
∫_(0)^(2) f(x)dx). Tables: one row per line, cells separated by " | ". Leave out nothing and add nothing of your own.
Reply with only JSON: {"text": "<the whole rubric>"}`;
}

/** "בכתב ברור" (C10): one scanned page of a student's paper → every handwritten line as typed text, with where it is.
 * A reading for the teacher, not a grade: nothing is judged. The student's name is never written. */
export function readPrompt(views) {
  const imgs = views.map((v, i) => `image ${i + 1}: ${v.w}×${v.h} px, the ${views.length > 1 ? (i ? 'bottom' : 'top') + ' part' : 'whole'} of the page`).join('\n');
  return `These images are one scanned page of a Hebrew high school math exam, written by hand by a student.
${views.length > 1 ? 'The parts overlap a little, so a line may appear in two images: give it once, from the image where it is whole.\n' : ''}${imgs}
TASK: copy every handwritten line on the page as clear typed text, in reading order (top to bottom), so the teacher can
read handwriting that is hard to read. Do not grade, correct or complete anything: copy what is written, mistakes included.
Never write the student's name, even if it is on the page: for a line that is only the name, give "text": "".
Each line: "img" (the image number), "box" [x1, y1, x2, y2] in pixels of that image, tight around the line,
"text" the line, "dir" "rtl" for a Hebrew line and "ltr" for a line of math, and "unsure": the words or numbers of the line
you cannot read with certainty, each with "text" (exactly as it appears in "text") and "alt" (one or two other readings).
Math in plain typed form: x², x⁴/4, √x, ∫₀¹, ≤, ≠, →. Crossed-out writing: give it, and add "crossed": true.
Reply with only JSON: {"lines": [{"img": 1, "box": [0, 0, 0, 0], "text": "", "dir": "ltr", "unsure": [{"text": "", "alt": [""]}]}]}`;
}

/** cloud only: each question to the teacher about the rubric (G.understandPrompt's "asks") comes with what it is about, what is
 * unclear, and a case where the options differ, so the screen can show the question in full beside it (the owner, 28.12) */
export function withAskDetail(base) {
  return base + `

FOR EACH ITEM IN "asks", ALSO GIVE:
 "q": the number of the question it is about (null when it is about the whole exam),
 "part": the part, as the rubric writes it (e.g. "ב(2)"), or "",
 "why": one short Hebrew sentence: what exactly the rubric does not decide,
 "example": one short Hebrew example of a student's answer on which the options give different points, with numbers
 (say "תלמיד/ה", never a name).`;
}
