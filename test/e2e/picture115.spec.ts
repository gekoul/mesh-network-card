import { expect, test, type Page } from '@playwright/test';
import { inCard, load, settled } from './helpers';

declare const Buffer: { from(x: string | number[]): never }; // Node's, for files made up here

// 1.15: a picture behind a floor. It is kept in Home Assistant's picture store (window.images in the harness), its id with the floor.
const zig = { networks: ['zigbee'], default_view: 'map' };
const KEY = 'mesh-network-card:floors:v1', PLAN = 'test/fixtures/floor-plan.svg';
const btn = (page: Page, c: string) => inCard(page, `.arrbar .${c}`);
const pic = (page: Page) => inCard(page, 'image.floorpic');
const saved = (page: Page): Promise<any[]> => page.evaluate((k) => Object.values((window as any).sysdata[k] ?? {}), KEY);
const images = (page: Page) => page.evaluate(() => Object.keys((window as any).images));
const slide = (page: Page, c: string, v: number) => inCard(page, `.slide.${c} input`).evaluate((e: HTMLInputElement, v) => { e.value = String(v); e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, v);
async function arrange(page: Page, extra = '', cfg: Record<string, unknown> = zig) {
  const errors = await load(page, cfg, extra);
  await settled(page);
  await inCard(page, '.nb.arrange').click();
  return errors;
}
async function add(page: Page, file: Parameters<ReturnType<typeof inCard>['setInputFiles']>[0] = PLAN) {
  await inCard(page, 'input[type=file]').setInputFiles(file);
}
async function save(page: Page) { await btn(page, 'save').click(); await expect(inCard(page, 'svg.arranging')).toHaveCount(0); }

test('a picture is added, saved in Home Assistant once, and shown behind the rooms', async ({ page }) => {
  const errors = await arrange(page);
  await add(page);
  await expect(pic(page)).toHaveCount(1);
  expect(await images(page)).toEqual([]); // not before Save
  const box = await pic(page).evaluate((e) => { const r = e.getBoundingClientRect(); return r.width / r.height; });
  expect(box).toBeCloseTo(924 / 656, 1);
  await save(page);
  const [id] = await images(page), [f] = await saved(page);
  expect(f.pic).toMatchObject({ id, show: 0.6, tint: true, light: true });
  expect(await page.evaluate(() => (window as any).uploaded)).toMatchObject({ type: 'image/png', name: 'mesh-network-card-floor.png' });
  // The walls of the picture stand for the boxes; the names stay.
  await expect(pic(page)).toHaveAttribute('opacity', '0.6');
  expect(await inCard(page, 'svg.rooms .room').first().evaluate((e) => getComputedStyle(e).stroke)).toBe('none');
  expect(await inCard(page, 'svg.rooms .rname').count()).toBeGreaterThan(3);
  // Saving again does not send it again.
  await inCard(page, '.nb.arrange').click();
  await save(page);
  expect(await images(page)).toEqual([id]);
  expect(errors).toEqual([]);
});

test('strength, size and theme colours, each one step of Undo', async ({ page }) => {
  await arrange(page);
  await add(page);
  await expect(pic(page)).toHaveAttribute('filter', 'url(#picink)');
  await slide(page, 'show', 30);
  await expect(pic(page)).toHaveAttribute('opacity', '0.3');
  const w = () => page.evaluate(() => (window as any).el._arr.plan.pic.box);
  const was = await w();
  await slide(page, 'size', 1500);
  const now = await w();
  expect(now[2]).toBe(1500); expect(now[2] / now[3]).toBeCloseTo(was[2] / was[3], 3); expect(now.slice(0, 2)).toEqual(was.slice(0, 2));
  await inCard(page, '.mr.tint').click();
  await expect(pic(page)).toHaveAttribute('filter', 'none');
  for (let i = 0; i < 3; i++) await btn(page, 'undo').click();
  expect(await w()).toEqual(was);
  await expect(pic(page)).toHaveAttribute('opacity', '0.6');
  await btn(page, 'undo').click();
  await expect(pic(page)).toHaveCount(0);
});

test('replaced or removed, the old picture is deleted from Home Assistant; Cancel leaves everything', async ({ page }) => {
  await arrange(page);
  await add(page);
  await save(page);
  const [first] = await images(page);
  await inCard(page, '.nb.arrange').click();
  await add(page);
  await btn(page, 'cancel').click();
  expect(await images(page)).toEqual([first]);
  await inCard(page, '.nb.arrange').click();
  await add(page);
  await expect(btn(page, 'undo')).toBeEnabled();
  await save(page);
  const [second, ...more] = await images(page);
  expect(more).toEqual([]); expect(second).not.toBe(first);
  await inCard(page, '.nb.arrange').click();
  await inCard(page, '.rmpic').click();
  await expect(pic(page)).toHaveCount(0);
  await save(page);
  await expect.poll(() => images(page)).toEqual([]);
  expect((await saved(page))[0].pic).toBeUndefined();
});

test('a file that is no picture, and an upload that fails, are said and lose nothing', async ({ page }) => {
  await arrange(page);
  await add(page, { name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(inCard(page, '.side [role=alert]')).toContainText('cannot be read');
  await add(page);
  await expect(inCard(page, '.side [role=alert]')).toHaveCount(0);
  await page.evaluate(() => { (window as any).uploadFails = 500; });
  await btn(page, 'save').click();
  await expect(inCard(page, '.banner.err')).toContainText('500');
  await expect(pic(page)).toHaveCount(1);
  // Then the floor cannot be saved: the picture is there already and is not sent a second time, and Cancel takes it away again.
  await page.evaluate(() => { (window as any).uploadFails = 0; const h = (window as any).hass, was = h.callWS.bind(h); h.callWS = (m: any) => m.type === 'frontend/set_system_data' ? Promise.reject({ message: 'disk full' }) : was(m); });
  await btn(page, 'save').click();
  await expect(inCard(page, '.banner.err')).toContainText('disk full');
  await btn(page, 'save').click();
  await expect(btn(page, 'save')).toBeEnabled();
  expect(await images(page)).toHaveLength(1);
  await btn(page, 'cancel').click();
  await expect.poll(() => images(page)).toEqual([]);
});

test('"Arrange this floor for me" keeps the picture', async ({ page }) => {
  await arrange(page);
  await add(page);
  await inCard(page, '.side .auto').click();
  await expect(pic(page)).toHaveCount(1);
  await save(page);
  await expect(pic(page)).toHaveCount(1);
});

test('a picture that is gone from Home Assistant: the boxes come back', async ({ page }) => {
  await arrange(page);
  await add(page);
  await save(page);
  // As after a reload: the floor still names a picture that somebody deleted.
  await page.evaluate(async () => { const el = (window as any).el, [f, p]: any = Object.entries(el._plans)[0]; el._plans = { [f]: { ...p, pic: { ...p.pic, id: 'c'.repeat(32) } } }; await el.updateComplete; });
  await expect(pic(page)).toHaveCount(0);
  expect(await inCard(page, 'svg.rooms .room').first().evaluate((e) => getComputedStyle(e).stroke)).not.toBe('none');
});

test('a large photo is made smaller, and what it says about place and camera is dropped', async ({ page }) => {
  await arrange(page);
  const jpg = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 4000; c.height = 1000;
    const g = c.getContext('2d')!; g.fillStyle = '#eee'; g.fillRect(0, 0, 4000, 1000);
    const b = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/jpeg'))).arrayBuffer());
    const note = [...'Exif\0\0SECRETPLACE'].map((x) => x.charCodeAt(0)); // an APP1 block right after the start
    return [...b.slice(0, 2), 0xff, 0xe1, 0, note.length + 2, ...note, ...b.slice(2)];
  });
  await add(page, { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg) });
  await expect(pic(page)).toHaveCount(1);
  await save(page);
  const r = await page.evaluate(async () => { const u = Object.values((window as any).images)[0] as string, i = new Image(); i.src = u; await i.decode(); return { w: i.naturalWidth, h: i.naturalHeight, text: new TextDecoder('latin1').decode(await (await fetch(u)).arrayBuffer()).includes('SECRETPLACE') }; });
  expect(r).toEqual({ w: 2400, h: 600, text: false });
});

test('without the picture store there is Arrange, but no picture', async ({ page }) => {
  await arrange(page, '&noimages=1');
  await expect(inCard(page, 'svg.arranging')).toBeVisible();
  await expect(inCard(page, 'input[type=file]')).toHaveCount(0);
});

test('without the side panel its controls are below the bar', async ({ page }) => {
  await arrange(page, '&w=640&h=800');
  await add(page);
  await expect(inCard(page, '.picbar .slide')).toHaveCount(2);
  const c = (await inCard(page, 'ha-card').boundingBox())!;
  for (const b of await inCard(page, '.picbar > *, .picbar button').all()) { const r = (await b.boundingBox())!; if (r) expect(r.x + r.width).toBeLessThanOrEqual(c.x + c.width); }
});

test('on a phone the picture is shown with the floor', async ({ page }) => {
  await arrange(page);
  await add(page);
  await save(page);
  await page.evaluate(() => { document.getElementById('w')!.style.width = '390px'; });
  await expect(inCard(page, 'ha-card.phone')).toBeVisible();
  await expect(pic(page)).toBeVisible();
});
