// Screenshots of the B4 mockups (cloud/design/*.html) on her Mac (1920×913) and a phone (390×844), into
// private/out/design/mockups/.   node cloud/design/shoot_mockups.mjs [exam|paper|setup|states|map|break ...]
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../private/out/design/mockups');
const PAGES = { 'concepts/new4': ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], 'concepts/fonts': [''], 'concepts/reading': ['c1', 'c2', 'c3', 'c4'], 'concepts/students': ['p1', 'p2', 'p3'], 'concepts/exam2': ['e1', 'e2'], 'concepts/usage': ['w1', 'w2'], 'concepts/grades': ['g1', 'g2'], 'concepts/upload': ['u1', 'u2', 'u3'], 'concepts/setup2': ['n1', 'n2', 'n3', 'n4', 'n5'], 'concepts/home': ['h1', 'h2', 'h3'], 'concepts/rules': ['r1', 'r2', 'r3'], 'concepts/bystudent': ['t1', 't2', 't3', 't4'], 'concepts/byq2': ['s1', 's2', 's3', 's3b', 's4'], 'concepts/byq': ['s1', 's2', 's3', 's4'], 'concepts/combo': ['s1', 's2', 's3'], 'concepts/queue': [''], 'concepts/groups': [''], 'concepts/grid': [''], 'concepts/pencil': [''], 'concepts/report': [''], redesign: ['a', 'b', 'c'], look2: ['a', 'b'], look: ['a', 'b', 'c'], exam: ['d', 'a', 'b', 'c'], paper: ['d', 'e', 'e2', 'a', 'b', 'c'], setup: ['c1', 'c2', 'c3', 'c8', 'a', 'b'], states: [''], map: [''], break: [''] };
const only = process.argv.slice(2);
await fs.mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const sizes = [['1920', { viewport: { width: 1920, height: 913 }, deviceScaleFactor: 1 }],
  ['390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]];
for (const [size, opts] of sizes) {
  const ctx = await browser.newContext(opts), p = await ctx.newPage();
  for (const [name, vs] of Object.entries(PAGES)) {
    if (only.length && !only.includes(name)) continue;
    for (const v of vs) {
      await p.goto(pathToFileURL(path.join(here, name + '.html')).href + '?shot' + (v ? '#' + v : ''));
      await p.waitForLoadState('networkidle'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
      const tag = `${name.replace('/', '-')}${v ? '-' + v : ''}-${size}`;
      await p.screenshot({ path: path.join(OUT, tag + '.png') });
      await p.screenshot({ path: path.join(OUT, tag + '-full.png'), fullPage: true });
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      console.log(tag, over > 0 ? `✗ ${over}px wider than the window` : '✓ fits the width', `· page ${await p.evaluate(() => document.documentElement.scrollHeight)}px`);
    }
  }
  await ctx.close();
}
await browser.close();
