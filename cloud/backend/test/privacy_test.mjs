// The privacy guard (A3, CLAUDE.md rule 1): no scan, PDF, Word file, archive, photo or spreadsheet is tracked by git, except
// the invented paper eval/messy/ (main's, safe to commit); nothing under private/, no data folder, no backup. Runs with the
// backend tests before every commit, on what is tracked and what is staged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
const STAGED = (() => { try { return execFileSync('git', ['diff', '--cached', '--name-only', '-z'], { cwd: root }).toString().split('\0').filter(Boolean); } catch { return []; } })();

test('no scan, PDF, Word file, archive, photo or spreadsheet in the repo (but the invented eval/messy paper)', () => {
  const bad = [...new Set([...tracked, ...STAGED])].filter(f => /\.(pdf|docx?|zip|7z|rar|png|jpe?g|heic|heif|tiff?|bmp|webp|xlsx?|csv|ods|odt)$/i.test(f) && !/^eval\/messy\//.test(f));
  assert.deepEqual(bad, [], 'files that may hold student data');
});

test('nothing under private/, and no data folder', () => {
  assert.deepEqual(tracked.filter(f => /^private\//.test(f) || /(^|\/)\.data\//.test(f) || /\.bkp$/.test(f)), []);
});
