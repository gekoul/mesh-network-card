import { expect, test, type Page } from '@playwright/test';
import { inCard, load, settled } from './helpers';

// 1.10.2: on the Web view the wheel zooms, except where it would trap someone who scrolls past the card.
const size = '&w=1192&h=600';
const zoom = (page: Page) => page.evaluate(() => (window as any).el._zoom as number);
const scrolled = (page: Page) => page.evaluate(() => window.scrollY);
const hint = (page: Page) => inCard(page, '.wheelhint');

/** Opens the view with the mouse over the map, on a page that is longer than the window or not. */
async function open(page: Page, long: boolean, view = 'web') {
  const errors = await load(page, { networks: ['zigbee'], default_view: view }, size);
  await settled(page);
  if (long) await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div style="height:3000px"></div>'));
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 16)).toBe(long);
  const b = (await inCard(page, '.view').boundingBox())!;
  await page.mouse.move(b.x + 300, b.y + 200);
  return { errors, x: b.x + 300, y: b.y + 200 };
}
const twice = (page: Page) => inCard(page, '.zoomer button[data-z="in"]').click().then(() => inCard(page, '.zoomer button[data-z="in"]').click());

test('zoomed in: the wheel zooms in and out around the pointer, the page stays', async ({ page }) => {
  const { errors, x, y } = await open(page, true);
  await twice(page);
  await page.mouse.move(x, y);
  const under = () => inCard(page, '.view').evaluate((v, [x, y]) => { const r = v.getBoundingClientRect(), z = (window as any).el._zoom; return [(v.scrollLeft + x - r.left) / z, (v.scrollTop + y - r.top) / z]; }, [x, y]);
  const [z, p] = [await zoom(page), await under()];
  await page.mouse.wheel(0, -100);
  await expect.poll(() => zoom(page)).toBeGreaterThan(z * 1.1);
  const q = await under();
  expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeLessThan(3);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => zoom(page)).toBeCloseTo(z, 1);
  expect(await scrolled(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('full map on a page that scrolls: the wheel scrolls the page and a hint names Ctrl', async ({ page }) => {
  await open(page, true);
  await expect(hint(page)).toHaveCount(0);
  await page.mouse.wheel(0, 100);
  await expect(hint(page)).toHaveText('Use Ctrl + wheel to zoom');
  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
  expect(await zoom(page)).toBe(1);
  await expect(hint(page)).toHaveCount(0, { timeout: 4000 });
});

test('zooming out stops at the full map; the page scrolls only after a pause', async ({ page }) => {
  await open(page, true);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(() => zoom(page)).toBeGreaterThan(1.1);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(40); }
  expect(await zoom(page)).toBe(1);
  expect(await scrolled(page)).toBe(0);
  await page.waitForTimeout(500);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
});

test('nothing to scroll: the wheel zooms from the first turn, without a hint', async ({ page }) => {
  await open(page, false);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => zoom(page)).toBeGreaterThan(1.1);
  await expect(hint(page)).toHaveCount(0);
});

test('full screen: the wheel zooms, although the dashboard behind it scrolls', async ({ page }) => {
  await open(page, true);
  await inCard(page, 'button').filter({ hasText: 'Full screen' }).click();
  const b = (await inCard(page, 'dialog.fs .view').boundingBox())!;
  await page.mouse.move(b.x + 300, b.y + 200);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => zoom(page)).toBeGreaterThan(1.1);
  expect(await scrolled(page)).toBe(0);
});

test('dragging moves the map with the mouse, and the pointer is a hand', async ({ page }) => {
  await open(page, true);
  await twice(page);
  const root = inCard(page, 'svg.web .node.root');
  const b = (await inCard(page, '.view').boundingBox())!;
  const spot = await inCard(page, '.view').evaluate((v) => {
    const r = v.getBoundingClientRect(), root = (v as any).getRootNode();
    for (let x = 200; x < 700; x += 20) for (let y = 100; y < 350; y += 20) if (root.elementFromPoint(r.left + x, r.top + y)?.tagName === 'svg') return [x, y];
    return [300, 200];
  });
  const [x, y] = [b.x + spot[0], b.y + spot[1]];
  const from = (await root.boundingBox())!;
  await page.mouse.move(x, y);
  const cursor = () => inCard(page, '.view').evaluate((v) => getComputedStyle(v).cursor);
  expect(await cursor()).toBe('grab');
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 5 });
  expect(await cursor()).toBe('grabbing');
  await page.mouse.up();
  const to = (await root.boundingBox())!;
  expect(to.x - from.x).toBeCloseTo(60, 0);
  expect(to.y - from.y).toBeCloseTo(40, 0);
});

test('the other views scroll as before', async ({ page }) => {
  await open(page, true, 'circle');
  await page.mouse.wheel(0, 100);
  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
  await expect(hint(page)).toHaveCount(0);
});
