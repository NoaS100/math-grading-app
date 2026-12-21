// The shared module's tests: the copy is up to date with app/, then every copied unit test passes.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const run = (args) => spawnSync(process.execPath, args, { cwd: here, encoding: 'utf8' });
let r = run(['build.mjs', '--check']);
if (r.status) { process.stderr.write(r.stderr); process.exit(1); }
let bad = 0;
for (const t of fs.readdirSync(path.join(here, 'test')).filter(f => f.endsWith('_test.js')).sort()) {
  r = run([path.join('test', t)]);
  const out = r.stdout + r.stderr, fails = (out.match(/^✗/gm) || []).length, ok = (out.match(/^✓/gm) || []).length;
  if (r.status || fails) { bad++; console.log(`FAIL ${t}\n${out}`); } else console.log(`ok   ${t} (${ok} checks)`);
}
process.exit(bad ? 1 : 0);
