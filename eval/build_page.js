#!/usr/bin/env node
/* Writes eval/page/prompts.js: the page-sorting prompt of each version, taken from git, for the test page.
 *   node eval/build_page.js [commit,commit,...]     (default: the versions that were live this week, and WORK) */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const LIVE = { d0bc027: 'המקורית (עד 21.12 22:36)', '3c4d4aa': '+ תיבת הציון (21.12 עד 23.12)', '337500a': '+ כלל המחיקה (מ־23.12)', WORK: 'הקוד הנוכחי' };
const vers = (process.argv[2] || Object.keys(LIVE).join(',')).split(',');
const src = v => v === 'WORK' ? fs.readFileSync(path.join(ROOT, 'app/engine.js'), 'utf8') : execFileSync('git', ['-C', ROOT, 'show', `${v}:app/engine.js`], { encoding: 'utf8', maxBuffer: 64 << 20 });
const out = vers.map(v => {
  const s = src(v), i = s.indexOf('G.mapPrompt = function'), j = s.indexOf('\n};', i);
  if (i < 0) throw new Error('no G.mapPrompt in ' + v);
  return `  { id: ${JSON.stringify(v)}, label: ${JSON.stringify(LIVE[v] || v)}, fn: (function () { const G = {};\n${s.slice(i, j + 3)}\nreturn G.mapPrompt; })() }`;
});
const file = `/* made by eval/build_page.js from git: the page-sorting prompt of each version. Do not edit. */\nwindow.PROMPTS = [\n${out.join(',\n')}\n];\n`;
fs.mkdirSync(path.join(__dirname, 'page'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'page/prompts.js'), file);
console.log('eval/page/prompts.js:', vers.join(', '));
