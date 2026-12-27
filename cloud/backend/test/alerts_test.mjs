// Alerts (D3): an error is said by its kind only, never with a name, an id or a message; at most once in ten minutes per
// kind, with how many times; a 500 in the server sends one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alerter, scrub } from '../src/alerts.js';

test('kinds only: no Hebrew, no ids, no numbers', () => {
  assert.equal(scrub('GET /api/v1/exams/{eid} נועה ברק my61q90t8911b7 42'), 'GET /api/v#/exams/{eid} … … … #');
});

test('once in ten minutes per kind, with the count; to the webhook', async () => {
  let t = 0; const sent = [];
  const a = alerter({ url: 'https://hooks.example/x', now: () => t, fetchImpl: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; }, log: () => {} });
  assert.equal(await a({ where: 'POST /api/v1/exams/{eid}/runs', code: 'boom' }), true);
  t += 1000; assert.equal(await a({ where: 'POST /api/v1/exams/{eid}/runs', code: 'boom' }), false);
  t += 1000; await a({ where: 'POST /api/v1/exams/{eid}/runs', code: 'boom' });
  t += 11 * 60e3; assert.equal(await a({ where: 'POST /api/v1/exams/{eid}/runs', code: 'boom' }), true);
  assert.equal(sent.length, 2); assert.equal(sent[1].times, 3, 'the two held back, and this one');
  assert.ok(!JSON.stringify(sent).match(/[\u0590-\u05FF]{2,}/) || sent.every(x => x.text.startsWith('בודקת: ')), 'no Hebrew but the app\'s name');
});
