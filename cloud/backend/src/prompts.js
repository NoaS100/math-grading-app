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
