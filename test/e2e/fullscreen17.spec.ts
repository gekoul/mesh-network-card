import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { inCard, load, openMenu, pick, settled } from './helpers';

// 1.7: full screen from any card size, and a legend that explains what the current view draws.
const column = '&w=390&h=600';

test('full screen: a narrow card opens over the whole window, with names on the circle', async ({ page }) => {
  const errors = await load(page, { default_network: 'zigbee', default_view: 'circle' }, column);
  await settled(page);
  await expect(inCard(page, 'svg.circle .label')).toHaveCount(0);
  await pick(page, 'more', 'Full screen');
  const box = await inCard(page, 'dialog.fs').boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 1280, height: 1100 });
  await expect(inCard(page, 'dialog.fs svg.circle .label').first()).toBeVisible();
  await expect(inCard(page, 'dialog.fs .side')).toBeVisible();
  // The card keeps its place on the dashboard behind it.
  expect(await page.evaluate(() => (window as any).el.getBoundingClientRect().height)).toBeGreaterThan(590);
  await inCard(page, '.fsbtn').click();
  await expect(inCard(page, 'dialog.fs')).toHaveCount(0);
  await expect(inCard(page, '[data-menu="more"]')).toBeFocused();
  await expect(inCard(page, 'svg.circle .label')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('full screen covers the window even inside a transformed, clipped container under a header', async ({ page }) => {
  await load(page, { default_network: 'zigbee' }, column);
  await settled(page);
  await openMenu(page, 'more'); // its button is under the header added next
  await page.evaluate(() => {
    const w = document.getElementById('w')!;
    w.style.cssText += ';transform:translateX(20px);overflow:hidden;position:relative;z-index:0';
    document.body.insertAdjacentHTML('beforeend', '<div id="hdr" style="position:fixed;inset:0 0 auto 0;height:56px;z-index:99;background:red"></div>');
  });
  await pick(page, 'more', 'Full screen');
  expect(await inCard(page, 'dialog.fs').boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 1100 });
  expect(await page.evaluate(() => document.elementFromPoint(600, 20)?.tagName)).toBe('MESH-NETWORK-CARD');
});

test('Escape steps back: the legend, then the selection, then full screen', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  await inCard(page, '.fsbtn').click();
  await inCard(page, 'dialog.fs .row').nth(2).click();
  await expect(inCard(page, '.row.sel')).toHaveCount(1);
  await inCard(page, '.lgbtn').click();
  await expect(inCard(page, '.lgp')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inCard(page, '.lgp')).toHaveCount(0);
  await inCard(page, 'dialog.fs .row').nth(2).click();
  await expect(inCard(page, '.row.sel')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(inCard(page, '.row.sel')).toHaveCount(0);
  await expect(inCard(page, 'dialog.fs')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(inCard(page, 'dialog.fs')).toHaveCount(0);
});

test('compact popup: Escape in full screen returns to the popup', async ({ page }) => {
  await load(page, { layout: 'compact' });
  await inCard(page, 'ha-card.compact').click();
  await inCard(page, '.popup .fsbtn').click();
  await expect(inCard(page, 'dialog.fs .row').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inCard(page, 'dialog.fs')).toHaveCount(0);
  await expect(inCard(page, '.popup')).toHaveCount(1);
});

test('leaving the dashboard closes full screen', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  await inCard(page, '.fsbtn').click();
  await page.evaluate(() => { const el = (window as any).el, p = el.parentElement; el.remove(); p.appendChild(el); });
  await settled(page);
  await expect(inCard(page, 'dialog.fs')).toHaveCount(0);
});

test('legend: opens from the bar, explains lines and shapes, closes when a device is picked', async ({ page }) => {
  await load(page, { default_network: 'zigbee', default_view: 'circle' });
  await settled(page);
  await expect(inCard(page, '.lgbtn')).toHaveAttribute('aria-expanded', 'false');
  await inCard(page, '.lgbtn').click();
  await expect(inCard(page, '.lgbtn')).toHaveAttribute('aria-expanded', 'true');
  const lg = inCard(page, '.side .lgp');
  for (const s of ['good', '150+', 'poor', '< 80', 'Router', 'End device', 'Offline']) await expect(lg).toContainText(s);
  await inCard(page, 'svg.circle .node').nth(3).click();
  await expect(inCard(page, '.lgp')).toHaveCount(0);
  await expect(inCard(page, '.side .info.node')).toBeVisible();
});

test('legend on a phone is a sheet, in Greek too', async ({ page }) => {
  await load(page, { default_network: 'zigbee' }, '&w=390&h=780&lang=el');
  await settled(page);
  await inCard(page, '.lgbtn').click();
  await expect(inCard(page, '.sheet .lgp')).toContainText('Δρομολογητής');
  await inCard(page, '.sheet .lgp .x').click();
  await expect(inCard(page, '.lgp')).toHaveCount(0);
});

test('dashed means estimated or offline; a poor reported link is solid with a mark', async ({ page }) => {
  await load(page, { default_network: 'zigbee', default_view: 'circle' });
  await settled(page);
  const r = await inCard(page, 'svg.circle').evaluate((s) => [...s.querySelectorAll('.uplink')].map((p) => ({ c: p.getAttribute('class')!, dash: getComputedStyle(p).strokeDasharray })));
  const est = r.filter((x) => /inferred|\boff\b/.test(x.c)), poor = r.filter((x) => /\bpoor\b/.test(x.c) && !/inferred|\boff\b/.test(x.c));
  expect(poor.length).toBeGreaterThan(0);
  expect(est.length).toBeGreaterThan(0);
  for (const x of est) expect(x.dash).not.toBe('none');
  for (const x of poor) expect(x.dash).toBe('none');
  await expect(inCard(page, 'svg.circle .bang')).toHaveCount(poor.length);
});

test('hide: full_screen and legend remove their buttons', async ({ page }) => {
  await load(page, { hide: ['full_screen', 'legend'] });
  await settled(page);
  await expect(inCard(page, '.fsbtn')).toHaveCount(0);
  await expect(inCard(page, '.lgbtn')).toHaveCount(0);
});

for (const [name, extra] of [['tinted light', '&theme=tint'], ['dark', '&theme=dark'], ['phone, light', '&theme=light&w=390&h=780']] as const)
  test(`axe: full screen with the legend open (${name})`, async ({ page }) => {
    await load(page, { default_view: 'circle' }, extra);
    await settled(page);
    if (name.startsWith('phone')) await pick(page, 'more', 'Full screen');
    else await inCard(page, '.fsbtn').click();
    await inCard(page, '.lgbtn').click();
    await expect(inCard(page, 'dialog.fs .lgp')).toBeVisible();
    const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', 'button.on']]).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  });
