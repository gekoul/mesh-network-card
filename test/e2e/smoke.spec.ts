import { expect, test } from '@playwright/test';
import { cardText, load } from './helpers';

test('loads and renders inside ha-card', async ({ page }) => {
  const errors = await load(page, { networks: ['zigbee', 'thread'] });
  expect(errors).toEqual([]);
  const text = await cardText(page);
  expect(text).toContain('Mesh networks');
  expect(text).toContain('Zigbee, Thread');
});

test('speaks Greek when Home Assistant does', async ({ page }) => {
  await load(page, {}, '&lang=el');
  expect(await cardText(page)).toContain('Δίκτυα mesh');
});

test('registers in the card picker', async ({ page }) => {
  await load(page);
  const types = await page.evaluate(() => (window as any).customCards.map((c: any) => c.type));
  expect(types).toContain('mesh-network-card');
});

test('an invalid config is reported, not swallowed', async ({ page }) => {
  await load(page, { networks: ['wifi'] });
  expect(await page.evaluate(() => (window as any).configError)).toMatch(/Unknown network "wifi"/);
});
