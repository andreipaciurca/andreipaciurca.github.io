/**
 * E2E tests for andreipaciurca.github.io (Chromium, WebKit, Firefox).
 * Run: npm run test:e2e   Prerequisite: npx playwright install
 */
const { test, expect } = require('@playwright/test');

test.describe('Content', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/'); });

  test('name, role and summary render', async ({ page }) => {
    await expect(page.locator('h1')).not.toBeEmpty();
    await expect(page.locator('.role')).not.toBeEmpty();
    await expect(page.locator('.summary')).not.toBeEmpty();
  });

  test('experience lists every role with bullets', async ({ page }) => {
    expect(await page.locator('.role-item').count()).toBeGreaterThanOrEqual(3);
    expect(await page.locator('.role-item li').count()).toBeGreaterThanOrEqual(6);
  });

  test('skills, education and certifications are present', async ({ page }) => {
    expect(await page.locator('.lane dt').count()).toBeGreaterThanOrEqual(3);
    await expect(page.locator('#h-edu')).toBeVisible();
    await expect(page.locator('#h-cert')).toBeVisible();
  });

  test('links point to LinkedIn and GitHub; no email or phone is exposed', async ({ page }) => {
    await expect(page.locator('.links a[href*="linkedin.com/in/"]')).toBeVisible();
    await expect(page.locator('.links a[href*="github.com/"]')).toBeVisible();
    await expect(page.locator('a.mega')).toHaveAttribute('href', /linkedin\.com\/in\//);
    await expect(page.locator('a[href^="mailto:"], a[href^="tel:"]')).toHaveCount(0);
  });

  test('page works without JavaScript', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('h1')).not.toBeEmpty();
    await ctx.close();
  });
});

test.describe('Theme', () => {
  test('toggle switches theme and persists across reload', async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: 'light' });
    const page = await ctx.newPage();
    await page.goto('/');
    await page.locator('#theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await ctx.close();
  });
});

test.describe('Performance budget', () => {
  test('loads with no third-party requests and under 150 KB of transfer', async ({ page }) => {
    const hosts = new Set();
    let bytes = 0;
    page.on('response', async (r) => {
      hosts.add(new URL(r.url()).host);
      bytes += (await r.body().catch(() => Buffer.alloc(0))).length;
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    expect([...hosts]).toEqual(['localhost:8787']);
    expect(bytes).toBeLessThan(150 * 1024); // HTML + JS + portrait + favicon
  });
});

test.describe('Print', () => {
  test('print layout hides controls and effects', async ({ page }) => {
    await page.goto('/');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#theme')).toBeHidden();
    await expect(page.locator('.rail')).toBeHidden();
    await expect(page.locator('.portrait')).toBeHidden();
  });
});

test.describe('404', () => {
  test('unknown path serves a helpful page', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.locator('h1')).toHaveText('Page not found');
  });
});
