// The sign-in screen, and the owner's screen for sign-in codes (#/admin): a code for each teacher, shown once (the server
// keeps only its hash), another code for the same teacher (her phone), and taking a code back. API keys are not here:
// they are host secrets, never in a browser (CLAUDE.md, rule 3).
import { api, auth } from './api.js';
import { h, toast, errText } from './dom.js';
import { topNav } from './policy.js';

/** the sign-in: the code she got, "stay signed in on this computer", and a clear word when the code is wrong */
export function signInPage(root, done) {
  const inp = h('input', { id: 'token', type: 'password', autocomplete: 'current-password', 'aria-label': 'קוד הכניסה', dir: 'ltr', spellcheck: 'false' });
  const keep = h('input', { type: 'checkbox', id: 'keep', checked: '' });
  const err = h('p', { class: 'err', role: 'alert', hidden: true });
  const btn = h('button', { class: 'ink', id: 'signin' }, 'כניסה');
  const show = h('button', { type: 'button', class: 'linkish', onclick: () => { inp.type = inp.type === 'password' ? 'text' : 'password'; show.textContent = inp.type === 'password' ? 'להראות' : 'להסתיר'; } }, 'להראות');
  root.replaceChildren(h('div', { class: 'signin-page' }, h('form', { class: 'signin2', onsubmit: async ev => {
    ev.preventDefault(); const t = inp.value.trim(); if (!t) { inp.focus(); return; }
    btn.disabled = true; err.hidden = true;
    try {
      const r = await api.signInCookie(t, keep.checked);
      if (r.status === 401) { err.textContent = 'הקוד לא נכון. אפשר לבדוק אותו ולנסות שוב.'; err.hidden = false; inp.select(); return; }
      if (!r.ok) throw new Error(String(r.status));
      auth.set(t); done();
    } catch { err.textContent = 'אין חיבור כרגע. אפשר לנסות שוב בעוד רגע.'; err.hidden = false; } finally { btn.disabled = false; }
  } },
    h('span', { class: 'logo big' }, 'בודקת ', h('i', {}, '✓')),
    h('h1', {}, 'כניסה'), h('p', { class: 'sub' }, 'עם הקוד שקיבלת.'),
    h('label', { class: 'fl' }, h('span', { class: 'row' }, h('b', {}, 'קוד הכניסה'), show), inp),
    h('label', { class: 'keep' }, keep, ' להישאר מחוברת במחשב הזה (30 יום)'), err, btn,
    h('p', { class: 'small' }, 'אין לך קוד? מי שהזמין/ה אותך יכול/ה לתת קוד חדש.'))));
  inp.focus();
}

const when = t => t ? new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' }) : 'עוד לא';

export async function adminPage(root, shown = null) {
  const me = await api.session();
  if (me?.role !== 'admin') { location.hash = '#/settings'; return; }
  const list = await api.codes(), again = x => adminPage(root, x);
  const name = h('input', { type: 'text', maxlength: 80, 'aria-label': 'למי הקוד', placeholder: 'למשל: אמא' });
  const fresh = h('div');
  const showCode = (c, who) => fresh.replaceChildren(h('div', { class: 'ask codecard' }, h('b', {}, `הקוד של ${who}:`), h('code', { dir: 'ltr' }, c.code),
    h('span', {}, 'את הקוד הזה רואים רק עכשיו. אפשר להעתיק ולשלוח, ואם הוא אבד: לבטל ולתת חדש.'),
    h('button', { onclick: async () => { try { await navigator.clipboard.writeText(c.code); toast('הועתק.'); } catch { toast('לא הצלחתי להעתיק. אפשר לסמן ולהעתיק.'); } } }, 'להעתיק')));
  const make = async (b, who) => { try { const c = await api.newCode(b); await again({ c, who }); } catch (e) { toast(errText(e)); } };
  if (shown) showCode(shown.c, shown.who);
  const main = h('main', {}, h('div', { class: 'what' }, h('h1', {}, 'קודי כניסה'), h('p', { class: 'sub' }, 'לכל מורה קוד משלה, והיא רואה רק את המבחנים שלה. קוד נוסף לאותה מורה (למשל לטלפון) רואה את אותם מבחנים.')),
    fresh,
    h('div', { class: 'panel set' }, h('h2', {}, 'קוד חדש'), h('label', { class: 'fl' }, h('b', {}, 'למי'), name),
      h('div', { class: 'go' }, h('button', { class: 'ink', onclick: () => { if (!name.value.trim()) { toast('צריך לכתוב למי הקוד.'); name.focus(); return; } make({ name: name.value }, name.value.trim()); } }, 'ליצור קוד'))),
    h('div', { class: 'panel set' }, h('h2', {}, `הקודים · ${list.length}`), list.length ? h('div', { class: 'codes' }, list.map(c => h('div', { class: 'crow' },
      h('b', {}, c.name), h('span', { class: 'meta' }, `נוצר ${when(c.created)} · נכנס/ה לאחרונה ${when(c.last)}${c.role === 'admin' ? ' · מנהל/ת' : ''}`),
      h('button', { class: 'ghost', onclick: () => make({ name: `${c.name} (עוד מכשיר)`, like: c.id }, c.name) }, 'עוד קוד לאותה מורה'),
      h('button', { class: 'ghost', onclick: async () => { if (!confirm(`לבטל את הקוד של ${c.name}? הוא יפסיק לעבוד מיד. המבחנים שלה נשארים.`)) return; try { await api.delCode(c.id); toast('הקוד בוטל.'); again(); } catch (e) { toast(errText(e)); } } }, 'לבטל'))))
      : h('p', { class: 'sub' }, 'עוד אין קודים. הקוד שאיתו נכנסת מוגדר בשרת.')));
  root.replaceChildren(h('div', { class: 'app' }, h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')), h('span', { class: 'crumb' }, h('a', { href: '#/settings' }, 'הגדרות'), ' › ', h('b', {}, 'קודי כניסה')), topNav('settings')),
    h('aside', { class: 'tools closed', 'aria-label': 'כלים' }, h('button', { disabled: true, title: 'אין כאן כלים' }, 'כלים')), main,
    h('aside', { class: 'side' }, h('h2', {}, 'מה כאן'), h('p', { class: 'how' }, 'רק את/ה רואה את הדף הזה.'),
      h('p', { class: 'how small' }, 'מפתח הגישה לבדיקה לא נמצא כאן ולא בדפדפן: הוא נשמר רק בשרת, בהגדרות הסודיות שלו.'))));
}
