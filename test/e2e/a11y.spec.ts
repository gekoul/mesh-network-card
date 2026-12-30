import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { load, settled } from './helpers';

const cases: [string, Record<string, unknown>, string][] = [
  ['zigbee tree, dark', { default_network: 'zigbee', default_view: 'tree' }, '&theme=dark'],
  ['both circle, light', { default_network: 'both', default_view: 'circle' }, '&theme=light'],
  ['thread tree, phone', { default_network: 'thread', default_view: 'tree' }, '&theme=light&w=390&h=780'],
  // Pale quality colours on a tinted page (Frosted Glass Light): quality-coloured numbers must still pass.
  ['both tree, tinted light', { default_network: 'both', default_view: 'tree' }, '&theme=tint'],
  // 1.14: rooms; 1.4: the compact tile.
  ['both rooms, tinted light', { default_network: 'both', default_view: 'map' }, '&theme=tint'],
  ['zigbee rooms, dark', { default_network: 'zigbee', default_view: 'map' }, '&theme=dark'],
  ['zigbee rooms, phone, light', { default_network: 'zigbee', default_view: 'map' }, '&theme=light&w=390&h=780'],
  ['compact, light', { layout: 'compact' }, '&theme=light'],
  ['zwave tree, tinted light', {}, '&components=zwave_js&theme=tint'],
  ['zwave circle, dark', { default_view: 'circle' }, '&components=zwave_js&theme=dark'],
  ['zigbee, Wi-Fi overlap note, light', {}, '&components=zha&wifi=3&theme=light'],
];

for (const [name, cfg, extra] of cases)
  test(`axe: no serious or critical violations (${name})`, async ({ page }) => {
    await load(page, cfg, extra);
    await settled(page);
    // Active buttons take the theme's primary colour and its text colour: the theme decides that contrast, not the card.
    const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', 'button.on']]).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  });

for (const theme of ['dark', 'light', 'tint'])
  test(`axe: Arrange mode, ${theme}`, async ({ page }) => {
    await load(page, { default_view: 'map' }, `&theme=${theme}`);
    await settled(page);
    await page.locator('mesh-network-card .nb.arrange').click();
    await page.locator('mesh-network-card svg.arranging .room').first().focus();
    await page.keyboard.press('ArrowDown');
    await page.locator('mesh-network-card input[type=file]').setInputFiles('test/fixtures/floor-plan.svg');
    await expect(page.locator('mesh-network-card .slide')).toHaveCount(2);
    const res = await new AxeBuilder({ page }).include('mesh-network-card').analyze();
    const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
  });
