// "כך הובן המחוון" (#/e/{eid}/understood), after the exam was approved: what grading goes by, read only. Each question as
// it was understood (topic, the question, the parts and their weights, the answer in the rubric), how the grade is
// computed, what she decided while setting up the exam, and every correction to the rubric since. Changing anything
// goes through "תיקון או הבהרה במחוון" in the tools, so that what she approved changes only as a proposal.
// The data: the exam (understanding, scheme, setupNotes), …/corrections, …/rubric.
import { api } from './api.js';
import { logo } from './chrome.js';
import { h, toast, errText, count, dialog } from './dom.js';
import { topNav } from './policy.js';
import { engine } from './download.js';
import { partCards } from './rubricview.js';
import { richText } from './mathtext.js';

const enc = encodeURIComponent;
const when = t => t ? new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) : '';
const r1 = n => Math.round(n * 10) / 10;

/* how the grade is computed (G.grade, the artifact's rule): each way of counting the exam has, and her choice for the whole
 * exam: every paper by how many questions it answered, or one way for everyone. The ways she removed stay in scheme.all */
function schemePanel(ex, eid, again) {
  const sc = ex.scheme && Array.isArray(ex.scheme.tracks) && ex.scheme.tracks.length ? ex.scheme : { tracks: [{ id: 'exam', name: 'מבחן', n: 3 }, { id: 'full', name: 'מתכונת', n: 5 }], def: ex.track === 'full' ? 'full' : 'exam' };
  const all = sc.all || sc.tracks, one = sc.tracks.length === 1;
  const say = t => `${t.name ? t.name + ': ' : ''}${t.n === 1 ? 'שאלה אחת נספרת' : `${t.n} שאלות נספרות`}${t.pts ? ', ניקוד שונה לכל שאלה' : `, כל שאלה ${r1(100 / t.n)} נקודות`}`;
  const put = async scheme => { try { await api.patchExam(eid, { scheme, track: scheme.def }); toast('נשמר. הציונים מחושבים מחדש לפי זה.'); again(); } catch (e) { toast(errText(e)); } };
  const rows = all.map(t => h('div', { class: 'srow' + (one && sc.tracks[0].id === t.id ? ' on' : '') }, h('span', {}, say(t)),
    all.length > 1 ? (one && sc.tracks[0].id === t.id ? h('b', { class: 'ok' }, '✓ כך נספר לכולם')
      : h('button', { class: 'ghost keep', onclick: () => put({ tracks: [t], def: t.id, all }) }, 'לספור כך לכולם')) : null));
  return h('div', { class: 'panel uscheme' }, h('h2', {}, 'איך מחושב הציון'),
    all.length > 1 ? h('p', {}, one ? 'כל המבחנים נספרים באותה דרך, גם מי שענה/תה על פחות שאלות (שאלה שלא נענתה: 0).'
      : 'יש יותר מדרך אחת. כל מבחן נספר לפי מספר השאלות שנענו בו. כשזה לא ברור, המבחן מחכה שתבחרי, במסך הציון שלו.') : null,
    rows, one && all.length > 1 ? h('button', { class: 'linkish', onclick: () => put({ tracks: all, def: sc.def && all.some(x => x.id === sc.def) ? sc.def : all[0].id }) }, 'להחזיר: כל מבחן לפי מספר השאלות שנענו') : null,
    h('p', { class: 'sub0' }, 'יותר שאלות ממה שנספר: נספרות הראשונות שנכתבו, אלא אם תבחרי אחרת במסך הציון של המבחן.'));
}

export async function understoodPage(root, eid) {
  const [ex, cs, rub, G] = await Promise.all([api.exam(eid), api.corrections(eid).catch(() => []), api.rubric(eid).catch(() => ({})), engine().catch(() => null)]);
  const secOf = q => (G?.rubricSection ? G.rubricSection(rub?.text || '', q).section : '').split(/\n(?=שאלה \d+\s*[–-])/)[0];
  const qs = ex.understanding?.questions || [], at = `#/e/${enc(eid)}`;
  const qcard = q => h('section', { class: 'uq' },
    h('div', { class: 'uqh' }, h('b', {}, `שאלה ${q.q}`), q.topic ? h('span', { class: 'tp' }, q.topic) : null,
      h('a', { class: 'linkish', href: `${at}/q/${q.q}` }, 'לשאלה במבחנים')),
    q.statement ? h('p', { class: 'st' }, ...(G ? richText(G, q.statement) : [q.statement])) : null,
    h('div', { class: 'pcs' }, ...(G ? partCards({ G, q, sec: secOf(q.q), onFix: (part, text) => fixPart(q, part, text) }) : [])),
    q.note ? h('p', { class: 'nt' }, q.note) : null);
  // "לא נכון?" on a part: a correction to the rubric, as from the tools ("תיקון או הבהרה במחוון"): what she approved changes only as a proposal
  const fixPart = async (q, part, text) => { if (!text) return;
    try { await api.correct(eid, { kind: 'text', text: part ? `שאלה ${q.q}, סעיף ${part}: ${text}` : `שאלה ${q.q}: ${text}`, q: q.q }); toast('נשמר במחוון. מבחנים שכבר נבדקו לא נבדקים מחדש לבד: בדף המבחן, „לבדוק לפי התיקון”.'); understoodPage(root, eid); }
    catch (e) { toast(errText(e)); } };
  const notes = ex.setupNotes || [];
  const fixes = cs.filter(c => c.kind !== 'weights' || c.changes?.length);
  const main = h('main', {},
    h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: at }, '✓ המבחן'), h('span', { class: 'on' }, 'כך הובן המחוון'))),
    h('div', { class: 'what' }, h('h1', {}, 'כך הובן המחוון'), h('p', { class: 'sub' }, `מה שאישרת לפני הבדיקה${fixes.length ? ', ומה שתיקנת מאז' : ''}. כל המבחנים נבדקים לפי זה.`)),
    schemePanel(ex, eid, () => understoodPage(root, eid)),
    ...qs.map(qcard),
    notes.length ? h('div', { class: 'panel' }, h('h2', {}, 'מה החלטת בבניית המבחן'), h('ul', { class: 'unotes' }, notes.map(n => h('li', {}, n)))) : null,
    h('div', { class: 'panel' }, h('h2', {}, fixes.length ? `תיקונים במחוון מאז · ${fixes.length}` : 'תיקונים במחוון מאז'),
      fixes.length ? h('ul', { class: 'unotes' }, fixes.map(c => h('li', {}, c.q ? h('b', {}, `שאלה ${c.q}: `) : null, c.summary || c.text || 'שינוי במשקלות', h('small', {}, ` · ${when(c.at)}`))))
        : h('p', { class: 'sub0' }, 'עוד לא תיקנת כלום. תיקון: בכלים של שאלה, „תיקון או הבהרה במחוון”.')));
  const side = h('aside', { class: 'side' }, h('h2', {}, 'לשנות משהו?'),
    h('p', { class: 'how' }, 'בכלים של כל שאלה: „תיקון או הבהרה במחוון”. מבחנים שעוד לא פתחת מתעדכנים, ומה שכבר אישרת מקבל הצעה.'),
    h('p', { class: 'quiet' }, h('a', { href: '#', onclick: async ev => { ev.preventDefault();
      try { const r = await api.rubric(eid); dialog('המחוון, כמו שהועלה', h('pre', { class: 'rubtext' }, r.text || 'המחוון לא נשמר כטקסט.')); } catch (e) { toast(errText(e)); } } }, 'לקרוא את המחוון המקורי')));
  root.replaceChildren(h('div', { class: 'app und notools' }, h('header', { class: 'bar' }, logo(),
    h('span', { class: 'crumb' }, h('a', { href: '#/exams' }, 'המבחנים שלי'), ' › ', h('a', { href: at }, ex.title, ex.cls ? ` · ${ex.cls}` : ''), ' › ', h('b', {}, 'כך הובן המחוון')), topNav('exams')),
    main, side));
}
