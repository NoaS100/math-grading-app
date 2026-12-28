// The sign-in screen, and the owner's screen for sign-in codes (#/admin): a code for each teacher, shown once (the server
// keeps only its hash), another code for the same teacher (her phone), and taking a code back. API keys are not here:
// they are host secrets, never in a browser (CLAUDE.md, rule 3).
import { api, auth } from './api.js';
import { logo, mark } from './chrome.js';
import { legalLinks } from './legal.js';
import { h, toast, errText, count } from './dom.js';
import { topNav } from './policy.js';

/** the sign-in: the code she got, in its four groups as it is written (pasting the whole code fills them); any other
 * code (one the server was given) goes in the first box. "stay signed in on this computer"; a clear word when it is wrong */
export function signInPage(root, done) {
  const boxes = [0, 1, 2, 3].map(i => h('input', { id: i ? null : 'token', type: 'text', inputmode: 'text', autocomplete: i ? 'off' : 'one-time-code', spellcheck: 'false', dir: 'ltr',
    'aria-label': i ? `חלק ${i + 1} של הקוד` : 'קוד הכניסה', class: 'cbox', autocapitalize: 'none' }));
  const GROUP = /^[a-z0-9]{4}$/i;
  const spread = (i, v) => {                                 // a whole code pasted or typed: into its four boxes
    const parts = v.trim().split(/[-\s]+/);
    if (parts.length === 4 && parts.every(p => GROUP.test(p))) { parts.forEach((p, k) => { boxes[k].value = p.toLowerCase(); }); boxes[3].focus(); return true; }
    return false;
  };
  boxes.forEach((b, i) => {
    b.addEventListener('input', () => { if (spread(i, b.value)) return; if (GROUP.test(b.value) && i < 3 && !boxes[i + 1].value) boxes[i + 1].focus(); });
    b.addEventListener('keydown', ev => { if (ev.key === 'Backspace' && !b.value && i) { boxes[i - 1].focus(); ev.preventDefault(); } });
  });
  // a code from "קודי כניסה" fills the four boxes: four groups with dashes. Any other (her own, from BODEKET_DEV_TOKENS) is
  // sent as she typed it: the boxes only split it as she went
  const code = () => { const v = boxes.map(b => b.value.trim()); return v.every(x => GROUP.test(x)) ? v.join('-') : v.join(''); };
  const keep = h('input', { type: 'checkbox', id: 'keep', checked: '' });
  const err = h('p', { class: 'err', role: 'alert', hidden: true });
  const btn = h('button', { class: 'ink', id: 'signin' }, 'כניסה');
  root.replaceChildren(h('div', { class: 'signin-page' }, h('form', { class: 'signin2', onsubmit: async ev => {
    ev.preventDefault(); let t = code(); if (!t) { boxes[0].focus(); return; }
    btn.disabled = true; err.hidden = true;
    try {
      let r = await api.signInCookie(t, keep.checked);
      if (r.status === 401 && t.includes('-')) { const bare = t.replace(/-/g, ''); const r2 = await api.signInCookie(bare, keep.checked); if (r2.ok) { r = r2; t = bare; } }   // her own code, with no dashes
      if (r.status === 401) { err.textContent = 'הקוד לא נכון. אפשר לבדוק אותו ולנסות שוב.'; err.hidden = false; boxes[0].select(); return; }
      if (!r.ok) throw new Error(String(r.status));
      auth.set(t); done();
    } catch { err.textContent = 'אין חיבור כרגע. אפשר לנסות שוב בעוד רגע.'; err.hidden = false; } finally { btn.disabled = false; }
  } },
    h('span', { class: 'logo big' }, mark(), h('span', { class: 'lw' }, 'בודקת')),
    h('h1', {}, 'כניסה'), h('p', { class: 'sub' }, 'עם הקוד שקיבלת: ארבע קבוצות של ארבע אותיות ומספרים.'),
    h('div', { class: 'code4', role: 'group', 'aria-label': 'קוד הכניסה' }, boxes),
    h('label', { class: 'keep' }, keep, ' להישאר מחוברת במחשב הזה (30 יום)'), err, btn,
    h('p', { class: 'small' }, 'אפשר גם להדביק את כל הקוד בבת אחת. אין לך קוד? מי שהזמין/ה אותך יכול/ה לתת קוד חדש.')), legalLinks()));
  boxes[0].focus();
}

const when = t => t ? new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' }) : 'עוד לא';

/** "דיווח על תקלה" from every screen: newest first; open ones first */
function issuesList(issues, again) {
  const open = issues.filter(x => !x.done), done = issues.filter(x => x.done);
  const row = x => h('div', { class: 'issue' + (x.done ? ' done' : '') },
    h('p', { class: 'txt' }, x.text),
    h('p', { class: 'meta' }, [x.who || 'מורה', when(x.at) + ' ' + new Date(x.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })].join(' · '), ' · ', h('bdi', { dir: 'ltr' }, x.where), x.size ? [' · ', h('bdi', { dir: 'ltr' }, x.size)] : null),
    h('button', { class: 'ghost', onclick: async () => { try { await api.issueDone(x.id, !x.done); again(); } catch (e) { toast(errText(e)); } } }, x.done ? 'לפתוח שוב' : 'טופל'));
  return h('div', { class: 'sgrp issues', id: 'issues' }, h('h2', {}, `דיווחים על תקלות · ${open.length ? `${open.length} פתוחים` : 'אין פתוחים'}`),
    issues.length ? [...open.map(row), done.length ? h('details', {}, h('summary', {}, count(done.length, 'אחד טופל', 'טופלו')), done.map(row)) : null]
      : h('p', { class: 'empty2' }, 'עוד אין דיווחים. כל מסך אפשר לדווח ממנו, בכפתור „דיווח על תקלה” למעלה.'));
}

export async function adminPage(root, shown = null) {
  const me = await api.session();
  if (me?.role !== 'admin') { location.hash = '#/settings'; return; }
  const [list, issues] = await Promise.all([api.codes(), api.issues().catch(() => [])]), again = x => adminPage(root, x);
  const name = h('input', { type: 'text', maxlength: 80, 'aria-label': 'למי הקוד', placeholder: 'למשל: אמא' });
  const make = async (b, who) => { try { const c = await api.newCode(b); await again({ c, who }); } catch (e) { toast(errText(e)); } };
  const msg = c => `הקוד שלך לבודקת: ${c.code}\nנכנסים כאן: ${location.origin}/v2/`;
  const fresh = shown ? h('div', { class: 'newcode' }, h('span', { class: 'k' }, '✓ הקוד מוכן'), h('h2', {}, `הקוד של ${shown.who}`), h('code', { dir: 'ltr' }, shown.c.code),
    h('p', {}, 'את הקוד הזה רואים רק עכשיו. לשלוח לה, והיא נכנסת איתו בתוך 7 ימים. אם הוא אבד: לבטל ולתת חדש.'),
    h('div', { class: 'go' }, h('button', { class: 'ink', onclick: async () => { try { await navigator.clipboard.writeText(msg(shown.c)); toast('הועתק, עם הכתובת.'); } catch { toast('לא הצלחתי להעתיק. אפשר לסמן ולהעתיק.'); } } }, 'להעתיק'),
      h('a', { class: 'ghost keep btnlink', href: `https://wa.me/?text=${encodeURIComponent(msg(shown.c))}`, target: '_blank', rel: 'noopener noreferrer' }, 'לשלוח בוואטסאפ'))) : null;
  const make1 = () => { if (!name.value.trim()) { toast('צריך לכתוב למי הקוד.'); name.focus(); return; } make({ name: name.value }, name.value.trim()); };
  const main = h('main', {}, fresh || h('div', { class: 'what' }, h('h1', {}, 'קודי כניסה'), h('p', { class: 'sub' }, 'לכל מורה קוד משלה, והיא רואה רק את המבחנים שלה.')),
    h('div', { class: 'sgrp' }, h('h2', {}, `הקודים · ${list.length}`), list.length ? list.map(c => h('div', { class: 'crow2' },
      h('b', {}, c.name), h('p', {}, `נוצר ${when(c.created)} · ${c.last ? `נכנס/ה ${when(c.last)}` : c.expires && Date.now() > c.expires ? 'לא נכנס/ה 7 ימים, הקוד פג. אפשר ליצור חדש' : `עוד לא נכנס/ה, הקוד בתוקף עד ${when(c.expires)}`}${c.role === 'admin' ? ' · מנהל/ת' : ''}`),
      h('button', { class: 'ghost', onclick: () => make({ name: `${c.name} (עוד מכשיר)`, like: c.id }, c.name) }, 'עוד קוד לאותה מורה'),
      h('button', { class: 'ghost', onclick: async () => { if (!confirm(`לבטל את הקוד של ${c.name}? הוא יפסיק לעבוד מיד. המבחנים שלה נשארים.`)) return; try { await api.delCode(c.id); toast('הקוד בוטל.'); again(); } catch (e) { toast(errText(e)); } } }, 'לבטל')))
      : h('p', { class: 'empty2' }, 'עוד אין קודים. הקוד שאיתו נכנסת מוגדר בשרת.')),
    h('div', { class: 'panel set' }, h('h2', {}, 'קוד חדש'), h('label', { class: 'fl' }, h('b', {}, 'למי'), name),
      h('div', { class: 'go' }, h('button', { class: fresh ? 'ghost' : 'ink', onclick: make1 }, 'ליצור קוד'))),
    issuesList(issues, () => again(null)));
  name.addEventListener('keydown', ev => { if (ev.key === 'Enter') make1(); });
  root.replaceChildren(h('div', { class: 'app codes2 notools' }, h('header', { class: 'bar' }, logo(), h('span', { class: 'crumb' }, h('a', { href: '#/settings' }, 'הגדרות'), ' › ', h('b', {}, 'קודי כניסה ודיווחים')), topNav('settings')),
    main,
    h('aside', { class: 'side' }, h('h2', {}, 'מה כאן'), h('p', { class: 'how' }, 'רק את רואה את הדף הזה. קוד נוסף לאותה מורה (למשל לטלפון) רואה את אותם מבחנים.'),
      h('p', { class: 'how small' }, 'מפתח הגישה לבדיקה לא נמצא כאן ולא בדפדפן: הוא נשמר רק בשרת.'))));
}
