import { expect, test } from '@playwright/test';
import { cardText, inCard, load, openMenu, settled } from './helpers';

test('loads both networks with no page errors', async ({ page }) => {
  const errors = await load(page, { default_network: 'zigbee' });
  await settled(page);
  expect(errors).toEqual([]);
  const text = await cardText(page);
  await expect(inCard(page, '.side .stats b')).toHaveText([/^\d+$/, /^\d+$/, /^\d+$/, /^\d+$/]);
  expect(text).toContain('Direct to coordinator');
});

test('speaks Greek when Home Assistant does', async ({ page }) => {
  await load(page, { default_network: 'zigbee' }, '&lang=el');
  await settled(page);
  expect(await cardText(page)).toContain('δρομολογητές');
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

test('detects the networks from the loaded integrations', async ({ page }) => {
  await load(page, {}, '&components=zha');
  await settled(page);
  await expect(inCard(page, '[data-menu="net"]')).toHaveCount(0); // one network: nothing to switch
  await expect((await openMenu(page, 'view')).locator('.g')).toHaveText(['Tree', 'Columns', 'Circle', 'Web', 'Areas']);
  expect(await page.evaluate(() => (window as any).calls.includes('config_entries/get'))).toBe(false);
});
