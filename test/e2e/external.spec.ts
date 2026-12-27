import { expect, test } from '@playwright/test';
import { cardText, inCard, load, settled } from './helpers';

// Issue #24: Thread routers that are not Matter devices.
const thread = { networks: ['thread'] };
const X = 'thread:x:b1c2d3e4f506';

test('one router outside Matter: drawn with its devices, dashed to the border router, no split warning', async ({ page }) => {
  const errors = await load(page, thread, '&external=1');
  await settled(page);
  expect(errors).toEqual([]);
  const row = inCard(page, `.row[data-id="${X}"]`);
  await expect(row).toContainText('Thread router (not in Matter)');
  await expect(row).toHaveAttribute('aria-level', '2');
  await expect(row.locator('.conn')).toHaveClass(/inferred/);
  const text = await cardText(page);
  await expect(inCard(page, '.side .stats b').first()).toHaveText('1');
  await expect(inCard(page, '.side .stats b').nth(1)).toHaveText('6');
  for (const bad of ['NO PARENT', 'No parent', 'without parent', 'unknown neighbour', 'may be split', 'Not reachable']) expect(text).not.toContain(bad);
  await row.click();
  const info = inCard(page, '.info.node');
  await expect(info).toContainText('Not a Matter device');
  await expect(info).toContainText('b1c2d3e4f506…');
  await expect(info).toContainText('End devices (3)');
  await expect(info.locator('a.open')).toHaveCount(0);
});

test('two routers outside Matter: shown with their devices, uplink not known', async ({ page }) => {
  const errors = await load(page, thread, '&external=2');
  await settled(page);
  expect(errors).toEqual([]);
  await expect(inCard(page, '.section')).toHaveText(['Uplink not known']);
  await expect(inCard(page, '.row[data-id^="thread:x:"]')).toHaveCount(2);
  await expect(inCard(page, '.chip')).toHaveCount(6);
  expect(await cardText(page)).not.toContain('not reachable');
});

test('circle view draws the router outside Matter', async ({ page }) => {
  const errors = await load(page, { ...thread, default_view: 'circle' }, '&external=1');
  await settled(page);
  expect(errors).toEqual([]);
  await expect(inCard(page, `svg.circle .node[data-id="${X}"]`)).toHaveCount(1);
  await expect(inCard(page, 'svg.circle .dot')).toHaveCount(6);
  await expect(inCard(page, 'svg.circle .uplink.inferred')).toHaveCount(1);
});
