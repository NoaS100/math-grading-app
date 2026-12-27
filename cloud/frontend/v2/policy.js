// "איך אני בודקת" (cloud/design/concepts/rules.html, approved 27.12): how Claude grades in her name, by topic.
// Pencil and ink, as on the papers: Claude's suggestions are pencil, her rules ink. A suggestion opens one at a time, with the
// crops it comes from; a rule in her words goes through "how Claude understood it" and "what it will change" before it is saved.
import { api } from './api.js';
import { h, toast, errText, pageBitmap, count, dialog } from './dom.js';

const enc = encodeURIComponent;
const KIND = { mine: null, exam: 'רק במבחן', skill: 'מהסקיל', suggestion: 'הצעה' };
const nav = on => { const n = h('nav', { class: 'qs mode', 'aria-label': 'בודקת' }, h('a', { href: '#/', class: on === 'exams' ? 'on' : null }, 'המבחנים שלי'), h('a', { href: '#/students', class: on === 'students' ? 'on' : null }, 'התלמידים'), h('a', { href: '#/rules', class: on === 'rules' ? 'on' : null }, 'איך אני בודקת'), h('a', { href: '#/settings', class: on === 'settings' ? 'on' : null }, 'הגדרות'));
  requestAnimationFrame(() => n.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));   // on the phone the menu scrolls: the page she is on stays in view
  return n; };
export const topNav = nav;
const bar = crumb => h('header', { class: 'bar' }, h('span', { class: 'logo' }, 'בודקת ', h('i', {}, '✓')), h('span', { class: 'crumb' }, crumb), nav('rules'));
const go = (...p) => { const t = '#/rules' + (p.length ? '/' + p.map(enc).join('/') : ''); if (location.hash === t) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = t; };

function shell(root, main, side, phase) {
  root.replaceChildren(h('div', { class: 'app' }, bar(h('b', {}, 'איך אני בודקת')), h('aside', { class: 'tools closed', 'aria-label': 'כלים' }, h('button', { disabled: true, title: 'אין כאן כלים' }, 'כלים')), main, side));
}
const toc = (p, now) => h('aside', { class: 'side' }, h('h2', {}, 'הנושאים'),
  h('ol', { class: 'toc' }, p.topics.map(t => { const n = t.rules.filter(r => r.kind !== 'suggestion').length, s = t.rules.filter(r => r.kind === 'suggestion').length;
    return h('li', { class: t.topic === now ? 'now' : null }, h('a', { href: `#/rules#t-${enc(t.topic)}`, onclick: ev => { ev.preventDefault(); document.getElementById('t-' + t.topic)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, t.topic),
      h('small', {}, count(n, 'כלל אחד', 'כללים'), s ? [' · ', h('span', { class: 'dot' }, '●'), ' הצעה'] : null)); })),
  h('p', { class: 'outside' }, 'כל מבחן נבדק לפי הדף הזה. הכללים הקבועים באים מהסקיל שלך.'));

export async function policyPage(root, sub, id) {
  const p = await api.policy();
  const all = p.topics.flatMap(t => t.rules.map(r => ({ ...r, topic: t.topic })));
  if (sub === 's') { const s = all.find(r => r.kind === 'suggestion' && r.id === id); if (s) return suggestionView(root, p, s, all.filter(r => r.kind === 'suggestion')); return go(); }
  if (sub === 'new') return draftView(root, p);
  // the page: the policy, by topic
  const sug = all.filter(r => r.kind === 'suggestion');
  const row = r => {
    const off = r.on === false;
    const acts = r.kind === 'suggestion' ? [h('a', { class: 'ink btnlink small', href: `#/rules/s/${enc(r.id)}` }, 'לראות')]
      : r.kind === 'mine' ? [h('button', { onclick: () => editRule(r) }, 'לשנות'), h('button', { onclick: async () => { try { await api.patchRule(r.id, { on: off }); toast(off ? 'הכלל פעיל שוב.' : 'הכלל הושבת.'); go(); } catch (e) { toast(errText(e)); } } }, off ? 'להפעיל' : 'להשבית')]
      : r.kind === 'exam' ? [h('a', { class: 'btnlink', href: `#/e/${enc(r.scope)}` }, 'למבחן')] : [];
    const scope = r.kind === 'suggestion' ? h('span', { class: 'scope pen' }, 'הצעה') : r.scope && r.scope !== 'all' ? h('span', { class: 'scope one' }, `רק ב${r.scopeName || 'מבחן אחד'}`) : r.kind === 'skill' ? null : h('span', { class: 'scope' }, 'כל המבחנים');
    const src = r.kind === 'suggestion' ? `ממה שעשית אצל ${r.students} תלמידים: ${r.where.join('; ')}` : r.kind === 'skill' ? 'מהסקיל שלך' : r.kind === 'exam' ? 'החלטה במבחן'
      : [r.from || 'נכתב בבודקת', r.created ? `מ־${new Date(r.created).toLocaleDateString('he-IL')}` : '', r.since ? `${count(r.since, 'מבחן אחד נבדק', 'מבחנים נבדקו')} מאז` : ''].filter(Boolean).join(' · ');
    return h('div', { class: `rule${r.kind === 'suggestion' ? ' pencil' : ''}${off ? ' off' : ''}${r.kind === 'skill' ? ' std' : ''}` }, h('p', {}, r.text, scope), h('span', { class: 'src' }, off ? 'מושבת · ' + src : src), acts.length ? h('div', { class: 'acts' }, acts) : null);
  };
  const topics = p.topics.map(t => {
    const mine = t.rules.filter(r => r.kind !== 'skill'), std = t.rules.filter(r => r.kind === 'skill');
    return h('section', { class: 'topic', id: 't-' + t.topic }, h('h2', {}, t.topic), mine.map(row),
      std.length ? h('details', { class: 'std' }, h('summary', {}, `${count(std.length, 'כלל קבוע אחד', 'כללים קבועים')} מהסקיל`), std.map(row)) : null);
  });
  const ta = h('textarea', { rows: 2, id: 'myrule', placeholder: 'למשל: בגאומטריה, הוכחה בלי נימוק לשלב אחד: מורידים 3%', 'aria-label': 'כלל במילים שלך' });
  const draft = h('button', { class: 'ink', onclick: () => { if (!ta.value.trim()) { ta.focus(); return; } sessionStorage.setItem('bodeket.draft', ta.value.trim()); go('new'); } }, 'לנסח ולמקם');
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'on' }, `איך אני בודקת · ${count(p.counts.mine, 'כלל אחד שלך', 'כללים שלך')}`),
      h('span', { class: sug.length ? null : 'dn' }, sug.length ? count(sug.length, 'הצעה אחת מחכה', 'הצעות מחכות') : '✓ אין הצעות'))),
    h('div', { class: 'what' }, h('h1', {}, 'איך אני בודקת'), h('p', { class: 'sub' }, 'ככה נבדק בשמך כל מבחן. הכללים באים ממה שעשית: תיקון, החלטה, הערה. מה שבעיפרון הוא הצעה, ונכנס רק כשתאשרי.')),
    sug.length ? h('div', { class: 'decide', style: 'position:static' }, h('div', { class: 'go' }, h('a', { class: 'ink btnlink', href: `#/rules/s/${enc(sug[0].id)}` }, `לעבור על ${count(sug.length, 'ההצעה', `${sug.length} ההצעות`)} ←`), h('span', { class: 'note' }, 'אחת בכל פעם, עם המבחנים שממנה באה.'))) : null,
    h('div', { class: 'pol' }, topics, h('section', { class: 'mine' }, h('b', {}, 'להוסיף כלל במילים שלך'), ta, h('div', { class: 'go' }, draft, h('span', { class: 'note' }, 'לפני שזה נשמר: איך הכלל הובן, ועל אילו מבחנים הוא ישפיע.')))));
  shell(root, main, toc(p, null));
  if (sessionStorage.getItem('bodeket.draft')) ta.value = sessionStorage.getItem('bodeket.draft');
}

function editRule(r) {
  const ta = h('textarea', { rows: 3, maxlength: 2000, 'aria-label': 'הכלל' }); ta.value = r.text;
  dialog('לשנות את הכלל', [h('p', {}, 'מבחנים שייבדקו מעכשיו ייבדקו לפי הנוסח החדש.'), ta], [
    { label: 'לשמור', primary: true, run: async () => { if (!ta.value.trim()) { toast('הכלל ריק.'); return false; } await api.patchRule(r.id, { text: ta.value.trim() }); toast('נשמר.'); go(); } },
    { label: 'למחוק את הכלל', run: async () => { await api.delRule(r.id); toast('הכלל נמחק.'); go(); } }, { label: 'ביטול' }]);
}

/* a suggestion, one at a time, with the crops it comes from */
function suggestionView(root, p, s, list) {
  const k = list.findIndex(x => x.id === s.id);
  let scope = 'all';
  const crop = m => { const c = h('canvas', { role: 'img', 'aria-label': `${m.name}, שאלה ${m.q}` });
    if (m.page && m.box) pageBitmap(m.eid, m.sid, m.page, m.rotate || 0).then(bm => { const kk = bm.width / 1000, [x0, y0, x1, y1] = m.box;
      const sx = Math.max(0, (x0 - 120) * kk), sy = Math.max(0, (y0 - 60) * kk), sw = Math.min(bm.width - sx, (x1 - x0 + 240) * kk), sh = Math.min(bm.height - sy, (y1 - y0 + 120) * kk);
      c.width = 600; c.height = Math.max(40, Math.round(sh * 600 / sw)); c.getContext('2d').drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height); }).catch(() => {});
    return c; };
  const ev = h('div', { class: 'ev' }, s.evidence.map(m => h('div', { class: 'crop' }, h('div', { class: 'ch' }, h('b', {}, m.name), h('span', {}, `שאלה ${m.q}${m.page ? ` · דף ${m.page}` : ''}`)), crop(m),
    h('div', { class: 'before' }, h('span', {}, 'נבדק:'), h('s', {}, `−${s.from}%`), h('span', {}, 'את:'), h('b', {}, `−${s.amount}%`)))));
  const scopes = h('div', { class: 'amount', role: 'group', 'aria-label': 'על מה זה חל' });
  const exams = [...new Set(s.evidence.map(m => m.eid))];
  const drawScopes = () => scopes.replaceChildren(h('button', { class: scope === 'all' ? 'on' : null, onclick: () => { scope = 'all'; drawScopes(); } }, 'כל המבחנים'),
    exams.length === 1 ? h('button', { class: scope === exams[0] ? 'on' : null, onclick: () => { scope = exams[0]; drawScopes(); } }, 'רק במבחן הזה') : null);
  drawScopes();
  const next = () => { const n = list[k + 1]; if (n) go('s', n.id); else go(); };
  const accept = async () => { try { const r = await api.acceptSuggestion(s.id, { scope }); const a = r.applied || {};
    toast(`נשמר ב„איך אני בודקת”.${a.update ? ` ${count(a.update, 'מבחן אחד מתעדכן', 'מבחנים מתעדכנים')}.` : ''}${a.propose ? ` ${count(a.propose, 'הצעה אחת תחכה', 'הצעות יחכו')} לך.` : ''}`); next(); } catch (e) { toast(errText(e)); } };
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('a', { class: 'dn', href: '#/rules' }, '✓ איך אני בודקת'), h('span', { class: 'on' }, `הצעה ${k + 1} מתוך ${list.length}`)), h('span', {}, s.topic)),
    h('div', { class: 'what' }, h('h1', {}, s.text), h('p', { class: 'sub' }, `אצל ${s.students} תלמידים ירדו ${s.from}%, ואת שינית ל־${s.amount}%. אם תאשרי, מעכשיו ייבדק כך.`)),
    ev, h('div', { class: 'decide' }, h('span', { class: 'q' }, 'לשמור את זה ככלל?'), scopes,
      h('div', { class: 'go' }, h('button', { class: 'ink', onclick: accept }, 'כן, ככה אני בודקת'),
        h('button', { class: 'ghost keep', onclick: async () => { try { await api.dismissSuggestion(s.id); toast('בסדר, זה היה רק שם.'); next(); } catch (e) { toast(errText(e)); } } }, 'לא, זה היה רק כאן'),
        h('span', { class: 'note' }, 'מבחנים שעוד לא פתחת יתעדכנו. מה שכבר פתחת או אישרת יחכה לך כהצעה.'))));
  shell(root, main, toc(p, s.topic));
}

/* a rule in her words: how Claude understood it, where it goes, what it will change, before it is saved */
async function draftView(root, p) {
  const words = sessionStorage.getItem('bodeket.draft') || '';
  if (!words) return go();
  const main = h('main', {}, h('div', { class: 'where' }, h('span', { class: 'phase' }, h('span', { class: 'dn' }, '✓ כתבת'), h('span', { class: 'on' }, 'כך הובן'), h('span', {}, 'נשמר'))),
    h('div', { class: 'what' }, h('h1', {}, 'קוראים את הכלל שלך…')));
  shell(root, main, toc(p, null));
  let d; try { d = await api.draftRule(words); } catch (e) { main.append(h('p', { class: 'err' }, errText(e))); return; }
  let answer = d.options?.[0] || null, scope = 'all';
  const ta = h('textarea', { rows: 2, maxlength: 2000, 'aria-label': 'הנוסח' }); ta.value = d.text;
  const opts = d.question ? h('div', { class: 'amount', role: 'group', 'aria-label': d.question }) : null;
  const drawOpts = () => opts?.replaceChildren(...d.options.map(o => h('button', { class: o === answer ? 'on' : null, onclick: () => { answer = o; drawOpts(); } }, o)));
  drawOpts();
  const im = d.impact || { update: 0, propose: 0, none: 0 };
  const save = async () => {
    const text = ta.value.trim() + (d.question && answer ? ` (${answer})` : '');
    try { const r = await api.addRuleFull({ text, topic: d.topic, scope, from: 'נכתב במילים שלך', apply: true }); sessionStorage.removeItem('bodeket.draft');
      const a = r.applied || {}; toast(`נשמר בנושא ${d.topic}.${a.update ? ` ${count(a.update, 'מבחן אחד מתעדכן', 'מבחנים מתעדכנים')}.` : ''}${a.propose ? ` ${count(a.propose, 'הצעה אחת תחכה', 'הצעות יחכו')} לך.` : ''}`); go(); }
    catch (e) { toast(errText(e)); }
  };
  main.replaceChildren(main.firstChild, h('div', { class: 'what' }, h('h1', {}, 'כך הובן הכלל שלך'), h('p', { class: 'sub' }, 'לפני שזה נשמר: הנוסח, הנושא, ועל מה זה ישפיע.')),
    h('div', { class: 'read' }, h('b', {}, 'כתבת'), h('span', {}, d.words), h('b', {}, `ייבדק כך · נושא: ${d.topic}`), ta, d.question ? [h('b', {}, 'שאלה אחת אלייך'), h('span', {}, d.question)] : null),
    opts, h('div', { class: 'impact' }, h('div', {}, h('b', {}, String(im.update)), h('span', {}, 'מבחנים שעוד לא פתחת יתעדכנו')), h('div', {}, h('b', {}, String(im.propose)), h('span', {}, 'מבחנים שפתחת או אישרת: הצעה תחכה לך')), h('div', {}, h('b', {}, String(im.none)), h('span', {}, 'מבחנים שזה לא נוגע בהם'))),
    h('div', { class: 'decide' }, h('div', { class: 'go' }, h('button', { class: 'ink', onclick: save }, 'לשמור את הכלל'),
      h('button', { class: 'ghost keep', onclick: () => go() }, 'חזרה, בלי לשמור'), h('span', { class: 'note' }, `הכלל נכנס לנושא ${d.topic}, לכל המבחנים.`))));
}
