import { expect, test, type Page } from '@playwright/test';
import { cardText, inCard, load, menuRow, openMenu, pick, settled } from './helpers';

// 1.14: the Rooms view shows one floor, its rooms, every device in its room, and the uplinks between them.
const zig = { networks: ['zigbee'], default_view: 'map' };
const phone = '&w=390&h=780';
const node = (page: Page, name: string) => inCard(page, 'svg.rooms .node').filter({ hasText: name }).first();
const floor = (page: Page) => inCard(page, '.floors .open');
/** Devices by the floor and room Home Assistant has them in, and where the card draws them. */
const drawn = (page: Page) => page.evaluate(() => {
  const el = (window as any).el, r = el.shadowRoot;
  const rooms = [...r.querySelectorAll('svg.rooms [role=group]')].map((g: any) => ({ name: g.querySelector('.rname title').textContent, ids: [...g.querySelectorAll('.node')].map((n: any) => n.dataset.id) }));
  const nodes = new Map(el._views.flatMap((v: any) => [...v.g.nodes.values()]).map((n: any) => [n.id, n]));
  const id = r.querySelector('.floors .open')?.dataset.floor ?? '';
  return { rooms, here: [...nodes.values()].filter((n: any) => (n.floor?.id ?? '') === id).length, wrong: rooms.flatMap((x) => x.ids.filter((i) => ((nodes.get(i) as any).area?.name ?? 'No area') !== x.name)) };
});
/** Everything that must not lie on something else: dots, names and floor markers. */
const overlaps = (page: Page) => page.evaluate(() => {
  const r = (window as any).el.shadowRoot, box = (e: any) => e.getBoundingClientRect();
  const hit = (a: any, b: any, d = 2) => a.left < b.right - d && b.left < a.right - d && a.top < b.bottom - d && b.top < a.bottom - d;
  const pairs = (l: any[]) => l.reduce((n, a, i) => n + l.slice(i + 1).filter((b) => hit(a, b)).length, 0);
  const names = [...r.querySelectorAll('svg.rooms .label')].map(box), dots = [...r.querySelectorAll('svg.rooms .shape')].map(box), marks = [...r.querySelectorAll('svg.rooms .pillbox')].map(box);
  const rooms = [...r.querySelectorAll('svg.rooms .room')].map(box), all = [...names, ...dots, ...marks];
  return {
    names: pairs(names), rooms: pairs(rooms), marks: pairs(marks), dots: names.reduce((n, a) => n + dots.filter((b) => hit(a, b)).length, 0), covered: marks.reduce((n, a) => n + names.filter((b) => hit(a, b, 4)).length, 0),
    outside: all.filter((a) => !rooms.some((b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1)).length,
  };
});
const NONE = { names: 0, rooms: 0, marks: 0, dots: 0, covered: 0, outside: 0 };

for (const [name, cfg, extra] of [['a wide card', zig, ''], ['a phone', zig, phone], ['all networks', { default_view: 'map' }, '&components=zha,matter,zwave_js']] as const)
  test(`every device is in its room, on every floor, with nothing overlapping: ${name}`, async ({ page }) => {
    const errors = await load(page, cfg, extra);
    await settled(page);
    let seen = 0;
    const tabs = await inCard(page, '.floors .nb').count();
    expect(tabs).toBeGreaterThan(2);
    for (let i = 0; i < tabs; i++) {
      await inCard(page, '.floors .nb').nth(i).click();
      const d = await drawn(page);
      expect(d.wrong).toEqual([]);
      expect(d.rooms.reduce((n, r) => n + r.ids.length, 0)).toBe(d.here);
      expect(await overlaps(page), `floor ${i}`).toEqual(NONE);
      seen += d.here;
    }
    expect(seen).toBe(await page.evaluate(() => (window as any).el._views.reduce((n: number, v: any) => n + v.g.nodes.size, 0)));
    expect(errors).toEqual([]);
  });

test('a floor marker leads to the device it connects through, on its floor', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await expect(floor(page)).toHaveText('Level 1');
  const mark = inCard(page, '.away').first();
  const to = await mark.getAttribute('data-to');
  await mark.click();
  await expect(floor(page)).not.toHaveText('Level 1');
  await expect(inCard(page, 'svg.rooms .node.sel')).toHaveAttribute('data-id', to!);
  // And with the keyboard.
  await inCard(page, '.floors .nb').first().click();
  await expect(inCard(page, 'svg.rooms .node.sel')).toHaveCount(0);
  await inCard(page, '.away').first().focus();
  await page.keyboard.press('Enter');
  await expect(floor(page)).not.toHaveText('Level 1');
});

test('selecting a device: its route, its backups only, and what it connects through', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await expect(inCard(page, 'svg.rooms .backup')).toHaveCount(0);
  await node(page, 'Router 15').click();
  await expect(inCard(page, '.side .through')).toContainText('Router 16, Room 12');
  await expect(inCard(page, 'svg.rooms .uplink.hot')).not.toHaveCount(0);
  await expect(inCard(page, 'svg.rooms .node.dim')).not.toHaveCount(0);
  const n = await inCard(page, 'svg.rooms .backup.hot').count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(6);
  await inCard(page, '.side .through').click();
  await expect(inCard(page, '.side h4')).toHaveText('Router 16');
});

test('search: the floors count the matches, Enter goes to the first one', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await inCard(page, 'input.search').fill('Router 07');
  await expect(inCard(page, '.floors .cnt')).toHaveText(['0', '1', '0']);
  await page.keyboard.press('Enter');
  await expect(floor(page)).toContainText('Level 0');
  await expect(inCard(page, 'svg.rooms .node.sel')).toHaveAttribute('aria-label', /^Router 07/);
});

test('the panel lists the rooms of the floor; a room lights up and goes off again', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  const rows = inCard(page, '.side .roomrow');
  await expect(rows).toHaveCount(7);
  await expect(rows.first()).toContainText('weak');
  const name = (await rows.nth(1).locator('span').innerText()).trim();
  await rows.nth(1).click();
  await expect(inCard(page, 'svg.rooms .room.on')).toHaveCount(1);
  await expect(inCard(page, '.pill.on').filter({ hasText: name })).toBeVisible();
  await expect(inCard(page, 'svg.rooms .node.dim')).not.toHaveCount(0);
  await rows.nth(1).click();
  await expect(inCard(page, 'svg.rooms .node.dim')).toHaveCount(0);
  await inCard(page, '.side .floorrow').first().click();
  await expect(floor(page)).toHaveText('Level 0');
  // Nothing of the whole network is lost.
  await inCard(page, '.side .whole summary').click();
  await expect(inCard(page, '.side .whole')).toContainText('Uplinks by floor');
});

test('router advice stays in the view and goes to the room', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await inCard(page, '.side .whole summary').click();
  const adv = inCard(page, '.side .adv').first(), name = (await adv.locator('b').innerText()).trim();
  await adv.click();
  await expect(inCard(page, 'svg.rooms .room.on')).toHaveCount(1);
  await expect(inCard(page, '.pill.on').filter({ hasText: name })).toBeVisible();
});

test('floor filter of another view, floor of this one: kept apart, and remembered', async ({ page }) => {
  await load(page, { ...zig, default_view: 'tree', remember_state: true });
  await settled(page);
  await pick(page, 'show', 'Level 0');
  await pick(page, 'view', 'Rooms');
  await expect(floor(page)).toHaveText('Level 0'); // opens where the other view was
  await expect(inCard(page, '.chips .pill')).toHaveCount(0);
  await expect((await openMenu(page, 'show')).locator('h5')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await inCard(page, '.floors .nb').nth(2).click();
  await page.reload();
  await settled(page);
  await expect(floor(page)).toHaveText('Level -1');
  await pick(page, 'view', 'Tree');
  await expect(inCard(page, '.chips .pill').first()).toContainText('Level 0');
});

test('a new scan with other links moves nothing; Rearrange works the places out again', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  const at = () => page.evaluate(() => [...(window as any).el.shadowRoot.querySelectorAll('svg.rooms .node')].map((n: any) => n.dataset.id + n.getAttribute('transform')).sort().join());
  const before = await at();
  await page.evaluate(async () => {
    const el = (window as any).el, s = el._state.zigbee, parent = new Map(s.topo.parent);
    for (const k of [...parent.keys()].slice(4, 24)) parent.set(k, s.graph.rootIds[0]);
    parent.set(s.graph.rootIds[0], null);
    el._state = { ...el._state, zigbee: { ...s, topo: { ...s.topo, parent } } };
    await el.updateComplete;
  });
  expect(await at()).toBe(before);
  await openMenu(page, 'show');
  await menuRow(page, 'Rearrange').click();
  await expect.poll(at).not.toBe(before);
});

test('phone: a tapped device stays in sight above its sheet', async ({ page }) => {
  await load(page, zig, phone);
  await settled(page);
  await inCard(page, '.floors .nb').nth(2).click();
  const last = inCard(page, 'svg.rooms .node').last();
  await last.click();
  const sheet = inCard(page, '.sheet');
  await expect(sheet).toBeVisible();
  await expect.poll(async () => { const [a, b, v] = [await last.boundingBox(), await sheet.boundingBox(), await inCard(page, '.view').boundingBox()]; return a!.y + a!.height <= b!.y && a!.y >= v!.y; }).toBe(true);
  await sheet.locator('.x').click();
  await expect(sheet).toHaveCount(0);
});

test('phone: the overview goes to a room and closes', async ({ page }) => {
  await load(page, zig, phone);
  await settled(page);
  const menu = await openMenu(page, 'details');
  await menu.locator('.roomrow').first().click();
  await expect(menu).toHaveCount(0);
  await expect(inCard(page, 'svg.rooms .room.on')).toHaveCount(1);
});

test('floor names, marker and overview are in the language of the card', async ({ page }) => {
  await load(page, { ...zig, language: 'el' });
  await settled(page);
  await expect(inCard(page, '.side')).toContainText('Συνδέσεις με άλλους ορόφους');
  expect(await cardText(page)).not.toMatch(/Within this floor|Whole network/);
});
