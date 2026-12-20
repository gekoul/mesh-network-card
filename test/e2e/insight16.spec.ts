// 1.6: changed since yesterday, unstable devices, baseline in HA, low batteries, border-router note.
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { inCard, load, settled } from './helpers';

const zig = { networks: ['zigbee'] };
const side = (page: Page) => inCard(page, '.side');

/**
 * Loads once so the card records today, then rewrites the stores as if that was yesterday: one router's uplink was good
 * (it is poor now), one end device had another parent, and (unstable) that end device changed parent three times.
 * Returns the labels used, and reloads with the stores kept.
 */
async function seedYesterday(page: Page, opts: { unstable?: boolean } = {}) {
  await load(page, zig);
  await settled(page);
  const picked = await page.evaluate(({ unstable }) => {
    const el = (window as any).el, topo = el._state.zigbee.topo, g = el._state.zigbee.graph;
    const H = 'mesh-network-card:history:v1', P = 'mesh-network-card:parents:v1';
    const h = JSON.parse(localStorage.getItem(H) || '{}'), p = JSON.parse(localStorage.getItem(P) || '{}');
    const back = (pts: number[][]) => pts.map((x) => [x[0] - 1, ...x.slice(1)]);
    for (const k of Object.keys(h.zigbee || {})) h.zigbee[k] = back(h.zigbee[k]);
    for (const k of Object.keys(p.zigbee || {})) p.zigbee[k] = back(p.zigbee[k]);
    const nodes = [...g.nodes.values()];
    const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const poor = nodes.find((n: any) => n.role === 'router' && n.available && topo.parent.get(n.id) && topo.plqi.get(n.id) >= 0 && topo.plqi.get(n.id) < 80);
    const k = key(poor.id, topo.parent.get(poor.id));
    const day = (h.zigbee[k] ?? [[0]])[0][0];
    h.zigbee[k] = [[day, 250, 1]];
    const end = nodes.find((n: any) => n.role === 'end' && n.available && topo.parent.get(n.id) && !topo.inferred.has(n.id) && p.zigbee[n.id]);
    const other = nodes.find((n: any) => n.role === 'router' && n.id !== topo.parent.get(end.id)).id;
    const now = topo.parent.get(end.id);
    p.zigbee[end.id] = unstable ? [[day - 2, now], [day - 1, other], [day, now], [day, other]] : [[day, other]];
    localStorage.setItem(H, JSON.stringify(h));
    localStorage.setItem(P, JSON.stringify(p));
    return { router: poor.label, end: end.label, endId: end.id, endDev: end.deviceId };
  }, opts);
  await load(page, zig, '&keephistory=1');
  await settled(page);
  return picked;
}

test('changed since yesterday: a router that got worse and an end device with a new parent, marked and listed', async ({ page }) => {
  const p = await seedYesterday(page);
  const list = side(page).locator('.chg');
  await expect(side(page)).toContainText(/Changed since yesterday \(\d+\)/);
  await expect(list.filter({ hasText: p.router })).toHaveCount(1);
  await expect(list.filter({ hasText: p.end })).toHaveCount(1);
  await expect(inCard(page, '.tree .row').filter({ hasText: p.router }).locator('.mk-chg')).toHaveCount(1);
  await list.filter({ hasText: p.end }).click();
  await expect(side(page)).toContainText(/New parent: .+ \(was .+\)/);
  await inCard(page, '.seg button').filter({ hasText: 'Circle' }).click();
  expect(await inCard(page, 'svg.circle .mk-chg').count()).toBeGreaterThan(0);
});

test('unstable: an end device with three parent changes is listed with its timeline', async ({ page }) => {
  const p = await seedYesterday(page, { unstable: true });
  await expect(side(page)).toContainText(/Unstable \(1\)/);
  await side(page).locator('.unst').filter({ hasText: p.end }).click();
  await expect(side(page).locator('.timeline')).toContainText('→');
});

test('baseline: save, compare, clear; stored in Home Assistant', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await side(page).getByRole('button', { name: 'Save baseline' }).click();
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).sysdata['mesh-network-card:baseline:v1'] || {}))).toEqual(['zigbee']);
  await side(page).getByRole('button', { name: 'Compare' }).click();
  await expect(side(page).locator('.base-sum')).toContainText(/Since .+: weak \d+ → \d+, offline \d+ → \d+, 0 better, 0 worse, 0 new parents/);
  await page.keyboard.press('Escape');
  await expect(side(page).locator('.base-sum')).toHaveCount(0);
  await side(page).getByRole('button', { name: 'Clear' }).click();
  await side(page).getByRole('button', { name: 'Confirm' }).click();
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).sysdata['mesh-network-card:baseline:v1'] || {}))).toEqual([]);
  await expect(side(page).getByRole('button', { name: 'Save baseline' })).toBeVisible();
});

test('baseline: compare marks a device that got worse since', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  const { label, base } = await page.evaluate(() => {
    const el = (window as any).el, topo = el._state.zigbee.topo, g = el._state.zigbee.graph;
    const r = [...g.nodes.values()].find((n: any) => n.role === 'router' && n.available && topo.plqi.get(n.id) >= 0 && topo.plqi.get(n.id) < 80) as any;
    const links: Record<string, [string | null, number]> = {};
    for (const [k, n] of g.nodes) if ((n as any).role !== 'root') links[k] = [topo.parent.get(k) ?? null, topo.plqi.get(k) ?? -1];
    links[r.id] = [links[r.id][0], 250];
    return { label: r.label, base: { zigbee: { savedAt: '2026-12-14T10:00:00Z', links, weak: 0, offline: 0 } } };
  });
  await page.addInitScript((b) => { (window as any).sysdata = { 'mesh-network-card:baseline:v1': b }; }, base);
  await load(page, zig);
  await settled(page);
  await side(page).getByRole('button', { name: 'Compare' }).click();
  await expect(side(page).locator('.base-sum')).toContainText(/1 worse/);
  await expect(inCard(page, '.tree .row').filter({ hasText: label }).locator('.mk-down')).toHaveCount(1);
});

test('baseline: hidden for non-administrators and when Home Assistant has no system store', async ({ page }) => {
  await load(page, zig, '&nobaseline=1');
  await settled(page);
  await expect(side(page).locator('.stats')).toBeVisible();
  await expect(side(page).getByRole('button', { name: 'Save baseline' })).toHaveCount(0);
  await load(page, zig, '&admin=0');
  await expect(inCard(page, 'ha-card')).toBeVisible();
  await expect(inCard(page, 'button').filter({ hasText: 'Save baseline' })).toHaveCount(0);
});

test('low battery: listed, marked, and shown in the device panel', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  const label = await page.evaluate(() => {
    const el = (window as any).el, g = el._state.zigbee.graph;
    const e = [...g.nodes.values()].find((n: any) => n.role === 'end' && n.available && n.deviceId) as any;
    const id = 'sensor.test_battery';
    const hass = { ...(window as any).hass, entities: { ...(window as any).hass.entities, [id]: { entity_id: id, device_id: e.deviceId } },
      states: { ...(window as any).hass.states, [id]: { entity_id: id, state: '12', attributes: { device_class: 'battery', unit_of_measurement: '%' } } } };
    (window as any).hass = hass; el.hass = hass;
    return e.label;
  });
  await expect(side(page)).toContainText(/Low battery \(1\)/);
  await expect(inCard(page, '.mk-bat')).not.toHaveCount(0);
  await side(page).locator('.lowbat').filter({ hasText: label }).click();
  await expect(side(page)).toContainText(/Battery\s*12 %/);
});

test('thread: one border router gives the note; hide removes it and the baseline block', async ({ page }) => {
  await load(page, { networks: ['thread'] });
  await settled(page);
  await expect(side(page).locator('.br-note')).toContainText('Home Assistant knows one border router');
  await load(page, { networks: ['thread'], hide: ['border_router_note', 'baseline'] });
  await settled(page);
  await expect(side(page).locator('.br-note')).toHaveCount(0);
  await expect(side(page).getByRole('button', { name: 'Save baseline' })).toHaveCount(0);
});

// 'tint' stands in for Frosted Glass Light on CI (its variables are local only, see harness.html).
for (const theme of ['tint', 'dark']) {
  test(`axe: the 1.6 overview has no violations (${theme})`, async ({ page }) => {
    await seedYesterday(page, { unstable: true });
    await load(page, zig, `&keephistory=1&theme=${theme}`);
    await settled(page);
    await expect(side(page)).toContainText('Changed since');
    // Active pill buttons are excluded as in a11y.spec.ts (known, pre-1.6).
    const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', 'button.on']]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}
