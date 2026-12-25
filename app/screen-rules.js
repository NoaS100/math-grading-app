/* בודקת: screen: my rules, and rules Claude suggests. */
'use strict';
/* ------------------------------------------------------------ screen: my rules */
async function addRule(text, from) { const id = newId(); await put(path('rules', id), { id, text, from: from || '', on: true, created: Date.now() }); }
/* her skill file → its Part A (the grading rules). Takes SKILL.md, or the skill's .zip / .skill */
async function skillRules(file) {
  let text = '';
  if (/\.(zip|skill)$/i.test(file.name)) {
    const zip = await JSZip.loadAsync(file);
    const md = Object.values(zip.files).find(f => /(^|\/)SKILL\.md$/i.test(f.name));
    const ref = Object.values(zip.files).find(f => /grading-rules\.md$/i.test(f.name));
    text = md ? await md.async('string') : '';
    if (!/^# Part A/m.test(text) && ref) return await ref.async('string');
  } else text = await file.text();
  const m = text.match(/^# Part A[\s\S]*?(?=^# Part [B-Z]\b|(?![\s\S]))/m);
  if (m && m[0].length > 2000) return m[0].trim() + '\n';
  throw { message: 'לא מצאתי בקובץ את הכללים (החלק „Part A”). צריך לבחור את קובץ הסקיל math-exam-grading: SKILL.md, או קובץ ה־zip שלו.' };
}
/* The whole skill file, up to date, for her to download and upload to Claude. Built from בודקת's copy of the skill
 * (skill.md): its Part A becomes the rules בודקת grades by now, and her own rules from בודקת are placed by Claude in
 * the right section of Part A, with a line in "The rules in brief" (the skill's own "Updating this skill"). */
const SKILL_PART_A = /^# Part A[\s\S]*?(?=^# Part [B-Z]\b)/m;
async function buildSkill(mine, onTick) {
  const base = await fetch('skill.md').then(r => r.ok ? r.text() : Promise.reject({ message: 'לא מצאתי את קובץ הסקיל של בודקת.' }));
  if (!SKILL_PART_A.test(base)) throw { message: 'קובץ הסקיל של בודקת לא במבנה הצפוי.' };
  let partA = (A.rules || '').trim() + '\n\n';
  const briefs = [], placed = [];
  if (mine.length) {
    const out = await ask(`You keep a math teacher's grading skill up to date. Below is Part A of the skill (her grading rules,
grouped in "## A…" sections, each rule a "### <id>. <title>" block in English with the reason and the case; her own Hebrew
words are quoted). After it: rules she set in her grading app. For each app rule decide:
- it is already covered by a rule in Part A (same meaning) → {"n": <its number>, "covered": "<the exact ### line that covers it>"}
- otherwise → {"n": <its number>, "section": "<the exact ## line of the section it belongs in>",
  "md": "### <new id in that section's scheme, not used yet>. <short title>\n<the rule in the same style as its neighbours:
  what to do, how much to deduct if anything, the reason, and the case if the app rule gives one>",
  "brief": "- <one or two lines for the skill's 'The rules in brief' list>"}
Never change or drop anything in Part A. Never put a student's name in the skill. Reply with JSON only:
{"items": [ ... one per app rule ... ]}

<part_a>
${partA}</part_a>

<app_rules>
${mine.map((r, i) => `${i + 1}. ${r.text}${r.from ? ` (from: ${r.from})` : ''}`).join('\n')}
</app_rules>`, undefined, undefined, onTick, { job: 'skill', eid: null });
    const lines = partA.split('\n');
    for (const it of out.items || []) {
      const r = mine[(+it.n || 0) - 1]; if (!r) continue;
      if (it.covered) { placed.push(r); continue; }
      const md = String(it.md || '').trim(); if (!/^### /.test(md)) continue;
      let at = lines.findIndex(l => l.trim() === String(it.section || '').trim());
      if (at < 0) { at = lines.length; lines.push('## Rules added in בודקת'); }
      let end = at + 1; while (end < lines.length && !/^## /.test(lines[end])) end++;
      while (end > at + 1 && !lines[end - 1].trim()) end--;
      lines.splice(end, 0, '', ...md.split('\n'));
      if (it.brief) briefs.push(String(it.brief).trim().replace(/^(?!- )/, '- '));
      placed.push(r);
    }
    partA = lines.join('\n').trim() + '\n\n';
  }
  let full = base.replace(SKILL_PART_A, partA);
  if (briefs.length) full = full.replace(/(^## The rules in brief\n[\s\S]*?)(\n+)(?=^## )/m, (m, body, gap) => body.replace(/\s*$/, '') + '\n' + briefs.join('\n') + gap);
  return { full, partA: partA.trim() + '\n', placed };
}
const ruleTitles = t => (t || '').split('\n').filter(l => /^### /.test(l)).map(l => l.slice(4).trim());
function copyText(text, okMsg, out) {
  const show = () => { const ta = h('textarea', { class: 'copy', readonly: true }, text); set(out, h('p', {}, `סמני את הטקסט והעתיקי (${KEY}C):`), ta); ta.select(); };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(okMsg), show); else show();
}

/* ---------------- rules Claude suggests from how she corrected the grading ---------------- */
// What she did by hand (comments to Claude, decisions, marks she changed) often hides a rule she would want
// every time. After an exam is fully approved Claude looks at that, once, and suggests rules; she decides.
async function correctionsOf(eids) {
  const out = [];
  for (const ex of await examList().catch(soft([]))) {
    if (eids && !eids.includes(ex.id)) continue;
    for (const s of await list(path('exams', ex.id, 'students')).catch(soft([]))) {
      for (const f of s.feedback || []) out.push({ type: 'comment', q: f.q, her_words: f.comment, about_decision: f.decision || undefined, as_a_rule: f.rule || undefined });
      for (const r of Object.values(s.results || {})) {
        if (!r?.parts) continue;
        for (const d of r.pending || []) if (d.chosen != null && d.by === 'her') out.push({ type: 'decision', q: r.q, part: d.part, question: d.text, options: (d.options || []).map(o => o.label), she_chose: d.options?.[d.chosen]?.label });
        for (const m of r.marks || []) if (m.edited) out.push({ type: 'changed mark', q: r.q, part: m.part, kind: m.kind, amount: m.amount, fix: m.fix || undefined,
          step: r.parts.find(p => p.part === m.part)?.steps?.[m.step ?? 0]?.name });
      }
    }
  }
  return out.slice(-160);
}
async function suggestRules(eids, quiet) {
  if (!A.sample) throw { code: 'no_sample' };
  const data = await correctionsOf(eids);
  if (!data.length) return 0;
  const sg = (await getDoc(path('settings', 'suggest'))) || { items: [], dismissed: [] };
  const mine = (await list(path('rules')).catch(soft([]))).map(r => r.text);
  const out = await ask(`You help a high-school math teacher in Israel keep her grading rules up to date.
Below are the corrections she made by hand while reviewing exams Claude graded: her comments to Claude, the decisions she chose, and marks she changed.
Find GENERAL rules hiding in them: something she would want applied the same way on every paper (how much to deduct for a kind of mistake, when to give partial credit, what not to deduct for).
- Only rules supported by what she did. Each item below is ONE thing she did on ONE paper: never say she did
  something more often than the items show, never describe a decision she did not make, and quote her choice
  exactly as "she_chose" says.
- Her comments to Claude ("her_words") are the strongest source: a comment that states a general way of grading is a
  rule even if she wrote it once ("as_a_rule" is how it reads as a rule).
- Decisions she chose and marks she changed count as rules only when they show a general pattern.
- Not rules already covered by her current rules below, and not ones she already turned down.
- Write each rule as one clear Hebrew sentence she could have written herself, plus a short Hebrew "why" that says which corrections it comes from.
- If nothing general is there, return an empty list. At most 5.
Answer only JSON: {"rules": [{"text": "...", "why": "...", "count": how many corrections support it}]}

HER CURRENT RULES (from the skill, titles only):
${ruleTitles(A.rules).join('\n')}
HER RULES IN THE APP:
${mine.join('\n') || '(none)'}
SHE ALREADY TURNED DOWN:
${(sg.dismissed || []).join('\n') || '(none)'}
ALREADY SUGGESTED AND WAITING FOR HER (do not suggest these again, not even reworded):
${(sg.items || []).map(x => x.text).join('\n') || '(none)'}

SUGGEST RULES FROM HER CORRECTIONS:
${JSON.stringify(data)}`, undefined, undefined, undefined, { job: 'rules', eid: null });
  const have = new Set([...(sg.items || []).map(x => x.text), ...mine, ...(sg.dismissed || [])]);
  const add = (out?.rules || []).filter(x => x?.text && !have.has(x.text)).slice(0, 5)
    .map(x => ({ id: newId(), text: String(x.text), why: String(x.why || ''), count: +x.count || 0, from: eids?.length === 1 ? eids[0] : '', at: Date.now() }));
  sg.items = [...(sg.items || []), ...add];
  await put(path('settings', 'suggest'), sg);
  ruleBadge();
  return add.length;
}
async function ruleBadge() {
  const n = ((await getDoc(path('settings', 'suggest')).catch(soft(null)))?.items || []).length;
  const a = document.querySelector('nav a[data-n="rules"]'); if (!a) return;
  a.querySelector('.badge')?.remove();
  if (n) a.append(h('span', { class: 'badge', title: n === 1 ? 'הצעה אחת לכלל חדש' : `${n} הצעות לכללים חדשים` }, String(n)));
}
// once an exam is fully approved, look for rules in it (in the background, once per exam)
async function learnFrom(ex) {
  if (ex.learned || !A.sample || R.running) return;
  ex.learned = true; await patch(path('exams', ex.id), { learned: true });
  try { const n = await suggestRules([ex.id], true); if (n) toast(n === 1 ? 'מהבדיקה הזו Claude הציע כלל חדש. הוא מחכה לך ב„הכללים שלי”.' : `מהבדיקה הזו Claude הציע ${n} כללים חדשים. הם מחכים לך ב„הכללים שלי”.`); }
  catch (e) { console.error(e); await patch(path('exams', ex.id), { learned: false }); }
}

async function vRules() {
  const main = VIEW;
  const listBox = h('div', { class: 'rules' }), sugBox = h('div'), msg = h('div');
  const mineAll = async () => (await list(path('rules'))).sort((a, b) => (a.created || 0) - (b.created || 0));
  async function draw() {
    const rs = await mineAll();
    set(listBox, rs.length ? rs.map(r => {
      const off = r.on === false;
      const txt = h('p', {}, r.text);
      const edit = () => {
        const ta = h('textarea', { 'aria-label': 'עריכת הכלל', rows: 3 }, r.text);
        set(card, ta, h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async () => { const t = ta.value.trim(); if (t) await patch(path('rules', r.id), { text: t }); draw(); } }, 'שמירה'),
          h('button', { class: 'lnk', onclick: draw }, 'ביטול')));
        ta.focus();
      };
      const card = h('div', { class: 'rule' + (off ? ' off' : '') },
        txt,
        h('div', { class: 'why' }, [r.from ? 'מתוך: ' + r.from : '', off ? (r.inSkill ? 'מושבת כאן כי הוא כבר בסקיל' : r.oldMath ? 'מושבת: הוחלף בכלל אחד על כתיבת נוסחאות' : 'מושבת: Claude לא משתמש בו') : ''].filter(Boolean).join(' · ')),
        h('div', { class: 'row racts' },
          h('label', { class: 'switch', title: off ? 'להפעיל' : 'להשבית' }, h('input', { type: 'checkbox', checked: !off, 'aria-label': 'הכלל פעיל', onchange: async e => { await patch(path('rules', r.id), { on: e.target.checked }); draw(); } }), h('span', {}, off ? 'מושבת' : 'פעיל')),
          h('button', { class: 'lnk', onclick: edit }, 'עריכה'),
          sure('מחיקה', async () => { await del(path('rules', r.id)); draw(); })));
      return card;
    }) : h('p', { class: 'empty' }, 'עוד אין כאן כללים משלך. הם נוספים כשאת כותבת כאן כלל, כשאת מאשרת הצעה של Claude, או כשאת עונה „על כל המבחנים” אחרי הערה על מבחן.'));
    await drawSug();
    drawSync(rs);
  }
  async function drawSug() {
    const sg = (await getDoc(path('settings', 'suggest'))) || { items: [], dismissed: [] };
    const items = sg.items || [];
    const decide = async (it, keep, text) => {
      if (keep) await addRule(text || it.text, 'הצעה של Claude מהבדיקות');
      const s2 = (await getDoc(path('settings', 'suggest'))) || { items: [], dismissed: [] };
      s2.items = (s2.items || []).filter(x => x.id !== it.id);
      if (!keep) s2.dismissed = [...(s2.dismissed || []), it.text].slice(-80);
      await put(path('settings', 'suggest'), s2); ruleBadge(); toast(keep ? '✓ נוסף לכללים שלך' : 'ההצעה הוסרה'); draw();
    };
    set(sugBox, h('div', { class: 'box sug' },
      h('h3', {}, 'Claude למד מהתיקונים שלך'),
      h('p', { class: 'small' }, 'כשמסיימים לאשר את כל התלמידים של מבחן (למשל כל הכיתה במתכונת 571), Claude עובר על מה שתיקנת ביד, על ההחלטות ועל ההערות שכתבת לו, ומציע כללים, כדי שבפעם הבאה יבדוק כך מההתחלה. שום כלל לא נוסף בלי שתאשרי.'),
      items.length ? items.map(it => {
        const ta = h('textarea', { rows: 2, 'aria-label': 'נוסח הכלל' }, it.text);
        return h('div', { class: 'sitem' }, ta, it.why ? h('p', { class: 'small' }, 'למה: ' + it.why) : null,
          h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => decide(it, true, ta.value.trim()) }, 'להוסיף לכללים שלי'),
            h('button', { class: 'btn sec', onclick: () => decide(it, false) }, 'לא צריך')));
      }) : h('p', {}, 'אין עכשיו הצעות חדשות.'),
      h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: async ev => {
        const b = ev.currentTarget; b.disabled = true; set(msg, h('p', {}, h('span', { class: 'spin' }), ' Claude עובר על התיקונים שלך בכל המבחנים…'));
        try { const n = await suggestRules(null); set(msg, h('p', { class: 'ok' }, n ? (n === 1 ? '✓ נמצאה הצעה אחת.' : `✓ נמצאו ${n} הצעות.`) : 'לא נמצאו כללים חדשים. אפשר לנסות שוב אחרי עוד בדיקות.')); }
        catch (e) { console.error(e); set(msg, h('div', { class: 'msg err' }, errText(e))); }
        b.disabled = false; drawSug();
      } }, 'לחפש עכשיו בכל המבחנים')), msg));
  }

  /* the skill ⇄ the app */
  const syncBox = h('div'), skillOut = h('div'), copyOut = h('div'), dlOut = h('div');
  const getSkill = async ev => {
    const b = ev.currentTarget; b.disabled = true;
    const mine = A.sample ? (await list(path('rules'))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0)) : [];
    set(dlOut, h('p', { class: 'small' }, h('span', { class: 'spin' }), mine.length ? ' Claude מכניס את הכללים שלך לסקיל…' : ' מכין את הקובץ…'));
    try {
      const { full, partA, placed } = await buildSkill(mine, n => set(dlOut, h('p', { class: 'small' }, h('span', { class: 'spin' }), ` Claude מכניס את הכללים שלך לסקיל… עברו ${secs(n)}`)));
      const zip = new JSZip(); zip.file('math-exam-grading/SKILL.md', full);
      await saveFile('math-exam-grading.zip', await zip.generateAsync({ type: 'blob' }));
      if (placed.length) {   // they are in the skill now: בודקת grades by it, and does not add them twice
        const doc = { text: partA, name: 'הסקיל המעודכן מבודקת', at: Date.now() };
        await put(path('settings', 'skill'), doc); A.skill = doc; pickRules();
        for (const r of placed) await patch(path('rules', r.id), { on: false, inSkill: true });
      }
      set(dlOut, h('div', { class: 'msg' }, h('p', {}, h('b', {}, '✓ הקובץ ירד: math-exam-grading.zip.'), placed.length ? ` ${placed.length === 1 ? 'הכלל שלך נכנס' : `${placed.length} הכללים שלך נכנסו`} לסקיל.` : ''),
        h('p', { class: 'small' }, 'עכשיו מעלים אותו ל־Claude: בהגדרות, בחלק של הסקילים, מחליפים את הסקיל math-exam-grading בקובץ הזה.')));
      if (placed.length) setTimeout(() => main.isConnected && route(), 2500);
    } catch (e) { console.error(e); set(dlOut, h('div', { class: 'msg err' }, e?.code ? errText(e) : (e?.message || 'לא הצלחתי להכין את הקובץ.'))); }
    b.disabled = false;
  };
  const skillIn = h('input', { type: 'file', accept: '.md,.zip,.skill,.txt', style: 'display:none', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const text = await skillRules(f), before = new Set(ruleTitles(A.rules)), now = ruleTitles(text), added = now.filter(t => !before.has(t));
      const doc = { text, name: f.name, at: Date.now() };
      await put(path('settings', 'skill'), doc); A.skill = doc; pickRules();
      const mine = (await list(path('rules'))).filter(r => r.on !== false);
      set(skillOut, h('div', { class: 'msg' }, h('p', {}, h('b', {}, `✓ הכללים עודכנו מהסקיל: ${now.length} כללים.`), ' מבחנים שייבדקו מעכשיו ייבדקו לפיהם.'),
        added.length ? h('div', {}, h('p', {}, 'כללים חדשים:'), h('ul', {}, added.map(t => h('li', {}, t)))) : h('p', { class: 'small' }, 'אין כותרות כללים חדשות. ייתכן ששונו כללים קיימים.'),
        mine.length ? h('div', { class: 'ask' }, h('p', {}, mine.length === 1 ? 'יש כאן כלל אחד שהוספת בבודקת. הוא כבר נכנס לסקיל הזה?' : `יש כאן ${mine.length} כללים שהוספת בבודקת. הם כבר נכנסו לסקיל הזה?`),
          h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async ev => { for (const r of mine) await patch(path('rules', r.id), { on: false, inSkill: true }); set(ev.target.closest('.ask'), '✓ הושבתו כאן, כי הם כבר בסקיל. אפשר להפעיל אותם שוב מתי שרוצים.'); draw(); } }, 'כן, להשבית כאן'),
            h('button', { class: 'lnk', onclick: ev => ev.target.closest('.ask').remove() }, 'לא, להשאיר'))) : null));
      draw();
    } catch (err) { console.error(err); set(skillOut, h('div', { class: 'msg err' }, err?.message || 'לא הצלחתי לקרוא את הקובץ.')); }
  } });
  const toSkill = async () => {
    const mine = (await list(path('rules'))).filter(r => r.on !== false).sort((a, b) => (a.created || 0) - (b.created || 0));
    if (!mine.length) { toast('אין כללים פעילים להעביר.'); return; }
    copyText(`אלה כללי בדיקה שקבעתי באפליקציה בודקת. תוסיף אותם לחלק A של הסקיל math-exam-grading, כל אחד במקום המתאים עם הסיבה והמקרה, לפי ההוראות בסעיף "Updating this skill". אחר כך תן לי את קובץ הסקיל המעודכן כולו, כדי שאשמור אותו.\n\n`
      + mine.map((r, i) => `${i + 1}. ${r.text}`).join('\n'), '✓ הועתק. עכשיו מדביקים בשיחה חדשה עם Claude.', copyOut);
  };
  function drawSync(rs) {
    const active = rs.filter(r => r.on !== false).length;
    const since = A.rulesFrom === 'skill' ? `עודכנו מהקובץ ${A.skill.name} ב־${new Date(A.skill.at).toLocaleDateString('he-IL')}`
      : A.skill ? `הגרסה של בודקת מ־${new Date(A.bundledAt).toLocaleDateString('he-IL')}, חדשה יותר מהקובץ שהעלית ב־${new Date(A.skill.at).toLocaleDateString('he-IL')}` : 'הגרסה שהגיעה עם בודקת';
    set(syncBox, h('details', { class: 'box sync', open: !!skillOut.childNodes.length || !!copyOut.childNodes.length },
      h('summary', {}, h('b', {}, 'הסקיל ובודקת'), h('span', { class: 'small' }, ` · ${ruleTitles(A.rules).length} כללים מהסקיל · ${since}`)),
      h('p', {}, 'הסקיל הוא הקובץ שבו Claude שומר את כללי הבדיקה שלך, גם כשבודקים בשיחה רגילה. כדי ששני המקומות יהיו זהים:'),
      h('div', { class: 'syncsteps' },
        h('div', {}, h('h4', {}, 'הסקיל השתנה? (למשל אחרי בדיקה בשיחה עם Claude)'), h('p', { class: 'small' }, 'בוחרים את קובץ הסקיל המעודכן, ובודקת לוקחת ממנו את הכללים.'),
          h('button', { class: 'btn', onclick: () => skillIn.click() }, 'לבחור את קובץ הסקיל'), skillIn, skillOut),
        h('div', {}, h('h4', {}, 'להוריד את הסקיל המעודכן'),
          h('p', { class: 'small' }, active ? `קובץ הסקיל המלא, עם הכללים של בודקת ועם ${active === 1 ? 'הכלל שהוספת כאן' : `${active} הכללים שהוספת כאן`}: Claude מכניס כל כלל למקום שלו. אחר כך מעלים את הקובץ ל־Claude, בהגדרות, בחלק של הסקילים, במקום הסקיל הקודם.` : 'קובץ הסקיל המלא, עם הכללים שבודקת בודקת לפיהם עכשיו. מעלים אותו ל־Claude, בהגדרות, בחלק של הסקילים, במקום הסקיל הקודם.'),
          h('button', { class: 'btn', onclick: getSkill }, 'להוריד את הסקיל המעודכן'), dlOut,
          h('p', { class: 'small' }, h('button', { class: 'lnk small', disabled: !active, onclick: toSkill }, 'או להעתיק את הכללים שלי ולהדביק בשיחה עם Claude')), copyOut)),
      h('details', { style: 'margin-top:16px' }, h('summary', {}, 'להציג את כל הכללים מהסקיל'), h('pre', { class: 'rules' }, A.rules))));
  }
  /* every rule in one place: also the ones she kept for one exam only ("רק למבחן הזה") */
  const examBox = h('div');
  async function drawExamRules() {
    const exs = (await examList().catch(soft([]))).filter(e => (e.notes || []).length).sort((a, b) => (b.created || 0) - (a.created || 0));
    set(examBox, exs.length ? [h('h2', { style: 'margin:28px 0 6px' }, 'כללים למבחן אחד'),
      h('p', { class: 'small' }, 'כללים ששמרת „רק למבחן הזה”. הם חלים רק על המבחן שלהם.'),
      exs.map(e => h('div', { class: 'box', style: 'margin-top:10px' }, h('h3', {}, h('a', { href: '#exam-' + e.id }, e.title || 'מבחן')),
        h('ul', { class: 'fixlist' }, e.notes.map((n, i) => h('li', {}, n, ' ', sure('מחיקה', async () => { await patch(path('exams', e.id), { notes: e.notes.filter((_, j) => j !== i) }); drawExamRules(); }))))))] : null);
  }
  const ta = h('textarea', { id: 'newRule', rows: 3, placeholder: 'למשל: על חוסר ביחידות מידה לא מורידים נקודות' });
  set(main,
    h('h1', {}, 'הכללים שלי'),
    h('p', { class: 'lead' }, 'כל מה ש־Claude בודק לפיו, במקום אחד.'),
    h('details', { class: 'box explain' }, h('summary', {}, h('b', {}, 'מה ההבדל בין הסקיל, הכללים שלי ותיקון במחוון?')),
      h('dl', {},
        h('dt', {}, 'הסקיל'), h('dd', {}, 'ההוראות הקבועות של Claude לבדיקת מבחנים, עם כל הכללים שקבעת לאורך הזמן. הוא עובד גם בשיחות רגילות עם Claude, לא רק כאן. חל על כל מבחן.'),
        h('dt', {}, 'הכללים שלי'), h('dd', {}, 'כללים שהוספת כאן ועוד לא נכנסו לסקיל. חלים על כל המבחנים מעכשיו.'),
        h('dt', {}, 'כללים למבחן אחד'), h('dd', {}, 'תיקון או הבהרה במחוון של מבחן מסוים, למשל ניקוד של סעיף או עוד תשובה נכונה. חלים רק על המבחן ההוא.'),
        h('dt', {}, 'ומה עושים בפועל?'), h('dd', {}, 'לא צריך לבחור מראש. במבחן, כשמשהו לא נכון, כותבים ל־Claude ב„משהו לא נכון בשאלה…”. הוא מתקן ושואל על מי זה חל, ושומר במקום הנכון. מבחנים שנבדקו ועוד לא פתחת מתעדכנים לבד, ומבחנים שעוד לא נבדקו נבדקים לפי התיקונים שלך.'))),
    sugBox,
    h('div', { class: 'box', style: 'margin-top:18px' }, h('h3', {}, 'להוסיף כלל במילים שלך'),
      h('p', { class: 'small' }, 'כותבים כמו שהיית מסבירה למורה אחרת. אפשר לכתוב גם מתי זה חל, למשל: „בשאלות חדו״א, על שכחת תחום הגדרה מורידים 2%”.'),
      ta, h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn', onclick: async () => { if (!ta.value.trim()) { ta.focus(); return; } await addRule(ta.value.trim(), 'נכתב ידנית'); ta.value = ''; toast('✓ נוסף'); draw(); } }, 'הוספה'))),
    h('h2', { style: 'margin:28px 0 12px' }, 'הכללים שהוספת'), listBox,
    examBox,
    h('div', { style: 'margin-top:28px' }, syncBox));
  await draw(); drawExamRules();
}

/* a paper with a red tick and a pencil, for empty screens */
function emptyArt() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 160 120'); svg.setAttribute('class', 'emptyart'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<rect x="34" y="10" width="78" height="100" rx="6" fill="#fffefb" stroke="#c9d3e2" stroke-width="2" transform="rotate(-6 73 60)"/>'
    + '<g transform="rotate(-6 73 60)" stroke="#d9e6f5" stroke-width="2"><line x1="44" y1="34" x2="102" y2="34"/><line x1="44" y1="48" x2="102" y2="48"/><line x1="44" y1="62" x2="102" y2="62"/><line x1="44" y1="76" x2="90" y2="76"/></g>'
    + '<path d="M56 60 l10 11 l22 -26" fill="none" stroke="#cf2328" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<g transform="rotate(38 128 70)"><rect x="122" y="34" width="12" height="54" rx="2" fill="#f2c200"/><polygon points="122,88 134,88 128,102" fill="#f3d7a6"/><polygon points="126,97 130,97 128,102" fill="#2a3550"/><rect x="122" y="30" width="12" height="7" rx="2" fill="#e88fa0"/></g>';
  return svg;
}

/* ------------------------------------------------------------ how much Claude worked (for the owner of the app)
 * Estimates: Claude does not tell the page the real numbers (see countUse in core.js). */
async function vUsage() {
  const main = VIEW;
  const [days, exams] = await Promise.all([usageDays(30), list(path('exams')).catch(() => [])]);
  if (!main.isConnected) return;
  const k = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
  const TIER_NAME = { complex: 'החזק (complex)', default: 'הרגיל (default)', quick: 'המהיר (quick)' };
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', { class: 'usetab' },
    h('thead', {}, h('tr', {}, head.map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(x => h('td', {}, x)))))));
  const row = (name, x) => [name, String(x.n) + (x.fail ? ` (${x.fail} נכשלו)` : ''), String(x.images), k(x.inTok), k(x.outTok), k(x.inTok + x.outTok), x.n ? secs(Math.round(x.ms / x.n / 1000)) : ''];
  const HEAD = ['', 'בקשות', 'תמונות', 'טוקנים שנשלחו', 'טוקנים שחזרו', 'סה״כ', 'זמן ממוצע'];
  const byRows = (t, name) => Object.entries(t).sort((a, b) => (b[1].inTok + b[1].outTok) - (a[1].inTok + a[1].outTok)).map(([key, x]) => row(name(key), x));
  const all = sumUse(days, 'tiers'), tot = Object.values(all).reduce((a, x) => { for (const f in x) a[f] = (a[f] || 0) + x[f]; return a; }, { n: 0, fail: 0, inTok: 0, outTok: 0, images: 0, ms: 0 });
  const week = sumUse(days.slice(-7), 'tiers'), wk = Object.values(week).reduce((a, x) => a + x.inTok + x.outTok, 0);
  const papers = Object.fromEntries(await Promise.all(Object.keys(sumUse(days, 'exams')).map(async id => [id, (await list(path('exams', id, 'students')).catch(() => [])).filter(s => s.results).length])));
  const exRows = Object.entries(sumUse(days, 'exams')).sort((a, b) => (b[1].inTok + b[1].outTok) - (a[1].inTok + a[1].outTok)).map(([id, x]) => {
    const ex = exams.find(e => e.id === id), n = papers[id] || 0;
    return [...row(ex?.title || 'מבחן שנמחק', x).slice(0, 6), n ? k(Math.round((x.inTok + x.outTok) / n)) + ` (${n} מבחנים)` : ''];
  });
  set(main,
    h('div', { class: 'crumbs' }, h('a', { href: '#exams' }, 'המבחנים שלי'), ' ‹ ', 'כמה עבד Claude'),
    h('h1', {}, 'כמה עבד Claude'),
    h('p', { class: 'lead' }, `ב־30 הימים האחרונים: ${tot.n} בקשות, בערך ${k(tot.inTok + tot.outTok)} טוקנים. בשבוע האחרון: בערך ${k(wk)}.`),
    h('p', { class: 'small' }, 'אלה הערכות: Claude לא מוסר לדף כמה טוקנים כל בקשה לקחה. הספירה לפי גודל הבקשה והתשובה, ובערך 1,600 טוקנים לכל תמונה של דף. החשיבה של Claude לפני התשובה לא נספרת, אז השימוש האמיתי גבוה יותר. העבודה נעשית על החשבון של Claude שלך, לפי המגבלות של התוכנית, ולא בתשלום לפי טוקן.'),
    tot.n ? [
      h('h2', {}, 'לפי סוג עבודה'), table(HEAD, byRows(sumUse(days, 'jobs'), j => JOB_NAME[j] || j)),
      h('h2', {}, 'לפי מודל'), table(HEAD, byRows(all, t => TIER_NAME[t] || t)),
      exRows.length ? [h('h2', {}, 'לפי מבחן'), table([...HEAD.slice(0, 6), 'בממוצע למבחן של תלמיד'], exRows)] : null,
      h('h2', {}, 'לפי יום'), table(HEAD, days.slice().reverse().map(d => { const t = Object.values(d.tiers || {}).reduce((a, x) => { for (const f in x) a[f] = (a[f] || 0) + x[f]; return a; }, { n: 0, fail: 0, inTok: 0, outTok: 0, images: 0, ms: 0 }); return row(heDate(d.day), t); })),
    ] : h('div', { class: 'box' }, 'עוד לא נספרה עבודה. הספירה מתחילה מהעדכון הזה.'));
}
