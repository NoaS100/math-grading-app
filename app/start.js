/* בודקת: routing, problem reports, light/dark, update notices and the start. Loaded last: it names every screen. */
'use strict';
/* ------------------------------------------------------------ routing */
const views = { exams: vExams, new: vNew, setup: vSetup, exam: vExam, paper: vPaper, table: vTable, rules: vRules, students: vStudents, student: vStudent, usage: vUsage };
// what each screen must undo when she leaves it; kept as a list, so a screen that loaded late cannot drop another's
const leaves = [];
const onLeave = f => leaves.push(f);
const leaveAll = () => { for (const f of leaves.splice(0)) { try { const r = f(); r?.catch?.(soft()); } catch (e) { soft()(e); } } };
let leaveWide = false;
/* Every screen gets its own box and draws only into it (const main = VIEW, first thing). Only the newest box is on
 * the page, so a slow screen she already left draws into a box nobody sees (her report: the students list over
 * the rules), and it checks main.isConnected before it listens to keys or the grading. */
async function route() {
  leaveAll();
  if (leaveWide) { outlet.classList.remove('wide'); leaveWide = false; }
  const [name, ...args] = (location.hash.slice(1) || 'exams').split('-');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.n === (name === 'rules' ? 'rules' : /^students?$/.test(name) ? 'students' : 'exams')));
  const box = VIEW = h('div', { class: 'view' });
  outlet.replaceChildren(box);
  set(box, h('p', { class: 'empty' }, h('span', { class: 'spin' }), ' רגע, טוען…'));
  window.scrollTo(0, 0);
  if (!A.db) return;
  try { await (views[name] || vExams)(...args); }
  catch (e) { console.error(e); noteErr('screen ' + name + ': ' + (e?.message || e?.code || e)); set(box, h('div', { class: 'msg err' }, 'משהו השתבש בטעינת המסך. אפשר לרענן את הדף.')); }
}
window.addEventListener('hashchange', route);


/* ------------------------------------------------------------ a problem report: what she writes, a picture of the
 * screen and where she was. Saved in "reports/" (outside her private space, so the owner of the app can read it:
 * only the owner and editors can, by the rules declared for the page). */
const H2C = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
function loadScript(src) {
  return new Promise((ok, no) => { if ([...document.scripts].some(x => x.src === src)) return ok(); const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => no(new Error('script')); document.head.append(e); });
}
async function snapScreen() {                // the visible part of the page, as a JPEG; null if it cannot be done
  try {
    await Promise.race([loadScript(H2C), sleep(15000).then(() => { throw new Error('timeout'); })]);
    const bg = getComputedStyle(document.body).backgroundColor;
    const c = await Promise.race([window.html2canvas(document.body, { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight, scale: 1, useCORS: true, logging: false, backgroundColor: bg, ignoreElements: el => el.id === 'toast' || (el.parentElement?.tagName === 'DETAILS' && !el.parentElement.open && el.tagName !== 'SUMMARY') }),   // a closed menu is not on the screen
      sleep(20000).then(() => { throw new Error('timeout'); })]);
    return await G.jpeg(c, 1.5e6, 0.8);
  } catch (e) { noteErr('צילום מסך: ' + (e?.message || e)); return null; }
}
let reporting = false;
async function report() {
  if (reporting) return; reporting = true;
  toast('רגע, מצלם את המסך…');
  let shot = await snapScreen();
  const where = location.hash || '#exams', errs = [...ERRS];
  const text = h('textarea', { id: 'repText', rows: 4, placeholder: 'למשל: לחצתי על „בדיקת כל השאר” ושום דבר לא קרה. ציפיתי שהבדיקה תתחיל.' });
  const img = h('img', { alt: 'צילום המסך שיצורף לדיווח' });
  const withShot = h('input', { type: 'checkbox', id: 'repShot', checked: true });
  const pick = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) { shot = f; withShot.checked = true; drawShot(); } } });
  const shotBox = h('div', { class: 'repshot' });
  function drawShot() {
    if (shot) { if (img.src) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(shot); }
    set(shotBox, shot
      ? [h('label', {}, withShot, h('span', {}, 'לצרף את צילום המסך')), img]
      : h('p', { class: 'small' }, 'לא הצלחתי לצלם את המסך לבד. אפשר לצרף צילום משלך: במק לוחצים יחד Command+Shift+4, גוררים על החלק של המסך, והתמונה נשמרת בשולחן העבודה.'),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn sec', type: 'button', onclick: () => pick.click() }, shot ? 'להחליף בצילום אחר…' : 'לצרף צילום מסך…'), pick),
      h('p', { class: 'small' }, 'בצילום עלולים להופיע שמות ועבודות של תלמידים. הוא נשמר רק כדי לתקן את התקלה, וזה יכולה לראות רק מי שמתחזקת את האפליקציה.'));
  }
  drawShot();
  const msg = h('div', { class: 'msg', role: 'status' });
  const send = h('button', { class: 'btn', type: 'button', onclick: go_ }, 'שליחה');
  const dlg = h('dialog', { class: 'repdlg', 'aria-labelledby': 'repH' },
    h('button', { class: 'repx', type: 'button', title: 'סגירה בלי לשלוח', 'aria-label': 'סגירה בלי לשלוח', onclick: () => dlg.close() }, '✕'),
    h('h2', { id: 'repH' }, 'דיווח על תקלה'),
    h('div', { class: 'repgrid' },
      h('div', {}, h('label', { for: 'repText' }, 'מה קרה? מה ניסית לעשות, ומה ציפית שיקרה?'), text,
        h('p', { class: 'small' }, 'פרטים טכניים מצורפים לבד: באיזה מסך היית והודעות שגיאה אחרונות.')),
      shotBox),
    msg,
    h('div', { class: 'row', style: 'margin-top:14px' }, send, h('button', { class: 'btn sec', type: 'button', onclick: () => dlg.close() }, 'ביטול')));
  dlg.addEventListener('close', () => { if (img.src) URL.revokeObjectURL(img.src); dlg.remove(); reporting = false; });
  document.body.append(dlg); dlg.showModal(); text.focus();
  async function go_() {
    const t = text.value.trim();
    if (!t) { msg.className = 'msg err'; msg.textContent = 'כתבי במשפט אחד מה קרה, ואז „שליחה”.'; text.focus(); return; }
    send.disabled = true; msg.className = 'msg'; set(msg, h('span', { class: 'spin' }), ' שומר את הדיווח…');
    try {
      let asset = null;
      if (shot && withShot.checked && A.assets) asset = (await A.assets.upload(shot)).id;
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      // how much Claude worked in the last 7 days, per job and model: counts only, no names or exams
      const use = await usageDays(7).then(d => ({ jobs: sumUse(d, 'jobs'), tiers: sumUse(d, 'tiers') })).catch(() => null);
      await A.db.doc('reports/' + id).set({ use, at: Date.now(), text: t.slice(0, 5000), where, shot: asset, errors: errs, by: A.uid || null,
        screen: `${innerWidth}×${innerHeight}`, theme: document.documentElement.dataset.mytheme || '', agent: navigator.userAgent.slice(0, 200), status: 'new' });
      dlg.close(); toast('✓ תודה! הדיווח נשמר.');
    } catch (e) {
      console.error(e); send.disabled = false; msg.className = 'msg err';
      msg.textContent = 'הדיווח לא נשמר. ' + errText(e) + ' אפשר לנסות שוב, או לשלוח את התיאור בהודעה.';
    }
  }
}

/* ------------------------------------------------------------ light / dark */
const THEMES = [['', '◐', 'כמו ב־Claude'], ['light', '☀', 'בהיר'], ['dark', '☾', 'כהה']];
function showTheme() {
  const t = document.documentElement.dataset.mytheme || '', [, icon, label] = THEMES.find(x => x[0] === t) || THEMES[0];
  const b = $('themeBtn'); if (!b) return;
  b.querySelector('.ti').textContent = icon; b.querySelector('.tl').textContent = label; b.setAttribute('aria-label', 'מצב תצוגה: ' + label + '. לחיצה מחליפה');
}
function setTheme(t, keep = true) {
  if (t) document.documentElement.dataset.mytheme = t; else delete document.documentElement.dataset.mytheme;
  try { t ? localStorage.setItem('bodeket-theme', t) : localStorage.removeItem('bodeket-theme'); } catch {}
  if (keep && A.db) getDoc(path('settings', 'ui')).catch(soft(null)).then(u => put(path('settings', 'ui'), { ...(u || {}), theme: t })).catch(soft());
  showTheme();
}
/* a little celebration */
function confetti(n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' }), cols = ['#cf2328', '#1f5fbf', '#17844a', '#e07a10', '#f2c200', '#8a5cd6'];
  for (let i = 0; i < n; i++) box.append(h('i', { style: `left:${Math.random() * 100}%;background:${cols[i % cols.length]};animation-delay:${Math.random() * .35}s;--dx:${(Math.random() - .5) * 240}px;--r:${(Math.random() - .5) * 900}deg` }));
  document.body.append(box); setTimeout(() => box.remove(), 2600);
}
const hello = () => { const hr = new Date().getHours(); return hr < 5 ? ['לילה טוב', '🌙'] : hr < 12 ? ['בוקר טוב', '☕'] : hr < 17 ? ['צהריים טובים', '🌤'] : hr < 21 ? ['ערב טוב', '🌇'] : ['לילה טוב', '🌙']; };

/* ------------------------------------------------------------ update notices (her request)
 * Before Bodeket is changed, a notice says an update is coming (the page reloads by itself when it is quiet);
 * after, it says what changed. Written by Noa's Claude to notices/update: {state:'soon'|'done', at, text}. */
const SEEN = { v: (() => { try { return localStorage.getItem('bodeket-seen-update') || ''; } catch { return ''; } })() };
function watchUpdates() {
  const hd = document.querySelector('header'); if (!hd || !A.db) return;
  const box = h('div', { class: 'upnote', role: 'status', hidden: true }); hd.append(box);
  const show = d => {
    const age = d ? Date.now() - (+d.at || 0) : Infinity;
    const close = () => { SEEN.v = String(d.at); try { localStorage.setItem('bodeket-seen-update', SEEN.v); } catch {} box.hidden = true; };
    if (d?.state === 'soon' && age < 45 * 60e3) {
      box.className = 'upnote soon'; box.hidden = false;
      set(box, h('span', {}, '⏳ ', h('b', {}, 'עדכון לבודקת בעוד כמה דקות.'), ' ', d.text ? d.text + ' ' : '',
        'העבודה שלך נשמרת לבד. העמוד ייטען מחדש מעצמו, ואם Claude בודק עכשיו מבחנים, אחרי הטעינה לוחצים שוב על „בדיקת כל השאר”.'));
    } else if (d?.state === 'done' && age < 12 * 3600e3 && SEEN.v !== String(d.at)) {
      box.hidden = true;
      /* a window in the middle of the screen: she closes it with ✕ or the button, and goes on */
      if (document.querySelector('.updlg')) return;
      const lines = String(d.text || '').split(/(?<=\.)\s+/).map(x => x.trim()).filter(Boolean);
      const dlg = h('dialog', { class: 'updlg', 'aria-labelledby': 'updH' },
        h('button', { class: 'repx', type: 'button', title: 'סגירה', 'aria-label': 'סגירה', onclick: () => dlg.close() }, '✕'),
        h('h2', { id: 'updH' }, '✓ בודקת עודכנה'),
        lines.length > 1 ? h('ul', { class: 'newsl' }, lines.map(x => h('li', {}, x))) : h('p', {}, d.text || 'יש גרסה חדשה.'),
        h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'הבנתי, להמשיך')));
      dlg.addEventListener('close', () => { close(); dlg.remove(); });
      document.body.append(dlg); dlg.showModal();
    } else box.hidden = true;
  };
  try { A.db.doc('notices/update').onSnapshot(snap => show(snap.exists ? copy(snap.data()) : null), () => {}); } catch {}
}

/* ------------------------------------------------------------ start */
(async () => {
  const bundled = fetch('rules.md').then(r => r.text()).then(t => { A.bundled = t; A.bundledAt = Date.parse((t.match(/^<!-- updated: ([\d-]+T[\d:]+) -->/) || [])[1] || '') || 0; }).catch(soft());
  try { await document.fonts.load('700 20px Assistant'); } catch {}
  const ok = await connect();
  if (!ok) { set(outlet, h('div', { class: 'msg err' }, 'צריך לפתוח את הדף מתוך Claude, כשאת מחוברת לחשבון שלך.')); return; }
  $('bugBtn')?.addEventListener('click', report);
  /* the top menu stays in place while scrolling (her report): the sticky bars below it need its height */
  { const hd = document.querySelector('header'); if (hd) { const setH = () => document.documentElement.style.setProperty('--hdrh', hd.offsetHeight + 'px'); setH(); if (window.ResizeObserver) new ResizeObserver(setH).observe(hd); } }
  $('themeBtn')?.addEventListener('click', () => { const t = document.documentElement.dataset.mytheme || ''; setTheme(THEMES[(THEMES.findIndex(x => x[0] === t) + 1) % THEMES.length][0]); });
  showTheme();
  try { A.lastUnits = (await getDoc(path('settings', 'units')))?.last || ''; } catch {}
  ruleBadge();
  try { const ui = await getDoc(path('settings', 'ui')); if (ui && ui.theme !== undefined && (ui.theme || '') !== (document.documentElement.dataset.mytheme || '')) setTheme(ui.theme || '', false); } catch {}
  try { const sk = await getDoc(path('settings', 'skill')); if (sk?.text) A.skill = sk; } catch (e) { soft()(e); }
  bundled.then(pickRules);
  if (!A.sample) $('bar').textContent = 'אין חיבור ל־Claude בתצוגה הזו, אז אי אפשר לבדוק מבחנים חדשים. אפשר לראות ולתקן מבחנים שכבר נבדקו.';
  window.addEventListener('beforeunload', e => { if (R.running) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', () => { for (const f of leaves) { try { f(); } catch {} } });   // an update reloads the page: what she just did is saved first
  watchUpdates(); twoWindows();
  await fixOldPapers().catch(soft(0));
  route();
})();
window.__A = A; window.__R = R;
/* the app open in two windows: both grade and save, and one can write over the other. Say so, once, in each. */
function twoWindows() {
  let ch; try { ch = new BroadcastChannel('bodeket'); } catch { return; }
  const warn = () => {
    if ($('twowin')) return;
    const b = h('div', { id: 'twowin', class: 'wrap' }, h('div', { class: 'msg warn twowin', role: 'status' }, 'בודקת פתוחה גם בחלון או בלשונית אחרת. כדאי לעבוד רק באחד מהם, ולסגור את השני, כדי ששינויים לא יידרסו. ',
      h('button', { class: 'lnk', onclick: () => b.remove() }, 'הבנתי')));
    outlet.before(b);
  };
  ch.onmessage = e => { if (e.data === 'hi') ch.postMessage('here'); if (e.data === 'hi' || e.data === 'here') warn(); };
  ch.postMessage('hi');
}
