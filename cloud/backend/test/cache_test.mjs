// The grading prompt is cached: what every paper of a question shares goes first and is marked; the text is only moved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/grading.js';
import { gradeSplit, AnthropicClaude } from '../src/claude.js';

const rubric = { head: 'כללי המבחן', section: 'שאלה 2 – 30 נקודות\nשלב א 40%\nשלב ב 60%', log: '' };
const ask = (views, areas) => G.prompt({ q: 2, points: 30, rules: 'הכללים שלה', rubric, views, studentLabel: 'תלמיד/ה',
  sessionRules: '', examNotes: '', statement: 'נתונה הפונקציה', herWay: '', areas, fixed: [] });
const one = ask([{ w: 1000, h: 700, page: 3, y0: 0 }, { w: 1000, h: 700, page: 3, y0: 0.45 }], []);
const two = ask([{ w: 1200, h: 900, page: 4, whole: true }], [{ kind: 'none', img: 1 }]);

test('two papers of a question share the fixed part, and nothing of the prompt is lost or changed', () => {
  const a = gradeSplit(one), b = gradeSplit(two);
  assert.equal(typeof a, 'object');
  assert.equal(a.fixed, b.fixed, 'the same for every paper of the question');
  for (const m of ['הכללים שלה', 'כללי המבחן', 'שלב ב 60%', 'נתונה הפונקציה']) assert.ok(a.fixed.includes(m), m);
  for (const m of ['image 1: 1000×700 px, page 3', 'POSITIONS:', 'TASK: grade question 2']) assert.ok(a.rest.includes(m) && !a.fixed.includes(m), m);
  assert.ok(b.rest.includes('grade NOTHING in it'), 'her areas on this paper stay with the paper');
  const words = t => t.split(/\s+/).filter(Boolean).sort();
  assert.deepEqual(words(a.fixed + a.rest), words(one), 'the same words, only moved');
});

test('the request: fixed part first and marked, then the images, then the paper’s own part; other jobs as before', () => {
  const c = new AnthropicClaude({ models: { complex: { model: 'm', effort: 'high' }, default: { model: 'd', effort: 'low' } } });
  const img = [{ data: Buffer.from('ab'), type: 'image/png' }];
  const g = c.request({ job: 'grade', prompt: one, images: img }).params.messages[0].content;
  assert.deepEqual(g.map(x => x.type), ['text', 'image', 'text']);
  assert.deepEqual(g[0].cache_control, { type: 'ephemeral', ttl: '1h' }, 'an hour: the next student, or a batch, comes later than 5 minutes');
  assert.ok(g[2].text.includes('TASK: grade question 2'));
  const m = c.request({ job: 'map', prompt: 'ONE student', images: img }).params.messages[0].content;
  assert.deepEqual(m.map(x => x.type), ['image', 'text'], 'page sorting is untouched (main only)');
  assert.ok(!m.some(x => x.cache_control), 'nothing of page sorting is marked');
  const x = c.request({ job: 'cross', prompt: 'CROSSED', images: img }).params.messages[0].content;
  assert.deepEqual(x.map(y => y.type), ['image', 'text'], 'the crossed-out readings: the same text and order');
  assert.deepEqual(x[1].cache_control, { type: 'ephemeral' }, 'the second reading reads the first from the cache, pages included');
  assert.equal(gradeSplit('no markers here'), 'no markers here');
});
