// "הגדרות" (#/settings, the owner 28.12): how the site looks (light, dark, as the computer), the size of the text, which
// school year the home shows, what the upload's choice starts on, and signing out. Look and size are kept in this browser
// at once (so the page never flashes) and in settings/ui, so another computer gets them too.
import { api, auth } from './api.js';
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

export async function settingsPage(root) {
  const [ui, grading, home, me] = await Promise.all([api.setting('ui').catch(() => ({})), api.setting('grading').catch(() => ({})), api.home().catch(() => ({ exams: [] })), api.session()]);
  const l = local(), theme = l.theme || ui.theme || 'system', size = l.size || ui.size || 'normal';
  const years = [...new Set([yearOf(), ...(home.years || [])])].sort((a, b) => b - a);
  const year = ui.year == null ? 'all' : String(ui.year);
  const main = h('main', {}, h('div', { class: 'what' }, h('h1', {}, 'הגדרות'), h('p', { class: 'sub' }, 'כל שינוי נשמר מיד.')),
    section('מראה', 'כהה נוח בערב. „כמו המחשב” מתחלף לבד לפי ההגדרה של המחשב.', choice('מראה', [['system', 'כמו המחשב'], ['light', 'בהיר'], ['dark', 'כהה']], theme,
      async k => { await saveLook({ theme: k === 'system' ? undefined : k }); toast('נשמר.'); })),
    section('גודל הטקסט', null, choice('גודל הטקסט', [['normal', 'רגיל'], ['large', 'גדול', 'הכול קצת יותר גדול']], size, async k => { await saveLook({ size: k }); toast('נשמר.'); })),
    section('שנת הלימודים', '„המבחנים שלי” מראה רק את המבחנים של השנה שבחרת. שום דבר לא נמחק.', choice('שנת הלימודים',
      [...years.map(y => [String(y), yearName(y), y === yearOf() ? 'השנה' : null]), ['all', 'כל השנים']], year,
      async k => { await api.putSetting('ui', { ...(await api.setting('ui').catch(() => ({}))), year: k === 'all' ? null : +k }); toast('נשמר.'); })),
    section('כשמבחנים עולים', 'מה יהיה מסומן מראש בבחירה „מתי לבדוק”. בכל מבחן אפשר לבחור אחרת.', choice('ברירת המחדל', [['now', 'עכשיו', 'מוכן תוך כמה דקות לכל מבחן, המחיר הרגיל'], ['tomorrow', '3 עכשיו, השאר עד מחר', 'חצי מחיר לרוב הכיתה']],
      grading.default === 'tomorrow' ? 'tomorrow' : 'now', async k => { await api.putSetting('grading', { ...grading, default: k }); toast('נשמר. במבחן הבא זה יהיה מסומן מראש.'); })),
    section('עוד', null, h('div', { class: 'links' },
      h('a', { class: 'lrow', href: '#/students' }, h('b', {}, 'התלמידים והקבוצות'), h('span', { class: 'meta' }, 'הכיתות, קבוצות הלימוד והרמות')),
      h('a', { class: 'lrow', href: '#/rules' }, h('b', {}, 'איך אני בודקת'), h('span', { class: 'meta' }, 'הכללים שלך, לפי נושא')),
      h('a', { class: 'lrow', href: '#/usage' }, h('b', {}, 'כמה עלתה הבדיקה'), h('span', { class: 'meta' }, 'החודש, לפי מבחן')),
      me?.role === 'admin' ? h('a', { class: 'lrow', href: '#/admin' }, h('b', {}, 'קודי כניסה'), h('span', { class: 'meta' }, 'קוד לכל מורה, ולבטל קוד')) : null)),
    section('יציאה', 'ביציאה צריך את קוד הכניסה כדי להיכנס שוב.', h('div', { class: 'go' }, h('button', { class: 'ghost keep', onclick: async () => { await api.signOut().catch(() => {}); auth.clear(); location.hash = '#/'; location.reload(); } }, 'יציאה מהחשבון'))));
  root.replaceChildren(h('div', { class: 'app' }, h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')), h('span', { class: 'crumb' }, h('b', {}, 'הגדרות')), topNav('settings')),
    h('aside', { class: 'tools closed', 'aria-label': 'כלים' }, h('button', { disabled: true, title: 'אין כאן כלים' }, 'כלים')), main,
    h('aside', { class: 'side' }, h('h2', {}, 'מה נשמר איפה'), h('p', { class: 'how' }, 'המראה וגודל הטקסט נשמרים גם במחשב הזה, כדי שהדף ייפתח מיד כמו שבחרת.'), h('p', { class: 'how small' }, 'השנה וברירת המחדל נשמרות בחשבון שלך.'))));
}
