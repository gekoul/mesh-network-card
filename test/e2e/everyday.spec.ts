// 1.2: live availability, offline for, search, router load.
import { expect, test } from '@playwright/test';
import { inCard, load, settled } from './helpers';

const offline = async (page: import('@playwright/test').Page) => Number(await inCard(page, '.side .stats b').last().innerText());
const setRouter16 = (page: import('@playwright/test').Page, up: boolean) => page.evaluate(async (up) => {
  const z = await fetch('/test/fixtures/zha-house-a.json').then((r) => r.json());
  (window as any).setAvailable(z.find((x: any) => (x.user_given_name || x.name) === 'Router 16').device_reg_id, up);
}, up);

test('live: a router greys out when HA marks it unavailable, without a reload, and comes back', async ({ page }) => {
  await load(page, { networks: ['zigbee'] });
  await settled(page);
  const n = await offline(page);
  const fetches = await page.evaluate(() => (window as any).calls.filter((c: string) => c === 'zha/devices').length);
  await setRouter16(page, false);
  await expect.poll(() => offline(page)).toBe(n + 1);
  const row = inCard(page, '.row').filter({ hasText: 'Router 16' }).first();
  await expect(row.locator('.lbl')).toHaveClass(/offtxt/);
  await expect(row.locator('.num.lqi')).toHaveAttribute('title', /Offline for \d+ (minute|hour|day)/);
  await setRouter16(page, true);
  await expect.poll(() => offline(page)).toBe(n);
  expect(await page.evaluate(() => (window as any).calls.filter((c: string) => c === 'zha/devices').length)).toBe(fetches);
});

test('offline for: the overview lists offline devices, longest gone first; the node panel says how long', async ({ page }) => {
  await load(page, { networks: ['zigbee'] });
  await settled(page);
  const side = inCard(page, '.side');
  await expect(side).toContainText(/Offline \(\d+\)/);
  const days = (await side.locator('.kv.offi b').allInnerTexts()).map((s) => parseInt(s));
  expect(days.length).toBeGreaterThan(3);
  expect([...days].sort((a, b) => b - a)).toEqual(days);
  await side.locator('.kv.offi').first().click();
  await expect(side).toContainText('Offline for');
});

test('search: matches dim the rest, Enter selects the first match, Escape clears', async ({ page }) => {
  await load(page, { networks: ['zigbee'] });
  await settled(page);
  const box = inCard(page, 'input.search');
  await box.fill('ROOM 12');
  await expect(inCard(page, '.row.hit').first()).toBeVisible();
  for (const t of await inCard(page, '.row.hit .meta').allInnerTexts()) expect(t).toContain('Room 12');
  await box.press('Enter');
  await expect(inCard(page, '.side .info.node h4')).toBeVisible();
  await box.press('Escape');
  await expect(box).toHaveValue('');
  await expect(inCard(page, '.row.hit')).toHaveCount(0);
  await box.fill('no such device');
  await expect(inCard(page, '.empty')).toContainText('Nothing matches');
});

test('router load: busy mark, summary count and load bar', async ({ page }) => {
  await load(page, { networks: ['zigbee'], zigbee: { max_children: 3 } });
  await settled(page);
  await expect(inCard(page, '.side .kv').filter({ hasText: 'At end-device limit' }).locator('b')).toHaveText(/^\d+$/);
  const row = inCard(page, '.row:has(.busy)').first();
  await expect(row.locator('.busy')).toHaveText('3/3');
  await row.click();
  await expect(inCard(page, '.side .loadbar[role=meter]')).toHaveAttribute('aria-valuenow', '3');
  await expect(inCard(page, '.side')).toContainText('end-device limit');
});

test('router load and search can be turned off; default limit marks nothing in the fixture', async ({ page }) => {
  await load(page, { networks: ['zigbee'], hide: ['search'] });
  await settled(page);
  await expect(inCard(page, 'input.search')).toHaveCount(0);
  await expect(inCard(page, '.busy')).toHaveCount(0);
});
