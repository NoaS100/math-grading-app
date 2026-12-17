// Checks G.rulesFor: which sections of her rules each question topic gets. Run: node app/test/rules_for_test.js
const fs = require('fs'), path = require('path'); global.window = {};
eval(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'));
const G = window.Grader, R = fs.readFileSync(path.join(__dirname, '../rules.md'), 'utf8');
const has = (t, h) => t.includes(h);
let bad = 0; const ok = (c, msg) => { if (!c) { bad++; console.log('✗', msg); } };
ok(G.rulesFor(R, '') === R, 'unknown topic sends everything');
const calc = G.rulesFor(R, 'חדו״א'), geo = G.rulesFor(R, 'גאומטריה'), seq = G.rulesFor(R, 'סדרות');
ok(has(calc, '### R1.') && !has(calc, '### P1.'), 'calculus: R rules, no proof rules');
ok(has(geo, '### P1.') && !has(geo, '### R1.') && !has(geo, '### G1.'), 'geometry: proof rules, no calculus rules');
for (const [n, t] of [['calc', calc], ['geo', geo], ['seq', seq]])
  for (const h of ['## A1.', '### R9.', '### R10c.', '### R12.', '## A3.', '## A4.', '## A5.', '## A8.', '### Decisions from'])
    ok(has(t, h), `${n} keeps ${h}`);
console.log(`calc ${calc.length}, geometry ${geo.length}, sequences ${seq.length}, all ${R.length}`);
console.log(bad ? `${bad} problems` : 'no problems found'); process.exit(bad ? 1 : 0);
