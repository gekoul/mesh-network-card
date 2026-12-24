import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { inCard, load, settled } from './helpers';

// 1.8: layout auto. A narrow card shows a health summary, a wide one the full card.
const auto = { layout: 'auto' };
const column = '&w=390';

test('narrow: a summary with both networks, what needs attention and one button', async ({ page }) => {
  const errors = await load(page, auto, column);
  await settled(page);
  const s = inCard(page, 'ha-card.summary');
  await expect(s).toContainText('Mesh networks');
  await expect(s.locator('.sumhead')).toContainText(/^\s*\d+ devices need attention\s*$/);
  await expect(s.locator('.sumnet')).toHaveCount(2);
  await expect(s.locator('.sumrow')).toHaveCount(3);
  await expect(s.locator('.summore')).toContainText(/and \d+ more/);
  await expect(s.locator('.sumopen')).toBeVisible();
  await expect(inCard(page, '.view')).toHaveCount(0);
  // As tall as its content, not the configured map height (900 px here).
  expect((await s.boundingBox())!.height).toBeLessThan(480);
  expect(errors).toEqual([]);
});

test('the counts per network are those of the full card', async ({ page }) => {
  await load(page, auto, column);
  await settled(page);
  const [text, weak, offline] = await page.evaluate(() => {
    const el = (window as any).el, st = el._state.zigbee.topo.stats;
    return [el.shadowRoot.querySelector('.sumnet').innerText as string, st.weakUplinks as number, st.offline as number];
  });
  expect(text).toContain(`${weak} weak`);
  expect(text).toContain(`${offline} offline`);
});

test('wide: the full card; it follows the width', async ({ page }) => {
  await load(page, auto);
  await settled(page);
  await expect(inCard(page, 'ha-card.summary')).toHaveCount(0);
  await expect(inCard(page, '.view .row').first()).toBeVisible();
  await page.evaluate(() => (document.getElementById('w')!.style.width = '420px'));
  await expect(inCard(page, 'ha-card.summary')).toBeVisible();
  await page.evaluate(() => (document.getElementById('w')!.style.width = '1200px'));
  await expect(inCard(page, 'ha-card.summary')).toHaveCount(0);
});

test('existing cards, without the option, stay full when narrow; new cards get auto', async ({ page }) => {
  await load(page, {}, '&w=390&h=700');
  await settled(page);
  await expect(inCard(page, 'ha-card.summary')).toHaveCount(0);
  await expect(inCard(page, '.view')).toBeVisible();
  expect(await page.evaluate(() => (customElements.get('mesh-network-card') as any).getStubConfig())).toEqual({ layout: 'auto' });
});

test('Open full screen shows the whole card; closing returns to the summary and its button', async ({ page }) => {
  await load(page, auto, column);
  await settled(page);
  const before = await inCard(page, 'ha-card.summary').boundingBox();
  await inCard(page, '.sumopen').click();
  expect(await inCard(page, 'dialog.fs').boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 1100 });
  await expect(inCard(page, 'dialog.fs .side')).toBeVisible();
  expect(await page.evaluate(() => (window as any).el.shadowRoot.querySelector('ha-card.summary').getBoundingClientRect().height)).toBe(before!.height);
  await page.keyboard.press('Escape');
  await expect(inCard(page, 'dialog.fs')).toHaveCount(0);
  await expect(inCard(page, 'ha-card.summary')).toBeVisible();
  await expect(inCard(page, '.sumopen')).toBeFocused();
});

test('tapping a device opens full screen on it, even when a filter or another network would hide it', async ({ page }) => {
  await load(page, { ...auto, default_network: 'thread' }, column);
  await settled(page);
  await page.evaluate(() => { (window as any).el._weak = false; (window as any).el._q = 'no such device'; });
  const row = inCard(page, '.sumrow[data-net="zigbee"]').first();
  const name = (await row.locator('.sumname').innerText()).trim();
  await row.click();
  await expect(inCard(page, 'dialog.fs .side .info.node h4')).toContainText(name);
  await expect(inCard(page, 'dialog.fs .sel').first()).toBeInViewport();
  // Opened again from the button: nothing left selected.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await inCard(page, '.sumopen').click();
  await page.mouse.move(1, 1); // off the tree: a hovered row shows its device in the panel
  await expect(inCard(page, 'dialog.fs .info.overview')).toBeVisible();
});

test('on a phone: the summary, then the phone layout in full screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, auto, '&w=390&lang=el');
  await settled(page);
  await expect(inCard(page, '.sumhead')).toContainText('συσκευές');
  await inCard(page, '.sumopen').click();
  await expect(inCard(page, 'dialog.fs ha-card.phone .row').first()).toBeVisible();
});

test('one network failing: the message is shown and it does not say all good', async ({ page }) => {
  await load(page, auto, column + '&fail=zigbee');
  await page.waitForFunction(() => !(window as any).el._busy && (window as any).el._state.thread?.graph);
  const s = inCard(page, 'ha-card.summary');
  await expect(s.locator('.banner.err')).toContainText('Zigbee');
  await expect(s.locator('.sumnet').first()).toContainText('Could not load');
  await expect(s.locator('.sumhead')).not.toContainText('All good');
});

test('while loading it says so, then fills in', async ({ page }) => {
  await load(page, { ...auto, networks: ['zigbee'] }, column + '&slow=zigbee');
  await expect(inCard(page, '.sumhead')).toContainText('Loading');
  await page.evaluate(() => (window as any).release());
  await expect(inCard(page, '.sumhead')).toContainText('attention');
});

test('hide full_screen: no way out of a summary, so the card stays full', async ({ page }) => {
  await load(page, { ...auto, hide: ['full_screen'] }, column);
  await settled(page);
  await expect(inCard(page, 'ha-card.summary')).toHaveCount(0);
  await expect(inCard(page, '.view')).toBeVisible();
});

test('sheets and overlays are solid, also when the theme has a see-through card', async ({ page }) => {
  for (const extra of ['&theme=tint&w=390&h=780', '&theme=tint&w=800&h=780']) {
    await load(page, { default_view: 'circle' }, extra);
    await settled(page);
    await inCard(page, '.lgbtn').click();
    const bg = await inCard(page, '.lgsheet, .lgover').evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(bg).toBe('rgb(176, 180, 222)');
  }
});

for (const theme of ['tint', 'dark', 'light'])
  test(`axe: summary (${theme})`, async ({ page }) => {
    await load(page, auto, `${column}&theme=${theme}`);
    await settled(page);
    await expect(inCard(page, 'ha-card.summary .sumrow').first()).toBeVisible();
    // The theme's own primary button colours are not the card's to fix.
    const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', '.sumopen']]).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  });
