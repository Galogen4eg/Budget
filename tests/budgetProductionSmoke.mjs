import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

// Production is read-only: do not log in, send credentials or modify any data.
const url = 'https://budget-omega-jade.vercel.app/';
const expectedOrigin = new URL(url).origin;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  await mkdir('artifacts/budget-production-smoke', { recursive: true });
  for (const [label, width, height] of [
    ['mobile-390', 390, 844],
    ['desktop-1280', 1280, 800],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    try {
      // Only production assets and public font assets are allowed.
      await page.route('**/*', route => {
        const request = route.request();
        const origin = new URL(request.url()).origin;
        const publicFont = request.method() === 'GET' &&
          ((origin === 'https://fonts.googleapis.com' && request.resourceType() === 'stylesheet') ||
           (origin === 'https://fonts.gstatic.com' && request.resourceType() === 'font'));
        if (origin === expectedOrigin || publicFont) return route.continue();
        return route.abort();
      });
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      assert.equal(response?.status(), 200, label + ': production returned non-200');
      assert.equal(new URL(page.url()).origin, expectedOrigin, label + ': unexpected redirect');
      assert.match(response.headers()['content-type'] || '', /text\/html/i, label + ': expected HTML');
      await page.getByRole('button', { name: /Войти/i })
        .waitFor({ state: 'visible', timeout: 30000 });
      assert.ok(await page.locator('input[type="password"]').count() > 0,
        label + ': password field missing');
      const widths = await page.evaluate(() => ({
        viewport: innerWidth,
        document: document.documentElement.scrollWidth,
      }));
      assert.ok(widths.document <= widths.viewport + 2,
        label + ': horizontal overflow ' + JSON.stringify(widths));
      await page.screenshot({
        path: 'artifacts/budget-production-smoke/' + label + '.png',
        animations: 'disabled',
      });
      console.log('PASS production', label, 'HTTP 200, login visible, no horizontal overflow');
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
