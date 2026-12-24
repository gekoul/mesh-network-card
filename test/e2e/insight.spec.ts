// 1.3 and 1.4: why weak, what if, single points of failure, router advice, area map, compact tile, device actions.
import { expect, test } from '@playwright/test';
import { inCard, load, settled } from './helpers';

const zig = { networks: ['zigbee'] };
const side = (page: import('@playwright/test').Page) => inCard(page, '.side');
const pinRow = (page: import('@playwright/test').Page, name: string) => inCard(page, '.tree .row').filter({ hasText: name }).first().click();

test('why: a poor uplink lists likely causes with tips; a good one has none', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await pinRow(page, 'Router 16');
  await expect(side(page)).toContainText('Why is this link weak?');
  await expect(side(page).locator('ul.why li').first()).toContainText(/\S/);
  await pinRow(page, 'Router 07');
  await expect(side(page)).not.toContainText('Why is this link weak?');
});

test('what if: from the overview list, marks what would be cut off; Escape clears', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await expect(side(page)).toContainText(/Single points of failure \(\d+\)/);
  await side(page).locator('.kv.link[title="Show what its failure would do"]').first().click();
  await expect(side(page).locator('section.wi')).toContainText(/Cut off \(\d+\)/);
  expect(await inCard(page, '.row.wi-cut').count()).toBeGreaterThan(0);
  await expect(inCard(page, '.row.wi-fail')).toHaveCount(1);
  await inCard(page, '.row.wi-fail').press('Escape');
  await expect(inCard(page, '.row.wi-cut')).toHaveCount(0);
});

test('what if: button in a router panel toggles, and the circle view marks it too', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await pinRow(page, 'Router 07');
  await side(page).locator('button.wi-btn').click();
  await expect(side(page).locator('section.wi')).toBeVisible();
  await inCard(page, '.seg button').filter({ hasText: 'Circle' }).click();
  await expect(inCard(page, 'svg.circle g.node.wi-fail')).toHaveCount(1);
});

test('router advice: a suggested area filters the tree to it', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await expect(side(page)).toContainText('Where to add a router');
  const name = (await side(page).locator('.adv b').first().innerText()).trim();
  await side(page).locator('.adv').first().click();
  await expect(inCard(page, '.pill.on').filter({ hasText: name })).toBeVisible();
  for (const m of await inCard(page, '.tree .row:not(.ctx) .meta').allInnerTexts()) expect(m).toContain(name);
});

test('areas view: tiles per floor; a tile opens the tree filtered to it', async ({ page }) => {
  await load(page, { ...zig, default_view: 'map' });
  await page.waitForFunction(() => (window as any).el.shadowRoot.querySelector('.tile'));
  expect(await inCard(page, '.amap .band').count()).toBeGreaterThan(1);
  expect(await inCard(page, 'button.tile').count()).toBeGreaterThan(10);
  const name = (await inCard(page, 'button.tile .tname').first().innerText()).trim();
  await inCard(page, 'button.tile').first().click();
  await expect(inCard(page, '.seg button.on').filter({ hasText: 'Tree' })).toBeVisible();
  await expect(inCard(page, '.pill.on').filter({ hasText: name })).toBeVisible();
  await inCard(page, '.pill.on').filter({ hasText: name }).click();
  await expect(inCard(page, '.pill.on').filter({ hasText: name })).toHaveCount(0);
});

test('compact: a health tile; tap opens the full card in a popup, Escape closes it', async ({ page }) => {
  await load(page, { layout: 'compact' });
  await page.waitForFunction(() => (window as any).el.shadowRoot.querySelectorAll('.cline').length === 2 && !(window as any).el.shadowRoot.querySelector('.cdot.loading'));
  await expect(inCard(page, 'ha-card.compact')).toContainText('Zigbee');
  await expect(inCard(page, '.cdot')).toHaveClass(/ok|warn|bad/);
  await inCard(page, 'ha-card.compact').click();
  await expect(inCard(page, '.popup .tree .row').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inCard(page, '.popup')).toHaveCount(0);
});

test('compact with tap_path navigates instead', async ({ page }) => {
  await load(page, { layout: 'compact', tap_path: '/lovelace/mesh' });
  await inCard(page, 'ha-card.compact').click();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/lovelace/mesh');
  await expect(inCard(page, '.popup')).toHaveCount(0);
});

test('actions: identify runs at once, reconfigure asks first; update badge', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await pinRow(page, 'Router 07');
  await expect(side(page).locator('.upd-badge')).toBeVisible();
  await side(page).locator('.acts button').filter({ hasText: 'Identify' }).click();
  await expect(side(page).locator('.smp-state')).toContainText('Identifying');
  expect(await page.evaluate(() => (window as any).lastAction)).toMatchObject({ domain: 'button', service: 'press' });
  await side(page).locator('.acts button').filter({ hasText: 'Reconfigure' }).click();
  await expect(side(page).locator('.confirm')).toContainText('Reconfigure Router 07?');
  await side(page).locator('.confirm button').filter({ hasText: 'Cancel' }).click();
  await expect(side(page).locator('.confirm')).toHaveCount(0);
  await side(page).locator('.acts button').filter({ hasText: 'Reconfigure' }).click();
  await side(page).locator('.confirm button').filter({ hasText: 'Confirm' }).click();
  await expect(side(page).locator('.smp-state')).toContainText('Reconfiguration started');
  expect(await page.evaluate(() => (window as any).lastAction)).toMatchObject({ type: 'zha/devices/reconfigure' });
});

test('actions: Matter ping reports the answer', async ({ page }) => {
  await load(page, { networks: ['thread'] });
  await settled(page);
  await inCard(page, '.tree .row').nth(2).click();
  await side(page).locator('.acts button').filter({ hasText: 'Ping' }).click();
  await expect(side(page).locator('.smp-state')).toContainText('Answered at 1 of 2 addresses');
});

test('actions: none for users who are not administrators', async ({ page }) => {
  await load(page, zig, '&admin=0');
  await page.waitForFunction(() => (window as any).el.shadowRoot.querySelector('.banner.err'));
  await expect(inCard(page, '.acts')).toHaveCount(0);
});
