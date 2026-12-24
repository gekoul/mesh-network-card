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
