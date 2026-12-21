// app/skill.md is the skill file בודקת gives her to download ("להוריד את הסקיל המעודכן"). It must be the same as the
// skill in the repo (skill/SKILL.md), and its Part A the same as app/rules.md, the rules בודקת grades by.
const fs = require('fs'), D = __dirname + '/../';
let bad = 0; const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) bad++; };
const app = fs.readFileSync(D + 'skill.md', 'utf8'), repo = fs.readFileSync(D + '../skill/SKILL.md', 'utf8');
ok(app === repo, 'app/skill.md is the same as skill/SKILL.md (copy it after the skill changes)');
const partA = (app.match(/^# Part A[\s\S]*?(?=^# Part [B-Z]\b)/m) || [''])[0].trim();
const rules = fs.readFileSync(D + 'rules.md', 'utf8').replace(/^<!--.*?-->\n?/, '').trim();
ok(partA === rules, 'its Part A is app/rules.md');
console.log(bad ? `${bad} failed` : 'no problems found'); process.exit(bad ? 1 : 0);
