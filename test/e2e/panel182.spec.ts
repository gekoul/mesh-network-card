import { expect, test } from '@playwright/test';
import { inCard, load, settled } from './helpers';

// 1.8.2: with the side panel on screen, the summary rows are gone and the panel has everything they said.
const zig = { networks: ['zigbee'], default_view: 'circle' };

test('wide: no summary rows, the panel has their facts', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await expect(inCard(page, '.sum')).toHaveCount(0);
  const s = await page.evaluate(() => (window as any).el._state.zigbee.topo.stats);
  const kv = (label: string) => inCard(page, '.side .kv').filter({ hasText: label }).locator('b');
  await expect(kv('Direct to coordinator')).toHaveText(String(s.direct));
  await expect(kv('Deepest route')).toHaveText(`${s.deepest} hops`);
  await expect(kv('Uplinks across floors')).toHaveText(`${s.crossFloor} of ${s.routers}`);
  await expect(kv('Unknown neighbours')).toHaveText(String(s.unknownNeighbours));
});

test('wide: devices without a parent are listed by name; tapping one shows its details', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  const names: string[] = await page.evaluate(() => {
    const z = (window as any).el._state.zigbee;
    return z.topo.orphans.map((i: string) => z.graph.nodes.get(i).label);
  });
  expect(names.length).toBeGreaterThan(0);
  await expect(inCard(page, '.side .k').filter({ hasText: `No parent (${names.length})` })).toBeVisible();
  const rows = inCard(page, '.side .kv.noparent');
  await expect(rows.locator('span')).toHaveText(names);
  await rows.first().click();
  await expect(inCard(page, '.side .info.node h4')).toContainText(names[0]);
});

test('the freed space goes to the circle', async ({ page }) => {
  await load(page, { ...zig, hide: ['notes'] }, '&h=760');
  await settled(page);
  const gap = await page.evaluate(() => {
    const r = (window as any).el.shadowRoot;
    return r.querySelector('.row2').getBoundingClientRect().top - r.querySelector('.top .tb').getBoundingClientRect().bottom;
  });
  expect(gap).toBeLessThan(16);
});

test('without the side panel the summary rows stay: narrow, or the panel hidden', async ({ page }) => {
  for (const [cfg, extra] of [[zig, '&w=800'], [zig, '&w=390&h=700'], [{ ...zig, hide: ['info'] }, '']] as const) {
    await load(page, cfg, extra);
    await settled(page);
    await expect(inCard(page, '.sum')).toContainText('without parent');
  }
});

// 1.8.3: on a wide card the Wi-Fi overlap note is in the panel's Network block, and the Legend button replaces the colour strip.
const wifi = '&components=zha,matter&wifi=3&zchannel=15';

test('wide: the Wi-Fi note is in the Network block of its network, no line above the map', async ({ page }) => {
  await load(page, { default_network: 'both' }, wifi);
  await settled(page);
  await expect(inCard(page, '.notes')).toHaveCount(0);
  await expect(inCard(page, '.side .ch-note')).toHaveCount(1);
  await expect(inCard(page, '.side .info.overview > section').first().locator('.ch-note'))
    .toHaveText('Zigbee channel 15 overlaps Wi-Fi channel 3 (ESPSomfy1 Wi-Fi channel). Channels clear of your Wi-Fi: 20, 25, 26.');
});

test('hide: notes also hides the Wi-Fi note in the panel; other notes stay above the map', async ({ page }) => {
  await load(page, { hide: ['notes'] }, wifi);
  await settled(page);
  await expect(inCard(page, '.ch-note')).toHaveCount(0);
  await load(page, {}, '&empty=thread&wifi=3&zchannel=15');
  await settled(page);
  await expect(inCard(page, '.notes')).toHaveText('Thread is set up but has no devices yet.');
});

test('wide: no colour strip, the Legend button explains the colours', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await expect(inCard(page, '.top .legend')).toHaveCount(0);
  await inCard(page, '.lgbtn').click();
  await expect(inCard(page, '.side .lgp')).toContainText('150+');
});

test('without the side panel the Wi-Fi note and the colour strip stay above the map', async ({ page }) => {
  await load(page, {}, wifi + '&w=800');
  await settled(page);
  await expect(inCard(page, '.notes')).toContainText('overlaps Wi-Fi channel 3');
  await expect(inCard(page, '.top .legend')).toContainText('150+');
  // A wide card with the panel hidden has the Legend button, but nowhere else for the note.
  await load(page, { hide: ['info'] }, wifi);
  await settled(page);
  await expect(inCard(page, '.notes')).toContainText('overlaps Wi-Fi channel 3');
  await expect(inCard(page, '.top .legend')).toHaveCount(0);
});
