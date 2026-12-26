#!/usr/bin/env node
/* Writes eval/page/prompts.js: the page-sorting prompt of each version, taken from git, for the test page.
 *   node eval/build_page.js [commit,commit,...]     (default: the versions that were live this week, and WORK) */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
// oldest first; the last one is what בודקת uses now. A new prompt in app/engine.js that no commit here has yet is added as WORK.
const LIVE = { d0bc027: 'ישנה: המקורית (עד 21.12)', '3c4d4aa': 'ישנה: עם תיבת הציון (21.12 עד 23.12)', '337500a': 'בודקת היום (מ־23.12)', WORK: 'חדשה: עם הקשר בין החלקים (עוד לא בבודקת)' };
let vers = (process.argv[2] || Object.keys(LIVE).join(',')).split(',');
const src = v => v === 'WORK' ? fs.readFileSync(path.join(ROOT, 'app/engine.js'), 'utf8') : execFileSync('git', ['-C', ROOT, 'show', `${v}:app/engine.js`], { encoding: 'utf8', maxBuffer: 64 << 20 });
const body = v => { const s = src(v), i = s.indexOf('G.mapPrompt = function'), j = s.indexOf('\n};', i); if (i < 0) throw new Error('no G.mapPrompt in ' + v); return s.slice(i, j + 3); };
const texts = new Map(vers.map(v => [v, body(v)]));
vers = vers.filter(v => v !== 'WORK' || ![...texts].some(([w, t]) => w !== 'WORK' && t === texts.get('WORK')));   // the same prompt twice would split its results
const out = vers.map(v => {
  const ctx = /G\.mapCarry = function/.test(src(v));   // this version sends even batches and tells each call what came before
  return `  { id: ${JSON.stringify(v)}, label: ${JSON.stringify(LIVE[v] || v)}, ctx: ${ctx}, fn: (function () { const G = {};\n${texts.get(v)}\nreturn G.mapPrompt; })() }`;
});
const file = `/* made by eval/build_page.js from git: the page-sorting prompt of each version. Do not edit. */\nwindow.PROMPTS = [\n${out.join(',\n')}\n];\n`;
fs.mkdirSync(path.join(__dirname, 'page'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'page/prompts.js'), file);
console.log('eval/page/prompts.js:', vers.join(', '));
