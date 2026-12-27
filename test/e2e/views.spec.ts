import { expect, test } from '@playwright/test';
import { cardText, inCard, load, menuRow, openMenu, pick, settled } from './helpers';

test('tree: one row per reachable router, end devices as chips', async ({ page }) => {
  await load(page, { default_network: 'zigbee', default_view: 'tree' });
  await settled(page);
  expect(await inCard(page, '.tree .row').count()).toBeGreaterThan(30);
  expect(await inCard(page, '.chip').count()).toBeGreaterThan(15);
  await expect(inCard(page, '.section').first()).toBeVisible();
});

test('tree: collapse all hides sub-routers and shows counts', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  const before = await inCard(page, '.tree .row').count();
  await pick(page, 'show', 'Collapse all');
  expect(await inCard(page, '.tree .row').count()).toBeLessThan(before);
  await expect(inCard(page, '.meta.more').first()).toContainText('routers');
});

test('pin a router: info panel shows its route and link reports; Esc clears', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  const row = inCard(page, '.tree .row').nth(3);
  await row.click();
  await expect(inCard(page, '.side .info.node h4')).toBeVisible();
  await expect(inCard(page, '.side')).toContainText('Path to root');
  await expect(inCard(page, '.side')).toContainText('Link reports');
  await row.press('Escape');
  await page.mouse.move(0, 0);
  await expect(inCard(page, '.side .info.overview')).toBeVisible();
});

test('keyboard: arrows move focus along the rows, Enter pins', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  await inCard(page, '.tree .row').first().focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const pinned = await inCard(page, '.tree .row.sel').getAttribute('data-id');
  expect(pinned).toBe(await inCard(page, '.tree .row').nth(1).getAttribute('data-id'));
});

test('weak only keeps matches plus their ancestors as context', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  const all = await inCard(page, '.tree .row').count();
  await pick(page, 'show', 'Weak links only');
  const weak = await inCard(page, '.tree .row').count();
  expect(weak).toBeLessThan(all);
  expect(weak).toBeGreaterThan(0);
});

test('floor filter narrows the tree', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  const all = await inCard(page, '.tree .row').count();
  await (await openMenu(page, 'show')).locator('.mr:has(.fdot)').first().click();
  expect(await inCard(page, '.tree .row').count()).toBeLessThan(all);
});

test('circle: routers on the ring, Thread as hexagons, backups toggle', async ({ page }) => {
  await load(page, { default_network: 'thread', default_view: 'circle' });
  await settled(page);
  expect(await inCard(page, 'svg.circle g.node').count()).toBeGreaterThan(10);
  expect(await inCard(page, 'svg.circle g.node path.shape').count()).toBeGreaterThan(10);
  const before = await inCard(page, 'svg.circle path.backup').count();
  await pick(page, 'show', 'Backup links');
  expect(await inCard(page, 'svg.circle path.backup').count()).toBeGreaterThan(before);
  // 1.4.1: the fixture's three cached partition ids contradict the neighbour links: no split warning.
  expect(await cardText(page)).not.toContain('may be split');
});

test('both: dual ring with Zigbee outside and Thread inside, one panel block each', async ({ page }) => {
  await load(page, { default_network: 'both', default_view: 'circle' });
  await settled(page);
  expect(await inCard(page, 'svg.circle circle.guide').count()).toBe(2);
  expect(await inCard(page, 'svg.circle g.node circle.shape').count()).toBeGreaterThan(30);
  expect(await inCard(page, 'svg.circle g.node path.shape').count()).toBeGreaterThan(10);
  expect(await inCard(page, '.side .info.overview > section').count()).toBe(2);
});

test('both: tree shows two headed trees', async ({ page }) => {
  await load(page, { default_network: 'both', default_view: 'tree' });
  await settled(page);
  await expect(inCard(page, '.treehead')).toHaveText(['Zigbee', 'Thread']);
});

test('network switch changes the network shown', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  await pick(page, 'net', 'Thread');
  await expect(inCard(page, '.side')).toContainText('Direct to border router');
});

test('an integration that is missing shows a banner; the other network still renders', async ({ page }) => {
  await load(page, { default_network: 'both' }, '&fail=thread');
  await settled(page);
  await expect(inCard(page, '.banner.err')).toContainText('Thread');
  expect(await inCard(page, '.tree .row').count()).toBeGreaterThan(30);
});

test('a slow network does not hold back the other one', async ({ page }) => {
  await load(page, { default_network: 'both' }, '&slow=thread');
  await expect(inCard(page, '.banner.muted')).toContainText('Thread');
  expect(await inCard(page, '.tree .row').count()).toBeGreaterThan(30);
  await page.evaluate(() => (window as any).release());
  await settled(page);
  await expect(inCard(page, '.treehead')).toHaveText(['Zigbee', 'Thread']);
});

test('a non-admin user gets the admin message and no admin calls', async ({ page }) => {
  await load(page, { default_network: 'zigbee' }, '&admin=0');
  await settled(page);
  await expect(inCard(page, '.banner.err').first()).toContainText('administrator');
  expect(await page.evaluate(() => (window as any).calls.filter((c: string) => c === 'zha/devices' || c === 'otbr/info'))).toEqual([]);
});

test('rescan starts a ZHA scan and counts down', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  await settled(page);
  await pick(page, 'more', 'Rescan Zigbee');
  await expect(menuRow(page, /Rescan \d:\d\d/)).toBeVisible();
  expect(await page.evaluate(() => (window as any).calls.includes('zha/topology/update'))).toBe(true);
});

test('phone: filters in a sheet, pinned node in a bottom sheet', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 860 });
  await load(page, { default_network: 'zigbee' }, '&w=390&h=780');
  await settled(page);
  await expect(await openMenu(page, 'show')).toContainText('Weak links only');
  await inCard(page, '.sheet[data-for="show"] .x').click();
  await inCard(page, '.tree .row').nth(2).click();
  await expect(inCard(page, '.sheet .info.node')).toBeVisible();
});

test('polls while attached and visible; no poller is left after detaching', async ({ page }) => {
  await page.clock.install();
  await load(page, { default_network: 'zigbee', refresh_interval: 60 });
  await settled(page);
  const reads = () => page.evaluate(() => (window as any).calls.filter((c: string) => c === 'zha/devices').length);
  const first = await reads();
  await page.clock.runFor(61_000);
  await expect.poll(reads).toBe(first + 1);
  await page.evaluate(() => (window as any).el.remove());
  await page.clock.runFor(180_000);
  expect(await reads()).toBe(first + 1);
});

test('visual editor: form gets data and schema; a change emits config-changed with only that change', async ({ page }) => {
  await load(page, { default_network: 'zigbee' });
  const out = await page.evaluate(async () => {
    const Card = customElements.get('mesh-network-card') as any;
    const ed = Card.getConfigElement();
    ed.hass = (window as any).hass;
    ed.setConfig({ type: 'custom:mesh-network-card', default_view: 'circle' });
    document.body.appendChild(ed);
    await ed.updateComplete;
    const form = ed.shadowRoot.querySelector('ha-form');
    let emitted: any = null;
    ed.addEventListener('config-changed', (e: any) => (emitted = e.detail.config));
    form.dispatchEvent(new CustomEvent('value-changed', { detail: { value: { ...form.data, zigbee: { ...form.data.zigbee, good_lqi: 160 } } } }));
    return { names: form.schema.map((s: any) => s.name), view: form.data.default_view, label: form.computeLabel({ name: 'networks' }), emitted };
  });
  expect(out.names).toContain('networks');
  expect(out.view).toBe('circle');
  expect(out.label).toBe('Networks (leave empty to find them automatically)');
  expect(out.emitted).toEqual({ type: 'custom:mesh-network-card', default_view: 'circle', zigbee: { good_lqi: 160 } });
});
