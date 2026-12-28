// "הגדרות" (#/settings, the owner 28.12): how the site looks (light, dark, as the computer), the size of the text, which
// school year the home shows, what the upload's choice starts on, and signing out. Look and size are kept in this browser
// at once (so the page never flashes) and in settings/ui, so another computer gets them too.
import { api, auth } from './api.js';
import { logo } from './chrome.js';
import { legalLinks } from './legal.js';
import { h, toast, errText } from './dom.js';
import { topNav } from './policy.js';

const KEY = 'bodeket.look';
const local = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
/** the look she chose, on <html>: data-theme (none: as the computer) and data-size */
export function applyLook(l = local()) {
  const r = document.documentElement;
  if (l.theme === 'light' || l.theme === 'dark') r.dataset.theme = l.theme; else delete r.dataset.theme;
  if (l.size === 'large') r.dataset.size = 'large'; else delete r.dataset.size;
}
async function saveLook(patch) {
  const l = { ...local(), ...patch }; try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {}
  applyLook(l);
  const ui = await api.setting('ui').catch(() => ({}));
  await api.putSetting('ui', { ...ui, theme: l.theme || 'system', size: l.size || 'normal' });
}
/** once a session: the look saved on the server (another computer) wins over nothing chosen here */
export async function syncLook() {
  if (localStorage.getItem(KEY)) return;
  const ui = await api.setting('ui').catch(() => null);
  if (ui?.theme || ui?.size) { const l = { theme: ui.theme, size: ui.size }; try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} applyLook(l); }
}

/* the school year: from 1 September to 31 August, said her way (תשפ״ז) and in numbers */
const ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'], TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], HUND = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
export function hebYear(start) {
  let n = (start + 3761) % 1000, s = HUND[Math.floor(n / 100)]; n %= 100;
  s += n === 15 ? 'טו' : n === 16 ? 'טז' : TENS[Math.floor(n / 10)] + ONES[n % 10];
  return s.length > 1 ? s.slice(0, -1) + '״' + s.slice(-1) : s + '׳';
}
export const yearOf = t => { const d = new Date(t || Date.now()); return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; };
export const yearName = y => [hebYear(y), ' ', h('bdi', { dir: 'ltr' }, `(${y}–${String(y + 1).slice(2)})`)];

function choice(label, opts, now, pick) {
  const els = opts.map(([k, t, d]) => h('div', { class: 'opt' + (k === now ? ' on' : ''), role: 'radio', tabindex: 0, 'aria-checked': String(k === now), 'data-k': k }, h('b', {}, t), d ? h('span', {}, d) : null));
  els.forEach(o => { const go = async () => { if (o.classList.contains('on')) return;
    els.forEach(x => { x.classList.toggle('on', x === o); x.setAttribute('aria-checked', String(x === o)); });
    try { await pick(o.dataset.k); } catch (e) { toast(errText(e)); } };
    o.addEventListener('click', go); o.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); go(); } }); });
  return h('div', { class: 'choice', role: 'radiogroup', 'aria-label': label }, els);
}
const section = (title, sub, body) => h('section', { class: 'panel set' }, h('h2', {}, title), sub ? h('p', { class: 'sub' }, sub) : null, body);

/** a switch of a few options (role radiogroup); the chosen one in the accent. kind 'look' shows a small preview of each */
function seg(label, opts, now, pick, kind = 'seg') {
  const btns = opts.map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === now), class: k === now ? 'on' : null, 'data-k': k },
    kind === 'look' ? h('i', { class: 'pv ' + k, 'aria-hidden': 'true' }) : null, t));
  btns.forEach(b => b.addEventListener('click', async () => { if (b.classList.contains('on')) return;
    btns.forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    try { await pick(b.dataset.k); } catch (e) { toast(errText(e)); } }));
  return h('div', { class: `ctl ${kind === 'look' ? 'look' : 'seg big'}`, role: 'radiogroup', 'aria-label': label }, btns);
}
const row = (title, sub, ctl) => h('div', { class: 'srow' }, h('b', {}, title), sub ? h('p', {}, sub) : null, ctl);
const open = href => h('a', { class: 'ctl go2', href }, 'לפתוח');
const sh = n => `${n >= 10 ? Math.round(n) : (Math.round(n * 10) / 10)} ₪`;

export async function settingsPage(root) {
  const [ui, grading, home, me, use] = await Promise.all([api.setting('ui').catch(() => ({})), api.setting('grading').catch(() => ({})), api.home().catch(() => ({ exams: [] })), api.session(), api.usageSummary(30).catch(() => null)]);
  const l = local(), theme = l.theme || ui.theme || 'system', size = l.size || ui.size || 'normal';
  const years = [...new Set([yearOf(), ...(home.years || [])])].sort((a, b) => b - a).slice(0, 4);
  const year = ui.year == null ? 'all' : String(ui.year);
  const grp = (title, ...rows) => h('div', { class: 'sgrp' }, h('h2', {}, title), rows.filter(Boolean));
  const main = h('main', {}, h('div', { class: 'what' }, h('h1', {}, 'הגדרות'), h('p', { class: 'sub' }, 'כל שינוי נשמר מיד.')),
    h('div', { class: 'setgrid' },
      grp('איך זה נראה',
        row('מראה', '„כמו המחשב” מתחלף לבד בערב.', seg('מראה', [['system', 'כמו המחשב'], ['light', 'בהיר'], ['dark', 'כהה']], theme,
          async k => { await saveLook({ theme: k === 'system' ? undefined : k }); toast('נשמר.'); }, 'look')),
        row('גודל הטקסט', 'הכול קצת יותר גדול, בכל המסכים.', seg('גודל הטקסט', [['normal', [h('span', { class: 'aa' }, 'א'), ' רגיל']], ['large', [h('span', { class: 'aa l' }, 'א'), ' גדול']]], size,
          async k => { await saveLook({ size: k }); toast('נשמר.'); }))),
      grp('העבודה',
        row('שנת הלימודים', '„המבחנים שלי” מראה רק אותה. שום דבר לא נמחק.', seg('שנת הלימודים',
          [...years.map(y => [String(y), y === yearOf() ? `${hebYear(y)}, השנה` : hebYear(y)]), ['all', 'כל השנים']], year,
          async k => { await api.putSetting('ui', { ...(await api.setting('ui').catch(() => ({}))), year: k === 'all' ? null : +k }); toast('נשמר.'); })),
        row('כשמבחנים עולים', 'מה מסומן מראש ב„מתי לבדוק”. בכל מבחן אפשר אחרת.', seg('ברירת המחדל', [['now', 'עכשיו'], ['tomorrow', '3 עכשיו, השאר עד מחר'], ['night', 'הכול עד מחר, בחצי מחיר']],
          ['now', 'tomorrow', 'night'].includes(grading.default) ? grading.default : 'night', async k => { grading.default = k; await api.putSetting('grading', { ...grading }); toast('נשמר. במבחן הבא זה יהיה מסומן מראש.'); })),
        row('עבודה ברקע', 'להכין מראש את המבחנים הבאים בתור, ולבדוק מחדש לפי תיקון במחוון, בלי לשאול. נוח, אבל עולה כסף בלי שתלחצי. כבוי: הכול רק בלחיצה שלך.', seg('עבודה ברקע', [['ask', 'רק בלחיצה שלי'], ['auto', 'ברקע, בלי לשאול']],
          grading.background === 'auto' ? 'auto' : 'ask', async k => { grading.background = k; await api.putSetting('grading', { ...grading }); toast(k === 'auto' ? 'נשמר: עבודה ברקע, בלי לשאול.' : 'נשמר: שום דבר לא נבדק בלי לחיצה שלך.'); })),
        row('הקבוצות והתלמידים', 'הכיתות, קבוצות הלימוד והרמות.', open('#/groups')),
        row('איך אני בודקת', 'הכללים שלך, לפי נושא.', open('#/rules'))),
      grp('החשבון',
        me?.role === 'admin' ? row('קודי כניסה ודיווחים', 'קוד לכל מורה, והתקלות שדווחו. רק את רואה את זה.', h('a', { class: 'ctl go2', href: '#/admin' }, 'לפתוח')) : null,
        row('כמה עלתה הבדיקה', use?.ils ? `החודש: בערך ${sh(use.ils)}.` : 'החודש עוד לא נבדק כלום.', open('#/usage')),
        row('פרטיות ונגישות', 'מה נשמר ומה נשלח לבדיקה, תנאי השימוש והצהרת הנגישות.', legalLinks()),
        row('יציאה', 'אחר כך צריך את קוד הכניסה כדי להיכנס.', h('button', { class: 'ctl ghost', onclick: async () => { await api.signOut().catch(() => {}); auth.clear(); location.hash = '#/'; location.reload(); } }, 'יציאה מהחשבון')))));
  root.replaceChildren(h('div', { class: 'app sets notools' }, h('header', { class: 'bar' }, logo(), h('span', { class: 'crumb' }, h('b', {}, 'הגדרות')), topNav('settings')),
    main,
    h('aside', { class: 'side' }, h('h2', {}, 'מה נשמר איפה'), h('p', { class: 'how' }, 'המראה וגודל הטקסט נשמרים גם במחשב הזה, כדי שהדף ייפתח מיד כמו שבחרת.'), h('p', { class: 'how small' }, 'השנה וברירת המחדל נשמרות בחשבון, בכל מחשב.'))));
}
