import { expect, test, type Page } from '@playwright/test';
import { inCard, load, menuRow, openMenu, settled } from './helpers';

// 1.15: Arrange mode of the Rooms view. The layout is kept in Home Assistant (window.sysdata in the harness).
const zig = { networks: ['zigbee'], default_view: 'map' };
const KEY = 'mesh-network-card:floors:v1';
const saved = (page: Page) => page.evaluate((k) => (window as any).sysdata[k] ?? null, KEY);
const room = (page: Page, i = 0) => inCard(page, 'svg.rooms .room').nth(i);
const btn = (page: Page, c: string) => inCard(page, `.arrbar .${c}`);
const box = async (page: Page, l: ReturnType<typeof room>) => (await l.boundingBox())!;
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number, drop = true) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 3 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 3 });
  if (drop) await page.mouse.up();
}
/** A spot of a room with nothing else on it: under its name. */
const grab = (b: { x: number; y: number }) => ({ x: b.x + 8, y: b.y + 24 });
async function arrange(page: Page, cfg: Record<string, unknown> = zig, extra = '') {
  const errors = await load(page, cfg, extra);
  await settled(page);
  await inCard(page, '.nb.arrange').click();
  await expect(inCard(page, 'svg.arranging')).toBeVisible();
  return errors;
}
/** By room id: where the boxes are, relative to the first and in parts of its width. */
const shape = (page: Page) => page.evaluate(() => {
  const el = (window as any).el, p = el._plans?.[el._roomCtx((k: string) => k, el._views).floor];
  return p && Object.fromEntries(Object.entries(p.rooms).map(([k, r]: any) => [k, r.box]));
});

test('arranging: a room moves with its devices, is saved in Home Assistant and read from there again', async ({ page }) => {
  const errors = await arrange(page);
  await expect(inCard(page, '.side h4')).toHaveText('Arrange Level 1');
  const id = await room(page).getAttribute('data-room'), r = inCard(page, `.room[data-room="${id}"]`);
  const b = await box(page, r);
  const near = await page.evaluate((id) => { const el = (window as any).el; return el._arr.last.order.get(id)[0]; }, id);
  const dev = inCard(page, `.node[data-id="${near}"]`), d = await box(page, dev);
  await drag(page, grab(b), 60, 60, false); // measured before the drop: then the sheet may grow
  const b2 = await box(page, r), d2 = await box(page, dev);
  await page.mouse.up();
  expect(b2.x - b.x).toBeGreaterThan(25);
  expect(Math.abs(d2.x - d.x - b2.x + b.x)).toBeLessThan(2);
  expect(Math.abs(d2.y - d.y - b2.y + b.y)).toBeLessThan(2);
  expect(await saved(page)).toBeNull(); // not before Save
  await btn(page, 'save').click();
  await expect(inCard(page, 'svg.arranging')).toHaveCount(0);
  const s = await saved(page);
  expect(Object.keys(s)).toHaveLength(1);
  expect(await shape(page)).toEqual(Object.fromEntries(Object.entries(Object.values<any>(s)[0].rooms).map(([k, r]: any) => [k, r.box])));
  await expect(inCard(page, '.nb.arrange')).toBeFocused();
  const was = await shape(page);
  await page.evaluate(async () => { const el = (window as any).el; el._plans = null; await el._load(); await el.updateComplete; });
  expect(await shape(page)).toEqual(was);
  // Rearrange is for the automatic layout only; the other floors keep it.
  await expect((await openMenu(page, 'show')).locator('.mr', { hasText: 'Rearrange' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await inCard(page, '.flist .nb').nth(1).click();
  await openMenu(page, 'show');
  await expect(menuRow(page, 'Rearrange')).toBeVisible();
  expect(errors).toEqual([]);
});

test('resize with a handle, undo, and cancel', async ({ page }) => {
  await arrange(page);
  const r = room(page), b = await box(page, r);
  await page.mouse.click(grab(b).x, grab(b).y);
  await expect(inCard(page, '.grip')).toHaveCount(8);
  const g = await box(page, inCard(page, '.grip.se'));
  await drag(page, { x: g.x + g.width / 2, y: g.y + g.height / 2 }, -60, -60);
  const b2 = await box(page, r);
  expect(b2.width).toBeLessThan(b.width - 30); expect(b2.height).toBeLessThan(b.height - 30);
  expect(Math.abs(b2.x - b.x)).toBeLessThan(2); expect(Math.abs(b2.y - b.y)).toBeLessThan(2); // but for its thicker line
  await btn(page, 'undo').click();
  expect(Math.abs((await box(page, r)).width - b.width)).toBeLessThan(2);
  await expect(btn(page, 'undo')).toBeDisabled();
  await drag(page, grab(b), 60, 60);
  await btn(page, 'cancel').click();
  await expect(inCard(page, 'svg.arranging')).toHaveCount(0);
  expect(await saved(page)).toBeNull();
});

test('a device is dragged within its room, never out of it', async ({ page }) => {
  await arrange(page);
  const dev = inCard(page, 'svg.rooms .node').first(), id = await dev.getAttribute('data-id'), d = await box(page, dev);
  const home = await page.evaluate((id) => { const L = (window as any).el._arr.last; return [...L.order].find(([, l]: any) => l.includes(id))[0]; }, id);
  await drag(page, { x: d.x + d.width / 2, y: d.y + d.height / 2 }, 2000, 2000);
  const n = await box(page, dev.locator('.shape')), b = await box(page, inCard(page, `.room[data-room="${home}"]`));
  expect(n.x + n.width).toBeLessThanOrEqual(b.x + b.width); expect(n.y + n.height).toBeLessThanOrEqual(b.y + b.height);
  await expect(inCard(page, '.picked')).toHaveCount(1);
  await btn(page, 'save').click();
  await expect.poll(async () => Object.values<any>(await saved(page) ?? { x: { rooms: {} } })[0].rooms[home]?.at[id!]).toEqual([1, 1]);
});

test('keyboard: move, resize, Ctrl+Z, and Escape one step at a time', async ({ page }) => {
  await arrange(page);
  const r = room(page), b = await box(page, r);
  await r.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await box(page, r)).y).toBeGreaterThan(b.y + 5);
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(async () => (await box(page, r)).width).toBeLessThan(b.width - 5);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  await expect.poll(async () => Math.abs((await box(page, r)).y - b.y)).toBeLessThan(2);
  const dev = inCard(page, 'svg.rooms .node').first(), d = await box(page, dev);
  await dev.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await box(page, dev)).x).not.toBeCloseTo(d.x, 0);
  await page.keyboard.press('Escape'); // lets go
  await expect(inCard(page, '.room.on')).toHaveCount(0);
  await page.keyboard.press('Escape'); // there are changes: stays
  await expect(inCard(page, 'svg.arranging')).toBeVisible();
  await btn(page, 'undo').click();
  await r.focus();
  await page.keyboard.press('Escape');
  await expect(inCard(page, 'svg.arranging')).toHaveCount(0);
});

test('"Arrange this floor for me" and Save give the floor back to the automatic layout', async ({ page }) => {
  await arrange(page);
  await btn(page, 'save').click();
  await expect.poll(() => saved(page).then((s) => Object.keys(s ?? {}).length)).toBe(1);
  await inCard(page, '.nb.arrange').click();
  await inCard(page, '.side .auto').click();
  await expect(inCard(page, '.side .note')).toContainText('automatic layout');
  await btn(page, 'save').click();
  await expect.poll(() => saved(page)).toEqual({});
  await openMenu(page, 'show');
  await expect(menuRow(page, 'Rearrange')).toBeVisible();
});

test('a failed save keeps the changes and says so', async ({ page }) => {
  await arrange(page);
  await drag(page, grab(await box(page, room(page))), 60, 60);
  await page.evaluate(() => { const h = (window as any).hass, was = h.callWS.bind(h); h.callWS = (m: any) => m.type === 'frontend/set_system_data' ? Promise.reject({ message: 'disk full' }) : was(m); });
  await btn(page, 'save').click();
  await expect(inCard(page, '.banner.err')).toContainText('disk full');
  await expect(btn(page, 'undo')).toBeEnabled();
  await expect(inCard(page, 'svg.arranging')).toBeVisible();
});

test('a refresh and a change of state while arranging lose nothing; the top bar is off', async ({ page }) => {
  await arrange(page);
  const r = room(page);
  await drag(page, grab(await box(page, r)), 60, 60);
  const b = await box(page, r);
  await page.evaluate(async () => { const el = (window as any).el; await el._load(); await el.updateComplete; });
  expect(await box(page, r)).toEqual(b);
  expect(await inCard(page, '.top').evaluate((e: any) => e.inert)).toBe(true);
  // A drag under way too.
  await drag(page, grab(b), 40, 0, false);
  await page.evaluate(async () => { const el = (window as any).el; await el._load(); await el.updateComplete; });
  await page.mouse.up();
  expect((await box(page, r)).x).not.toBeCloseTo(b.x, 0);
});

test('the same layout whichever networks are shown, and on every size', async ({ page }) => {
  const all = { default_view: 'map' };
  await arrange(page, all, '&components=zha,matter,zwave_js');
  await drag(page, grab(await box(page, room(page))), 60, 60);
  await btn(page, 'save').click();
  await expect(inCard(page, 'svg.arranging')).toHaveCount(0);
  const at = () => page.evaluate(() => Object.fromEntries([...(window as any).el.shadowRoot.querySelectorAll('svg.rooms .node')].map((n: any) => [n.dataset.id, n.getAttribute('transform')])));
  const both = await at();
  await page.evaluate(async () => { const el = (window as any).el; el._set({ mode: 'zigbee' }); await el.updateComplete; });
  const one = await at();
  expect(Object.keys(one).length).toBeLessThan(Object.keys(both).length);
  for (const [id, t] of Object.entries(one)) expect(t).toBe(both[id]);
  // On a phone: the same rooms, wider than the screen, and a device picked is brought in sight.
  await page.evaluate(() => { document.getElementById('w')!.style.width = '390px'; });
  await expect(inCard(page, 'ha-card.phone')).toBeVisible();
  await expect(inCard(page, '.nb.arrange')).toHaveCount(0);
  const v = inCard(page, '.view');
  expect(await v.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(50);
  const far = await page.evaluate(() => [...(window as any).el.shadowRoot.querySelectorAll('svg.rooms .node')].sort((a: any, b: any) => b.getBoundingClientRect().x - a.getBoundingClientRect().x)[0].dataset.id);
  await page.evaluate((id) => { (window as any).el._pin = id; }, far);
  await expect.poll(async () => { const [a, b] = [await box(page, v), await box(page, inCard(page, `.node[data-id="${far}"]`))]; return b.x > a.x && b.x + b.width < a.x + a.width; }).toBe(true);
  await expect.poll(async () => (await box(page, inCard(page, '.floors'))).x).toBeGreaterThanOrEqual((await box(page, v)).x - 1);
});

test('names and dots do not cover each other in a floor arranged by hand', async ({ page }) => {
  await arrange(page);
  await btn(page, 'save').click();
  await expect(inCard(page, 'svg.arranging')).toHaveCount(0);
  const r = await page.evaluate(() => {
    const q = (s: string) => [...(window as any).el.shadowRoot.querySelectorAll(s)].map((e: any) => e.getBoundingClientRect()), hit = (a: any, b: any) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
    const n = q('svg.rooms .label'), d = q('svg.rooms .shape'), m = q('svg.rooms .pillbox');
    return { names: n.length, devices: d.length, marks: m.length, over: n.filter((a, i) => n.slice(i + 1).some((b) => hit(a, b)) || d.some((b) => hit(a, b))).length, covered: m.filter((a, i) => m.slice(i + 1).some((b) => hit(a, b)) || n.some((b) => hit(a, b)) || d.some((b) => hit(a, b))).length };
  });
  expect(r.over).toBe(0);
  expect(r.marks).toBeGreaterThan(3);
  expect(r.covered).toBe(0);
  expect(r.names).toBe(r.devices);
});

test('no Arrange button where the layout cannot be kept, on a phone, or when hidden', async ({ page }) => {
  for (const [cfg, extra] of [[zig, '&nobaseline=1'], [zig, '&w=390&h=780'], [{ ...zig, hide: ['arrange'] }, '']] as const) {
    await load(page, cfg, extra);
    await settled(page);
    await expect(inCard(page, 'svg.rooms .node').first()).toBeVisible();
    await expect(inCard(page, '.nb.arrange')).toHaveCount(0);
  }
});

test('between a phone and a wide card everything is in the bar', async ({ page }) => {
  await arrange(page, zig, '&w=760&h=800');
  await expect(btn(page, 'snap')).toHaveAttribute('aria-checked', 'true');
  await btn(page, 'snap').click();
  await expect(btn(page, 'snap')).toHaveAttribute('aria-checked', 'false');
  await expect(inCard(page, '.arrbar .auto')).toBeVisible();
  const c = await box(page, inCard(page, 'ha-card')), s = await box(page, btn(page, 'save'));
  expect(s.x + s.width).toBeLessThanOrEqual(c.x + c.width);
});

test('narrow card, long words: Undo, Cancel and Save stay in one row at the right', async ({ page }) => {
  await arrange(page, { ...zig, language: 'de' }, '&w=640&h=800');
  const [u, x, s, c] = await Promise.all(['undo', 'cancel', 'save'].map((b) => box(page, btn(page, b))).concat(box(page, inCard(page, 'ha-card'))));
  expect(x.y).toBeCloseTo(u.y, 0); expect(s.y).toBeCloseTo(u.y, 0);
  expect(c.x + c.width - s.x - s.width).toBeLessThan(30);
});

test('full screen: Escape leaves Arrange mode first', async ({ page }) => {
  await load(page, zig);
  await settled(page);
  await inCard(page, '.fsbtn').click();
  await inCard(page, 'dialog .nb.arrange').click();
  await expect(inCard(page, 'dialog svg.arranging')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inCard(page, 'dialog svg.arranging')).toHaveCount(0);
  await expect(inCard(page, 'dialog.fs')).toBeVisible();
});

test('the box of devices without an area moves with the keyboard too, and Escape lets go of it first', async ({ page }) => {
  await load(page, { default_view: 'map' }, '&components=zha,matter,zwave_js');
  await settled(page);
  await inCard(page, '.flist .nb').last().click();
  await inCard(page, '.nb.arrange').click();
  const r = inCard(page, '.room[data-room=""]'), b = await box(page, r);
  await r.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await box(page, r)).y).toBeGreaterThan(b.y + 5);
  await btn(page, 'undo').click();
  await r.focus();
  await page.keyboard.press('Enter');
  await expect(inCard(page, '.room.on')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(inCard(page, 'svg.arranging')).toBeVisible();
  await expect(inCard(page, '.room.on')).toHaveCount(0);
});

test('touch: one finger drags a room, a second finger does not disturb it', async ({ page }) => {
  await arrange(page);
  const r = room(page), b = await box(page, r), p = grab(b), cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...pts: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [p.x, p.y]);
  await touch('touchMove', [p.x + 30, p.y + 30]);
  await touch('touchMove', [p.x + 60, p.y + 60]);
  await expect.poll(async () => (await box(page, r)).x).toBeGreaterThan(b.x + 25);
  await page.waitForTimeout(100);
  const held = await box(page, r);
  await touch('touchStart', [p.x + 60, p.y + 60], [p.x + 300, p.y + 200]);
  await touch('touchMove', [p.x + 60, p.y + 60], [p.x + 330, p.y + 260]);
  await page.waitForTimeout(100);
  expect(await box(page, r)).toEqual(held);
  await touch('touchEnd');
  await expect(btn(page, 'undo')).toBeEnabled();
});
