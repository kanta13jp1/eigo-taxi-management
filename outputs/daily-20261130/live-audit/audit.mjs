// Live public-demo audit for the admin schedule list (portrait card layout).
// Usage: node outputs/daily-20261130/live-audit/audit.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.EIGO_PLAYWRIGHT_MODULE || path.resolve('.manual-build-20261020/node_modules/playwright'));
const out = path.resolve('outputs/daily-20261130/live-audit');
const base = 'https://eigo-taxi-test.web.app/';
const DEAD = /\b(outline-hidden|shadow-xs|backdrop-blur-xs|animate-in|fade-in|zoom-in-95|slide-in-from-[a-z0-9-]+)\b/;
const browser = await chromium.launch({ executablePath: process.env.EIGO_CHROMIUM_EXECUTABLE, headless: true });
const results = [];
for (const vp of [{ name: 'mobile', width: 375, height: 667 }, { name: 'desktop', width: 1280, height: 900 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.name === 'mobile', hasTouch: vp.name === 'mobile' });
  const page = await ctx.newPage();
  await page.goto(base + '#/admin', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '管理者デモを開く' }).click();
  await page.getByRole('button', { name: /送迎スケジュール一覧/ }).click();
  const table = page.getByRole('table', { name: '全送迎スケジュール一覧' });
  await table.waitFor();
  const info = await page.evaluate((dead) => {
    const t = document.querySelector('table[aria-label="全送迎スケジュール一覧"]');
    const rows = [...t.querySelectorAll('tbody tr')];
    const deadRe = new RegExp(dead);
    const deadCount = [...document.querySelectorAll('[class]')].filter(e => deadRe.test(e.getAttribute('class'))).length;
    const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => h.offsetParent !== null).map(h => Number(h.tagName[1]));
    let skips = 0; for (let i = 1; i < heads.length; i++) if (heads[i] > heads[i - 1] + 1) skips++;
    const btn = t.querySelector('tbody button');
    return {
      docScrollWidth: document.documentElement.scrollWidth, innerWidth,
      tableDisplay: getComputedStyle(t).display,
      theadDisplay: getComputedStyle(t.querySelector('thead')).display,
      rowDisplay: rows[0] && getComputedStyle(rows[0]).display,
      rowsOverflowing: rows.filter(r => r.scrollWidth > r.clientWidth + 1).length,
      rowCount: rows.length,
      firstButtonHeight: btn ? Math.round(btn.getBoundingClientRect().height) : null,
      deadClassElements: deadCount, headingLevels: heads, headingSkips: skips,
    };
  }, DEAD.source);
  // Viewport-only capture: a full-page capture draws the sticky Navbar over the list.
  await page.getByRole('heading', { name: '全送迎スケジュール・履歴' }).evaluate(h => window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 140));
  const shot = path.join(out, `admin-schedule-${vp.name}.png`);
  await page.screenshot({ path: shot });
  const pass = info.headingSkips === 0 && info.deadClassElements === 0 && info.docScrollWidth <= info.innerWidth &&
    (vp.name === 'mobile' ? info.tableDisplay === 'block' && info.theadDisplay === 'none' && info.rowsOverflowing === 0 : info.tableDisplay === 'table' && info.rowDisplay === 'table-row');
  results.push({ viewport: vp, ...info, screenshot: path.relative(process.cwd(), shot).replaceAll('\\', '/'), pass });
  await ctx.close();
}
await browser.close();
const summary = { checkedAt: new Date().toISOString(), url: base + '#/admin (admin demo)', results, pass: results.every(r => r.pass) };
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.pass ? 0 : 1);
