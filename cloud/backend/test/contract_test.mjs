// The API contract and the server agree: every endpoint marked x-skeleton in cloud/api/openapi.yaml is served,
// and the server serves nothing the contract does not describe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createApp } from '../src/server.js';
import { FakeClaude } from '../src/claude.js';

/* just enough YAML: paths at 2 spaces, methods at 4, x-skeleton on the method's next lines (or inline) */
function contract(text) {
  const out = [], lines = text.split('\n');
  let inPaths = false, path = null, method = null;
  for (const l of lines) {
    if (/^paths:/.test(l)) { inPaths = true; continue; }
    if (inPaths && /^\S/.test(l)) break;
    let m;
    if ((m = l.match(/^  (\/\S*):/))) { path = m[1]; method = null; continue; }
    if ((m = l.match(/^    (get|post|put|patch|delete):(.*)/))) { method = { path, method: m[1].toUpperCase(), skeleton: /x-skeleton: true/.test(m[2]) }; out.push(method); continue; }
    if (method && /^      x-skeleton: true/.test(l)) method.skeleton = true;
  }
  return out;
}
const spec = contract(fs.readFileSync(new URL('../../api/openapi.yaml', import.meta.url), 'utf8'));

test('the contract lists the endpoints', () => { assert.ok(spec.length > 50, `${spec.length} operations`); });
test('every x-skeleton endpoint is served, and only those', () => {
  const app = createApp({ env: { BODEKET_DEV: '1', BODEKET_DATA_DIR: '/nonexistent-not-used' }, claude: new FakeClaude() });
  const served = new Set(app.routes.map(([m, p]) => `${m === 'DELETE' ? 'DELETE' : m} ${p.replace(/^\/api\/v1/, '')}`));
  const marked = new Set(spec.filter(o => o.skeleton).map(o => `${o.method} ${o.path}`));
  served.add('POST /session'); served.add('GET /session');     // answered before the router: the calls with no sign-in
  assert.deepEqual([...marked].filter(x => !served.has(x)), [], 'marked x-skeleton but not served');
  assert.deepEqual([...served].filter(x => !marked.has(x)), [], 'served but not marked x-skeleton in the contract');
});

test('the real Claude client needs its model ids from the host; nothing in the code names a model', async () => {
  const { AnthropicClaude, modelsFrom, makeClaude, FakeClaude: F } = await import('../src/claude.js');
  assert.throws(() => new AnthropicClaude({ models: modelsFrom({}) }), /BODEKET_MODEL_COMPLEX/);
  assert.ok(makeClaude({}) instanceof F, 'the fake is the default: no network unless asked');
  const m = modelsFrom({ BODEKET_MODEL_COMPLEX: 'model-a', BODEKET_MODEL_DEFAULT: 'model-b' });
  assert.deepEqual([m.complex.model, m.complex.effort, m.default.model, m.default.effort], ['model-a', 'high', 'model-b', 'medium']);
});

test('how many are kept ready ahead of her is the owner\'s setting (BODEKET_AHEAD), 2 by default', async () => {
  const { aheadOf } = await import('../src/corrections.js');
  assert.deepEqual([aheadOf({}), aheadOf({ BODEKET_AHEAD: '3' }), aheadOf({ BODEKET_AHEAD: '0' }), aheadOf({ BODEKET_AHEAD: 'x' })], [2, 3, 0, 2]);
});

test('which model does which job: the same as the artifact (app/core.js TIER), plus the cloud-only jobs', async () => {
  const { TIER } = await import('../src/claude.js');
  const src = fs.readFileSync(new URL('../../../app/core.js', import.meta.url), 'utf8').match(/const TIER = (\{[\s\S]*?\});/)[1];
  const app = Function(`return (${src})`)();
  for (const [job, tier] of Object.entries(app)) assert.equal(TIER[job], tier, `job ${job}: app/core.js says ${tier}`);
  assert.deepEqual(Object.keys(TIER).filter(k => !(k in app)).sort(), ['analyze', 'filter', 'locate', 'read', 'refix', 'rulephrase'], 'cloud-only jobs');
});
