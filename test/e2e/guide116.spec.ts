// 1.16: the starter guide beside the map, its box in the overview, and the line above the map on a phone.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inCard, load, pick, settled } from './helpers';

const KEY = 'mesh-network-card:guide:v1';
const wide = '&components=zha&w=1280&h=800';
const phone = '&components=zha&w=390&h=780';
const guide = (page: Page) => inCard(page, '.guidep');
const step = (page: Page, id: string) => inCard(page, `.gstep[data-step="${id}"]`);
const saved = (page: Page) => page.evaluate((k) => (window as any).sysdata[k]?.zigbee, KEY);
const seed = (page: Page, v: Record<string, unknown>) => page.addInitScript(([k, x]) => { (window as any).sysdata = { [k as string]: { zigbee: x } }; }, [KEY, v] as const);

test('an existing network: nothing opens, the guide waits in the ⋮ menu', async ({ page }) => {
  const errors = await load(page, {}, wide);
  await settled(page);
  await expect(guide(page)).toHaveCount(0);
  await expect(inCard(page, '.gbox')).toHaveCount(0);
  expect(await saved(page)).toBeUndefined();
  await pick(page, 'more', 'Starter guide');
  await expect(guide(page)).toBeVisible();
  await expect(step(page, 'mains')).toHaveAttribute('data-state', 'done');
  await expect.poll(() => saved(page)).toEqual({ on: true, ticked: [], skipped: [] });
  expect(errors).toEqual([]);
});

test('a small new network: it opens by itself, and closing it once is remembered', async ({ page }) => {
  await load(page, {}, wide + '&small=3');
  await settled(page);
  await expect(guide(page)).toBeVisible();
  await guide(page).getByRole('button', { name: 'Close' }).click();
  await expect(guide(page)).toHaveCount(0);
  await expect(inCard(page, '.gbox')).toBeVisible();
  await expect.poll(() => saved(page)).toMatchObject({ on: true });
  await inCard(page, '.gbox').click();
  await expect(guide(page)).toBeVisible();
});

test('saved as in use: the box, not the guide, after a reload', async ({ page }) => {
  await seed(page, { on: true, ticked: ['place'], skipped: [] });
  await load(page, {}, wide + '&small=3');
  await settled(page);
  await expect(inCard(page, '.gbox')).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
});

test('first day: a coordinator alone is shown, with the guide', async ({ page }) => {
  await load(page, {}, wide + '&small=0');
  await settled(page);
  await expect(inCard(page, '.firstday')).toBeVisible();
  await expect(step(page, 'coord')).toHaveAttribute('data-state', 'done');
  await expect(step(page, 'mains')).toHaveAttribute('data-state', 'todo');
  await guide(page).getByRole('button', { name: 'Stop the guide' }).click();
  await expect(inCard(page, '.firstday')).toHaveCount(0);
  await expect(inCard(page, '.emptystate, .banner.err').first()).toBeVisible();
});

test('an unused coordinator next to another network stays out of the way', async ({ page }) => {
  await load(page, {}, '&components=zha,matter&w=1280&h=800&small=0');
  await settled(page);
  await expect(inCard(page, '.notes')).toContainText('Zigbee is set up but has no devices yet.');
  await expect(inCard(page, '.guidep, .gbox, [data-menu="net"]')).toHaveCount(0);
});

test('tick, undo, skip and take back; the picture', async ({ page }) => {
  await load(page, {}, wide + '&small=3');
  await settled(page);
  const place = step(page, 'place');
  if ((await place.locator('.ghd').getAttribute('aria-expanded')) !== 'true') await place.locator('.ghd').click();
  await place.getByRole('button', { name: 'Show me' }).click();
  await expect(place.locator('svg.gpic')).toBeVisible();
  await place.getByRole('button', { name: 'I’ve done this' }).click();
  await expect(place).toHaveAttribute('data-state', 'done');
  await expect.poll(() => saved(page)).toMatchObject({ ticked: ['place'] });
  await place.locator('.ghd').click();
  await place.getByRole('button', { name: 'Not done yet' }).click();
  await expect(place).toHaveAttribute('data-state', 'todo');
  await place.getByRole('button', { name: 'Skip' }).click();
  await expect(place).toHaveAttribute('data-state', 'skipped');
  await place.locator('.ghd').click();
  await place.getByRole('button', { name: 'Don’t skip' }).click();
  await expect(place).toHaveAttribute('data-state', 'todo');
  await expect.poll(() => saved(page)).toEqual({ on: true, ticked: [], skipped: [] });
});

test('the channel step follows the Wi-Fi the card knows', async ({ page }) => {
  await seed(page, { on: true, ticked: [], skipped: [] });
  await load(page, {}, wide);
  await settled(page);
  await inCard(page, '.gbox').click();
  await expect(step(page, 'channel')).toHaveAttribute('data-state', 'todo');
  await load(page, { wifi_channels: [1] }, wide);
  await settled(page);
  await inCard(page, '.gbox').click();
  await expect(step(page, 'channel')).toHaveAttribute('data-state', 'done');
  await load(page, { wifi_channels: [3] }, wide);
  await settled(page);
  await inCard(page, '.gbox').click();
  await expect(step(page, 'channel')).toHaveAttribute('data-state', 'problem');
});

test('show on the map: poor links, and back', async ({ page }) => {
  await load(page, {}, wide);
  await settled(page);
  await pick(page, 'more', 'Starter guide');
  const poor = step(page, 'poor');
  if ((await poor.locator('.ghd').getAttribute('aria-expanded')) !== 'true') await poor.locator('.ghd').click();
  await poor.getByRole('button', { name: 'Show on the map' }).click();
  expect(await page.evaluate(() => (window as any).el._weak)).toBe(true);
  await expect(guide(page)).toBeVisible();
  await poor.getByRole('button', { name: 'Clear from the map' }).click();
  expect(await page.evaluate(() => (window as any).el._weak)).toBe(false);
});

test('a device picked on the map has the panel; the guide comes back after it', async ({ page }) => {
  await load(page, { default_view: 'tree' }, wide + '&small=3');
  await settled(page);
  await inCard(page, '.tree .row').nth(1).click();
  await expect(guide(page)).toHaveCount(0);
  await expect(inCard(page, '.side .info.node')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide(page)).toBeVisible();
});

test('saving a baseline from the guide finishes that step', async ({ page }) => {
  await load(page, {}, wide + '&small=3');
  await settled(page);
  const base = step(page, 'baseline');
  await base.locator('.ghd').click();
  await base.getByRole('button', { name: 'Save baseline' }).click();
  await expect(base).toHaveAttribute('data-state', 'done');
});

test('phone: one line above the map, the steps in a sheet', async ({ page }) => {
  await load(page, {}, phone + '&small=3');
  await settled(page);
  const line = inCard(page, '.gline');
  await expect(line).toContainText('Next: Coordinator away from interference');
  await expect(guide(page)).toHaveCount(0);
  await line.click();
  await expect(inCard(page, '.sheet .guidep')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide(page)).toHaveCount(0);
});

test('not offered: hidden, no administrator, a Home Assistant that cannot keep it, no Zigbee', async ({ page }) => {
  for (const [cfg, extra] of [[{ hide: ['guide'] }, ''], [{}, '&nobaseline=1'], [{ networks: ['thread'] }, '&components=matter']] as const) {
    await load(page, cfg, wide + '&small=3' + extra);
    await settled(page);
    await expect(inCard(page, '.guidep, .gbox, .gline')).toHaveCount(0);
    await inCard(page, '[data-menu="more"]').click();
    await expect(inCard(page, '[data-for="more"]')).not.toContainText('Starter guide');
  }
  await load(page, {}, wide + '&small=3&admin=0');
  await expect(inCard(page, '.guidep, .gbox, .gline')).toHaveCount(0);
});

test('a save that fails is said', async ({ page }) => {
  await load(page, {}, wide + '&small=3');
  await settled(page);
  await page.evaluate(() => { const h = (window as any).hass, was = h.callWS; h.callWS = (m: any) => (m.type === 'frontend/set_system_data' ? Promise.reject({ message: 'disk full' }) : was.call(h, m)); });
  await step(page, 'battery').locator('.ghd').click();
  await step(page, 'battery').getByRole('button', { name: 'I’ve done this' }).click();
  await expect(guide(page).getByRole('alert')).toContainText('disk full');
});

for (const theme of ['dark', 'light', 'tint'])
  test(`axe: the guide, its box and the phone sheet, ${theme}`, async ({ page }) => {
    const check = async () => {
      const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', 'button.on']]).analyze();
      expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
    };
    await load(page, {}, `${wide}&small=8&theme=${theme}`);
    await settled(page);
    await expect(guide(page)).toBeVisible();
    await check();
    await guide(page).getByRole('button', { name: 'Close' }).click();
    await check();
    await load(page, {}, `${phone}&small=8&theme=${theme}`);
    await settled(page);
    await inCard(page, '.gline').click();
    await check();
  });
