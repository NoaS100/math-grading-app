/* made by eval/build_page.js from git: the page-sorting prompt of each version. Do not edit. */
window.PROMPTS = [
  { id: "d0bc027", label: "ישנה: המקורית (עד 21.12)", ctx: false, fn: (function () { const G = {};
G.mapPrompt = function ({ pages, questions }) {
  return `These are ${pages.length} scanned pages of ONE student's handwritten math exam (Hebrew), image i = page ${pages[0]}+i−1:
${pages.map((p, i) => `image ${i + 1} = page ${p}`).join(', ')}.
The exam's questions: ${questions.map(q => `${q.q} (${q.topic})`).join(', ')}.
Students write the question number at the top ("2. סדרות", "שאלה 4"); a page may hold two questions in
columns; a question may continue on another page (an arrow or "המשך"); pages may be scanned out of order.
A page marked "לא להגשה" or crossed out as a whole is a draft.

REPLY WITH ONLY ONE JSON OBJECT:
{"pages":[{"page":1,"questions":[2],"draft":false,"rotate":0,"note":""}],
 "questions":[{"q":2,"pages":[1,2]}],
 "notes":"Hebrew, one line: anything the teacher should know (pages out of order, a missing question, two students in one file)"}
"rotate" = degrees clockwise needed to make the page upright (0, 90, 180, 270).
In "questions", list each answered question's pages in READING order (follow "המשך" arrows). Drafts are not listed there.`;
};
return G.mapPrompt; })() },
  { id: "3c4d4aa", label: "ישנה: עם תיבת הציון (21.12 עד 23.12)", ctx: false, fn: (function () { const G = {};
G.mapPrompt = function ({ pages, questions, sizes }) {
  return `These are ${pages.length} scanned pages of ONE student's handwritten math exam (Hebrew), image i = page ${pages[0]}+i−1:
${pages.map((p, i) => `image ${i + 1} = page ${p}${sizes?.[i] ? ` (${sizes[i][0]}×${sizes[i][1]} px)` : ''}`).join(', ')}.
The exam's questions: ${questions.map(q => `${q.q} (${q.topic})`).join(', ')}.
Students write the question number at the top ("2. סדרות", "שאלה 4"); a page may hold two questions in
columns; a question may continue on another page (an arrow or "המשך"); pages may be scanned out of order.
A page marked "לא להגשה", a page headed "טיוטה", or a page crossed out as a whole is a draft.

REPLY WITH ONLY ONE JSON OBJECT:
{"pages":[{"page":1,"questions":[2],"draft":false,"rotate":0,"note":""}],
 "questions":[{"q":2,"pages":[1,2]}],
 "notes":"Hebrew, one line: anything the teacher should know (pages out of order, a missing question, two students in one file)",
 "scorebox":{"img":1,"box":[x1,y1,x2,y2]}}
"scorebox" = on page 1 only: the printed empty frame where the teacher writes the grade, labeled "ציון" (often at the
top). Pixel coordinates in that image, tight around the frame itself, not its label. null if page 1 has none or you do
not see page 1.
"rotate" = degrees clockwise needed to make the page upright (0, 90, 180, 270).
In "questions", list each answered question's pages in READING order (follow "המשך" arrows). Drafts are not listed there.`;
};
return G.mapPrompt; })() },
  { id: "337500a", label: "בודקת היום (מ־23.12)", ctx: false, fn: (function () { const G = {};
G.mapPrompt = function ({ pages, questions, sizes, notDraft }) {
  return `These are ${pages.length} scanned pages of ONE student's handwritten math exam (Hebrew), image i = page ${pages[0]}+i−1:
${pages.map((p, i) => `image ${i + 1} = page ${p}${sizes?.[i] ? ` (${sizes[i][0]}×${sizes[i][1]} px)` : ''}`).join(', ')}.
The exam's questions: ${questions.map(q => `${q.q} (${q.topic})`).join(', ')}.
Students write the question number at the top ("2. סדרות", "שאלה 4"); a page may hold two questions in
columns; a question may continue on another page (an arrow or "המשך"); pages may be scanned out of order.
A page marked "לא להגשה", a page headed "טיוטה", or a page crossed out as a whole is a draft.
WHAT COUNTS AS CROSSED OUT (her rule, 23.12): only work that is clearly struck out: scribbled over, an X across it,
lines drawn through the writing itself, or a note on it such as "לא לבדיקה", "טיוטה", "לא להגשה". A single line or
curve between two columns, or beside the writing, that does not run through the text only separates parts of the
page: that work IS graded. When in doubt, grade it.${notDraft?.length ? `
THE TEACHER LOOKED AT PAGE${notDraft.length > 1 ? 'S' : ''} ${notDraft.join(', ')} HERSELF: ${notDraft.length > 1 ? 'they are' : 'it is'} NOT a draft. Say which questions are on ${notDraft.length > 1 ? 'them' : 'it'}.` : ''}

REPLY WITH ONLY ONE JSON OBJECT:
{"pages":[{"page":1,"questions":[2],"draft":false,"rotate":0,"note":""}],
 "questions":[{"q":2,"pages":[1,2]}],
 "notes":"Hebrew, one line: anything the teacher should know (pages out of order, a missing question, two students in one file)",
 "scorebox":{"img":1,"box":[x1,y1,x2,y2]}}
"scorebox" = on page 1 only: the printed empty frame where the teacher writes the grade, labeled "ציון" (often at the
top). Pixel coordinates in that image, tight around the frame itself, not its label. null if page 1 has none or you do
not see page 1.
"rotate" = degrees clockwise needed to make the page upright (0, 90, 180, 270).
In "questions", list each answered question's pages in READING order (follow "המשך" arrows). Drafts are not listed there.`;
};
return G.mapPrompt; })() },
  { id: "WORK", label: "חדשה: עם הקשר בין החלקים (עוד לא בבודקת)", ctx: true, fn: (function () { const G = {};
G.mapPrompt = function ({ pages, questions, sizes, notDraft }) {
  return `These are ${pages.length} scanned pages of ONE student's handwritten math exam (Hebrew), image i = page ${pages[0]}+i−1:
${pages.map((p, i) => `image ${i + 1} = page ${p}${sizes?.[i] ? ` (${sizes[i][0]}×${sizes[i][1]} px)` : ''}`).join(', ')}.
The exam's questions: ${questions.map(q => `${q.q} (${q.topic})`).join(', ')}.
Students write the question number at the top ("2. סדרות", "שאלה 4"); a page may hold two questions in
columns; a question may continue on another page (an arrow or "המשך"); pages may be scanned out of order.
THE QUESTION NUMBER is the heading that opens an answer ("שאלה 6", "6.", "פרק 4 שאלה 6"). Small numbers in a circle
or a corner, or beside lines, are usually section or item numbers (סעיף 1, 2), not question numbers. A page with no
question heading that goes on with the previous page's work (the same function, figure or letters of sections)
belongs to the previous page's question. Match the work to the topic of the question when the number is unclear.
A page marked "לא להגשה", a page headed "טיוטה", or a page crossed out as a whole is a draft.
WHAT COUNTS AS CROSSED OUT (her rule, 23.12): only work that is clearly struck out: scribbled over, an X across it,
lines drawn through the writing itself, or a note on it such as "לא לבדיקה", "טיוטה", "לא להגשה". A single line or
curve between two columns, or beside the writing, that does not run through the text only separates parts of the
page: that work IS graded. When in doubt, grade it.${notDraft?.length ? `
THE TEACHER LOOKED AT PAGE${notDraft.length > 1 ? 'S' : ''} ${notDraft.join(', ')} HERSELF: ${notDraft.length > 1 ? 'they are' : 'it is'} NOT a draft. Say which questions are on ${notDraft.length > 1 ? 'them' : 'it'}.` : ''}

REPLY WITH ONLY ONE JSON OBJECT:
{"pages":[{"page":1,"questions":[2],"draft":false,"rotate":0,"note":""}],
 "questions":[{"q":2,"pages":[1,2]}],
 "notes":"Hebrew, one line: anything the teacher should know (pages out of order, a missing question, two students in one file)",
 "scorebox":{"img":1,"box":[x1,y1,x2,y2]}}
"scorebox" = on page 1 only: the printed empty frame where the teacher writes the grade, labeled "ציון" (often at the
top). Pixel coordinates in that image, tight around the frame itself, not its label. null if page 1 has none or you do
not see page 1.
"rotate" = degrees clockwise needed to make the page upright (0, 90, 180, 270).
In "questions", list each answered question's pages in READING order (follow "המשך" arrows). Drafts are not listed there.`;
};
return G.mapPrompt; })() }
];
