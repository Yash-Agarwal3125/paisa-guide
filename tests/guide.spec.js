import { test as base, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';

const pages = readdirSync(new URL('../docs/', import.meta.url)).filter((f) => f.endsWith('.html'));
const index = JSON.parse(readFileSync(new URL('../docs/search-index.json', import.meta.url), 'utf8'));

// Every test also fails on a script error, a blocked resource or a request that leaves the site.
const test = base.extend({
  clean: [
    async ({ page }, use) => {
      const problems = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
      page.on('request', (request) => {
        if (!request.url().startsWith('http://127.0.0.1:4173/')) problems.push(`outside request ${request.url()}`);
      });
      await use();
      // Taking a screenshot, Playwright's WebKit injects a style of its own, which the policy rightly
      // blocks. The other tests show that the pages themselves raise no such error.
      if (test.info().title === 'screenshots for review') problems.splice(0, problems.length, ...problems.filter((p) => !p.startsWith('Refused to apply a stylesheet')));
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const box = (page) => page.getByRole('combobox', { name: 'Search Paisa documentation' });
const options = (page) => page.getByRole('option');
const type = async (page, text) => {
  await box(page).click();
  await box(page).fill(text);
};

test('the index is loaded only when the field is first used', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => r.url().includes('search-index.json') && asked.push(r.url()));
  await page.goto('start.html', { waitUntil: 'networkidle' });
  // The service worker's own precache is not counted by the page.
  expect(asked).toEqual([]);
  await box(page).focus();
  await expect.poll(() => asked.length).toBe(1);
});

test('every page has the search field with its placeholder', async ({ page }) => {
  for (const name of pages) {
    await page.goto(name);
    await expect(box(page), name).toBeVisible();
    await expect(box(page), name).toHaveAttribute('placeholder', 'Search Paisa documentation...');
  }
});

test('partial words find sections, headings first, words marked', async ({ page }) => {
  await page.goto('./');
  await type(page, 'passphr');
  await expect(options(page).first()).toBeVisible();
  await expect(options(page).first().locator('b')).toContainText(/passphrase/i);
  await expect(options(page).first().locator('mark').first()).toHaveText(/passphr/i);
  await expect(options(page).first().locator('small')).not.toBeEmpty();
  await expect(page.getByRole('status')).toContainText('result');
});

test('a heading match ranks above matches in the text', async ({ page }) => {
  await page.goto('./');
  const target = index.find((e) => e.a && e.h === 'Install it on your iPhone');
  await type(page, target.h);
  await expect(options(page).first()).toHaveAttribute('href', `${target.p}#${target.a}`);
});

test('arrows, Enter, Escape and the clear button', async ({ page }) => {
  await page.goto('./');
  await type(page, 'backup');
  await expect(options(page).nth(2)).toBeVisible();
  await box(page).press('ArrowDown');
  await box(page).press('ArrowDown');
  await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await box(page).press('ArrowUp');
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
  await box(page).press('ArrowUp');
  await expect(options(page).last()).toHaveAttribute('aria-selected', 'true');
  await box(page).press('Escape');
  await expect(options(page).first()).toBeHidden();
  await expect(box(page)).toHaveValue('backup');
  await box(page).press('Escape');
  await expect(box(page)).toHaveValue('');

  await type(page, 'backup');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(box(page)).toHaveValue('');
  await expect(box(page)).toBeFocused();
  await expect(options(page)).toHaveCount(0);

  await type(page, 'backup');
  await box(page).press('ArrowDown');
  await box(page).press('ArrowDown');
  const href = await options(page).nth(1).getAttribute('href');
  await box(page).press('Enter');
  await expect(page).toHaveURL(new RegExp(href.replace(/[.?]/g, '\\$&') + '$'));
});

test('a result lands on its section, below the header', async ({ page }) => {
  await page.goto('./');
  await type(page, 'install it on a windows laptop');
  await options(page).first().click();
  await expect(page).toHaveURL(/start\.html#start-windows$/);
  const heading = page.locator('#start-windows');
  await expect(heading).toBeInViewport();
  const top = (await heading.boundingBox()).y;
  const header = await page.locator('header.bar').boundingBox();
  expect(top).toBeGreaterThanOrEqual(header.y + header.height - 1);
});

test('no results', async ({ page }) => {
  await page.goto('./');
  await type(page, 'zzqxnothing');
  await expect(page.getByRole('status')).toContainText('No results');
  await expect(options(page)).toHaveCount(0);
});

test('what is typed is never read as HTML', async ({ page }) => {
  await page.goto('./');
  await type(page, '<img src=x onerror=alert(1)>');
  await expect(page.getByRole('status')).toBeVisible();
  await type(page, '<b');
  await expect(page.locator('#results img')).toHaveCount(0);
});

test('"/" and Ctrl+K reach the field, but "/" can still be typed', async ({ page }) => {
  await page.goto('start.html');
  await page.keyboard.press('/');
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('');
  await page.keyboard.press('/');
  await expect(box(page)).toHaveValue('/');
  await box(page).blur();
  await page.keyboard.press('Control+k');
  await expect(box(page)).toBeFocused();
});

test('no page is wider than a 390px screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of pages) {
    await page.goto(name);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, name).toBeLessThanOrEqual(0);
  }
  await page.goto('start.html');
  await type(page, 'backup');
  await expect(options(page).first()).toBeVisible();
  const panel = await page.locator('.search .panel').boundingBox();
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
});

test('navigation: menu on a phone, sidebar on a desktop, breadcrumbs, previous and next', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('overview.html');
  const side = page.getByRole('navigation', { name: 'All pages' });
  await expect(side).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(side).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(side).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Chapters' }).getByRole('link')).toHaveCount(2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await expect(side).toBeVisible();
  await expect(side.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(page.locator('details.toc')).toHaveAttribute('open', '');
});

test('screenshots for review', async ({ page }, info) => {
  const sizes = info.project.name === 'chromium' ? { phone: [390, 844], desktop: [1440, 900] } : { phone: [390, 844] };
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [size, [width, height]] of Object.entries(sizes)) {
      await page.setViewportSize({ width, height });
      for (const name of ['index', 'start', 'vault', 'troubleshooting']) {
        if (!pages.includes(`${name}.html`)) continue;
        await page.goto(`${name}.html`);
        await page.screenshot({ path: `shots/${info.project.name}-${size}-${scheme}-${name}.png`, caret: 'initial' });
      }
      await page.goto('start.html');
      await type(page, 'backup');
      await expect(options(page).first()).toBeVisible();
      await page.screenshot({ path: `shots/${info.project.name}-${size}-${scheme}-search.png`, caret: 'initial' });
    }
  }
});

test.describe('without internet', () => {
  // Playwright's WebKit cannot be taken offline reliably with a service worker.
  test.skip(({ browserName }) => browserName !== 'chromium');

  test('unvisited pages, pictures and search still work, and nothing else is touched', async ({ page, context }) => {
    await page.goto('./');
    await page.evaluate(async () => {
      await (await caches.open('someone-elses-cache')).put('/other/kept', new Response('kept'));
      await (await caches.open('paisa-guide-old')).put('/paisa-guide/old', new Response('old'));
      await navigator.serviceWorker.ready;
    });
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope).toBe('http://127.0.0.1:4173/paisa-guide/');
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain('someone-elses-cache');
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('paisa-guide-old'))).toBe(false);

    await page.goto('/other/');
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();

    await page.goto('./');
    await context.setOffline(true);
    await page.goto('backup-format.html');
    await expect(page.locator('h1')).toBeVisible();
    await page.goto('start.html#start-windows');
    await expect(page.locator('#start-windows')).toBeInViewport();
    const picture = page.locator('figure img').first();
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await type(page, 'encrypt');
    await expect(options(page).first()).toBeVisible();
    await context.setOffline(false);
  });
});
