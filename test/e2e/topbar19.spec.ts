import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cardText, inCard, load, menuRow, openMenu, pick, settled } from './helpers';

// 1.9: one row of pull-downs on wide cards; on a phone the views are tabs at the bottom and the filters a sheet.
const phone = '&w=390&h=780';
const stats = (page: Page) => page.evaluate(() => {
  const el = (window as any).el;
  const sum = (k: string) => el._views.reduce((n: number, v: any) => n + v.topo.stats[k], 0);
  return { weak: sum('weakUplinks') as number, offline: sum('offline') as number };
});
const oneRow = (page: Page) => inCard(page, '.top .topbar > *').evaluateAll((els) => {
  const mid = els.filter((e) => (e as HTMLElement).offsetHeight).map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });
  return Math.max(...mid) - Math.min(...mid);
});
const fits = (page: Page) => page.evaluate(() => {
  const r = (window as any).el.shadowRoot, card = r.querySelector('ha-card').getBoundingClientRect();
  return [...r.querySelectorAll('.top *, .vtabs *, .lgbtn')].filter((e: any) => e.offsetWidth && (e.getBoundingClientRect().right > card.right + 1 || e.getBoundingClientRect().left < card.left - 1)).map((e: any) => e.className);
});

test.describe('wide', () => {
  test('one row: search, Network, View, Show, then Legend, Full screen and the menu', async ({ page }) => {
    await load(page, { default_view: 'circle' });
    await settled(page);
    await expect(inCard(page, '.topbar .nb .val')).toHaveText(['Both', 'Circle', 'Everything']);
    await expect(inCard(page, '.topbar input.search')).toHaveAttribute('placeholder', 'Find a device');
    await expect(inCard(page, '.topbar .lgbtn')).toHaveText('Legend');
    await expect(inCard(page, '.topbar .fsbtn')).toHaveText('Full screen');
    expect(await oneRow(page)).toBeLessThan(3);
    // Nothing else above the map: no filter row, no status line, no tabs.
    expect(await inCard(page, '.top').evaluate((e) => (e as HTMLElement).offsetHeight)).toBeLessThan(58);
    await expect(inCard(page, '.chips, .stat, .vtabs')).toHaveCount(0);
  });

  test('View: says what each view is for, marks the current one, picking closes it', async ({ page }) => {
    await load(page, { default_view: 'circle' });
    await settled(page);
    const btn = inCard(page, '[data-menu="view"]');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    const menu = await openMenu(page, 'view');
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.locator('.g')).toHaveText(['Tree', 'Columns', 'Circle', 'Web', 'Rooms']);
    await expect(menu.locator('em')).toHaveText(['every route, step by step', 'every link, by hops', 'the whole network', 'devices that hear each other', 'what is where, floor by floor']);
    await expect(menu.locator('.mr[aria-pressed="true"] .g')).toHaveText('Circle');
    await menuRow(page, 'Tree').click();
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
    await expect(inCard(page, '.tree .row').first()).toBeVisible();
    await expect(btn).toContainText('Tree');
    await expect(btn).toBeFocused();
  });

  test('Network: one row per network and All', async ({ page }) => {
    await load(page, {}, '&components=zha,matter,zwave_js');
    await settled(page);
    const menu = await openMenu(page, 'net');
    await expect(menu.locator('.g')).toHaveText(['Zigbee', 'Thread', 'Z-Wave', 'All']);
    await menuRow(page, 'Thread').click();
    await expect(inCard(page, '[data-menu="net"] .val')).toHaveText('Thread');
    await expect(inCard(page, '.side')).toContainText('Direct to border router');
  });

  test('keyboard: arrows move in the menu, Enter picks, Escape closes and returns to the button', async ({ page }) => {
    await load(page, { default_view: 'tree' });
    await settled(page);
    const btn = inCard(page, '[data-menu="view"]');
    await btn.focus();
    await page.keyboard.press('Enter');
    await expect(menuRow(page, 'Tree')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menuRow(page, 'Columns')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
    await expect(btn).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(inCard(page, 'svg.columns')).toBeVisible();
  });

  test('a click elsewhere closes the menu; opening another replaces it', async ({ page }) => {
    await load(page);
    await settled(page);
    await openMenu(page, 'view');
    await openMenu(page, 'show');
    await expect(inCard(page, '[data-for]')).toHaveCount(1);
    await page.mouse.click(2, 2); // outside the card
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
    await openMenu(page, 'show');
    await inCard(page, '.side').click({ position: { x: 20, y: 5 } });
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
  });

  test('Show: a floor adds a chip row that undoes it', async ({ page }) => {
    await load(page, { default_network: 'zigbee', default_view: 'circle' });
    await settled(page);
    const menu = await openMenu(page, 'show');
    await expect(menuRow(page, 'All floors')).toHaveAttribute('aria-pressed', 'true');
    const floor = (await menu.locator('.mr:has(.fdot) .g').nth(1).innerText()).trim();
    await menuRow(page, floor).click();
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
    await expect(inCard(page, '[data-menu="show"] .val')).toHaveText(floor);
    await expect(inCard(page, '[data-menu="show"] .cnt')).toHaveText('1');
    await expect(inCard(page, '.chips .pill.on')).toHaveText(new RegExp(floor));
    await expect(inCard(page, '.chips')).toContainText('Paler devices are on other floors');
    await inCard(page, '.chips .pill.on').click();
    await expect(inCard(page, '.chips')).toHaveCount(0);
    await expect(inCard(page, '[data-menu="show"] .val')).toHaveText('Everything');
  });

  test('Show: switches stay open, count the weak links, and Clear undoes all filters', async ({ page }) => {
    await load(page, { default_view: 'circle' });
    await settled(page);
    await openMenu(page, 'show');
    const weak = menuRow(page, 'Weak links only');
    await expect(weak).toHaveAttribute('role', 'switch');
    await expect(weak.locator('em')).toHaveText(String((await stats(page)).weak));
    await weak.click();
    await expect(weak).toHaveAttribute('aria-checked', 'true');
    const before = await inCard(page, 'svg.circle path.backup').count();
    await menuRow(page, 'Backup links').click();
    expect(await inCard(page, 'svg.circle path.backup').count()).toBeGreaterThan(before);
    // Backup links add to the map: not a filter, so no chip.
    await expect(inCard(page, '.chips .pill.on')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await inCard(page, '.chips .pill').filter({ hasText: /^\s*Clear\s*$/ }).click();
    await expect(inCard(page, '.chips')).toHaveCount(0);
  });

  test('the menu: refresh with its time, rescan with how long it takes', async ({ page }) => {
    await load(page, { default_network: 'zigbee' });
    await settled(page);
    const menu = await openMenu(page, 'more');
    await expect(menuRow(page, 'Refresh').locator('em')).toHaveText(/^updated \d/);
    await expect(menuRow(page, 'Rescan Zigbee').locator('em')).toHaveText('about 2 min');
    await expect(menu.locator('.g')).toContainText(['Refresh', 'Rescan Zigbee', 'Starter guide']);
    await expect(menu.locator('.mr')).toHaveCount(3);
    const n = await page.evaluate(() => ((window as any).calls.length));
    await menuRow(page, 'Refresh').click();
    await expect.poll(() => page.evaluate(() => (window as any).calls.length)).toBeGreaterThan(n);
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
  });

  test('a running scan is marked on the menu button when the menu is closed', async ({ page }) => {
    await load(page, { default_network: 'zigbee' });
    await settled(page);
    await expect(inCard(page, '[data-menu="more"] .dot')).toHaveCount(0);
    await pick(page, 'more', 'Rescan Zigbee');
    await expect(menuRow(page, /Rescan \d:\d\d/)).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(inCard(page, '[data-menu="more"] .dot')).toHaveCount(1);
  });

  test('hide: every key still removes its control', async ({ page }) => {
    await load(page, { default_view: 'circle', hide: ['network_switch', 'view_switch', 'search', 'legend', 'full_screen', 'rescan', 'guide'] });
    await settled(page);
    await expect(inCard(page, '[data-menu="net"], [data-menu="view"], input.search, .lgbtn, .fsbtn')).toHaveCount(0);
    await expect((await openMenu(page, 'more')).locator('.g')).toHaveText(['Refresh']);
    await load(page, { default_view: 'circle', hide: ['floor_filter'] });
    await settled(page);
    await expect((await openMenu(page, 'show')).locator('.g')).toHaveText(['Weak links only', 'Backup links']);
    await load(page, { default_view: 'tree', hide: ['floor_filter', 'weak_filter', 'collapse'] });
    await settled(page);
    await expect(inCard(page, '[data-menu="show"]')).toHaveCount(0);
  });

  test('panel hidden: a status line opens the details on request', async ({ page }) => {
    await load(page, { hide: ['info'] }, '&components=zha,matter&wifi=3&zchannel=15');
    await settled(page);
    await expect(inCard(page, '.side')).toHaveCount(0);
    await expect(inCard(page, '.stat')).toContainText('weak links');
    await expect(await openMenu(page, 'details')).toContainText('overlaps Wi-Fi channel 3');
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 430, height: 860 } });

  test('views are tabs at the bottom, networks buttons on top', async ({ page }) => {
    await load(page, { default_view: 'circle' }, phone);
    await settled(page);
    const tabs = inCard(page, '.vtabs button');
    await expect(tabs).toHaveText(['Tree', 'Columns', 'Circle', 'Web', 'Rooms']);
    await expect(tabs.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(inCard(page, '.topbar .seg.net button')).toHaveText(['Zigbee', 'Thread', 'Both']);
    await expect(inCard(page, '[data-menu="view"], [data-menu="net"], .sum, .notes, .legend')).toHaveCount(0);
    expect(await inCard(page, '.top').evaluate((e) => (e as HTMLElement).offsetHeight)).toBeLessThan(125);
    const [card, bar] = [await inCard(page, 'ha-card').boundingBox(), await inCard(page, '.vtabs').boundingBox()];
    expect(Math.abs(card!.y + card!.height - bar!.y - bar!.height)).toBeLessThan(2);
    for (const b of await inCard(page, '.vtabs button, .topbar .sq').all()) {
      const s = await b.boundingBox();
      expect(Math.min(s!.width, s!.height)).toBeGreaterThanOrEqual(44);
    }
    await tabs.nth(0).click();
    await expect(inCard(page, '.tree .row').first()).toBeVisible();
  });

  test('the status line counts weak links and offline devices and opens the details with the Wi-Fi note', async ({ page }) => {
    await load(page, {}, phone + '&components=zha,matter&wifi=3&zchannel=15');
    await settled(page);
    const s = await stats(page);
    await expect(inCard(page, '.stat')).toContainText(`${s.weak} weak links · ${s.offline} offline`);
    await inCard(page, '.stat').click();
    const sheet = inCard(page, '.sheet[data-for="details"]');
    await expect(sheet).toContainText('Routes');
    await expect(sheet).toContainText('overlaps Wi-Fi channel 3');
    // A device in the details opens in their place.
    await sheet.locator('.kv.noparent').first().click();
    await expect(sheet).toHaveCount(0);
    await expect(inCard(page, '.sheet .info.node')).toBeVisible();
  });

  test('Show is a sheet with floors and switches; a filter shows its chip', async ({ page }) => {
    await load(page, { default_network: 'zigbee' }, phone);
    await settled(page);
    const sheet = await openMenu(page, 'show');
    await expect(sheet).toHaveClass(/sheet/);
    await expect(sheet.locator('h4')).toHaveText('Show');
    await expect(menuRow(page, 'All floors')).toBeVisible();
    await menuRow(page, 'Weak links only').click();
    await sheet.locator('.x').click();
    await expect(inCard(page, '.chips .pill.on')).toContainText('Weak links only');
    await expect(inCard(page, '[data-menu="show"] .cnt')).toHaveText('1');
    await openMenu(page, 'show');
    await inCard(page, '.scrim').click({ position: { x: 10, y: 10 } });
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
  });

  test('search opens in place of the network buttons and closes again', async ({ page }) => {
    await load(page, { default_network: 'zigbee' }, phone);
    await settled(page);
    await expect(inCard(page, 'input.search')).toHaveCount(0);
    await inCard(page, '.findbtn').click();
    await expect(inCard(page, 'input.search')).toBeFocused();
    await inCard(page, 'input.search').fill('ROOM 12');
    await expect(inCard(page, '.row.hit').first()).toBeVisible();
    await inCard(page, '.findbtn').click();
    await expect(inCard(page, 'input.search')).toHaveCount(0);
    await expect(inCard(page, '.row.hit')).toHaveCount(0);
    await expect(inCard(page, '.topbar .seg.net')).toBeVisible();
  });

  test('the Legend button floats and does not cover the last row of the tree', async ({ page }) => {
    await load(page, { default_view: 'tree' }, phone);
    await settled(page);
    await inCard(page, '.view.tree').evaluate((v) => (v.scrollTop = v.scrollHeight));
    const lg = await inCard(page, '.lgbtn').boundingBox();
    const last = await inCard(page, '.tree [data-id]').last().boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(lg!.y);
    await inCard(page, '.lgbtn').click();
    await expect(inCard(page, '.sheet .lgp')).toBeVisible();
  });

  test('full screen is in the menu, and a close button is always in sight there', async ({ page }) => {
    await load(page, {}, phone);
    await settled(page);
    await pick(page, 'more', 'Full screen');
    await expect(inCard(page, 'dialog.fs')).toBeVisible();
    await expect(inCard(page, '[data-for]')).toHaveCount(0);
    await inCard(page, 'dialog.fs .fsbtn').click();
    await expect(inCard(page, 'dialog.fs')).toHaveCount(0);
    await expect(inCard(page, '[data-menu="more"]')).toBeFocused();
  });

  test('more than two networks: a pull-down instead of buttons', async ({ page }) => {
    await load(page, {}, phone + '&components=zha,matter,zwave_js');
    await settled(page);
    await expect(inCard(page, '.topbar .seg.net')).toHaveCount(0);
    await pick(page, 'net', 'Z-Wave');
    await expect(inCard(page, '[data-menu="net"] .val')).toHaveText('Z-Wave');
  });
});

test('status line: all good, and a warning when something else is wrong', async ({ page }) => {
  await load(page, {}, '&w=800');
  await settled(page);
  const set = (p: object) => page.evaluate(async (q) => {
    const el = (window as any).el;
    for (const v of el._views) { Object.assign(v.topo.stats, { weakUplinks: 0, offline: 0, hidden: 0, orphans: 0 }, q); v.g.warnings = []; }
    el.requestUpdate();
    await el.updateComplete;
  }, p);
  await set({});
  await expect(inCard(page, '.stat')).toContainText('All good');
  await expect(inCard(page, '.stat.ok')).toHaveCount(1);
  await set({ hidden: 1 });
  await expect(inCard(page, '.stat')).toContainText('Needs a look');
  await expect(inCard(page, '.stat.ok')).toHaveCount(0);
});

for (const lang of ['en', 'cs', 'de', 'el', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'sv'])
  for (const w of [320, 360, 390, 599, 600, 700, 899, 900, 1160])
    test(`everything fits in one row: ${lang}, card ${w} px`, async ({ page }) => {
      await load(page, { default_view: 'circle' }, `&w=${w + 32}&h=780&lang=${lang}`); // the harness pads the card by 16 px on each side
      await settled(page);
      expect(await fits(page)).toEqual([]);
      expect(await oneRow(page)).toBeLessThan(3);
      expect((await inCard(page, '.topbar').boundingBox())!.height).toBeGreaterThanOrEqual(w < 600 ? 44 : 32);
      const cut = await inCard(page, '.topbar .val, .topbar .seg button, .vtabs button').evaluateAll((e) => e.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent!.trim()));
      expect(cut).toEqual([]);
      if (w < 600) return;
      for (const m of ['view', 'show', 'more'] as const) {
        const menu = await (await openMenu(page, m)).boundingBox(), card = await inCard(page, 'ha-card').boundingBox();
        expect(menu!.x).toBeGreaterThanOrEqual(card!.x);
        expect(menu!.x + menu!.width).toBeLessThanOrEqual(card!.x + card!.width);
      }
    });

test('middle width: icon buttons, a status line, and the details over the map', async ({ page }) => {
  await load(page, {}, '&w=800&components=zha,matter&wifi=3&zchannel=15');
  await settled(page);
  await expect(inCard(page, '.topbar .lgbtn')).toHaveAttribute('aria-label', 'Legend');
  await expect(inCard(page, '.vtabs')).toHaveCount(0);
  await expect(await openMenu(page, 'details')).toContainText('overlaps Wi-Fi channel 3');
  await expect(inCard(page, '.overlay[data-for="details"]')).toBeVisible();
  expect(await cardText(page)).not.toContain('undefined');
});

test('Escape in full screen closes an open menu first', async ({ page }) => {
  await load(page);
  await settled(page);
  await inCard(page, '.fsbtn').click();
  await openMenu(page, 'show');
  await page.keyboard.press('Escape');
  await expect(inCard(page, '[data-for]')).toHaveCount(0);
  await expect(inCard(page, 'dialog.fs')).toHaveCount(1);
});

for (const [name, extra, menus] of [
  ['wide, dark', '&theme=dark', ['view', 'show', 'more']],
  ['wide, tinted light', '&theme=tint', ['view', 'show', 'more']],
  ['phone, tinted light', '&theme=tint' + phone, ['show', 'more', 'details']],
  ['phone, light', '&theme=light' + phone, ['show', 'more', 'details']],
] as const)
  test(`axe: menus open (${name})`, async ({ page }) => {
    await load(page, { default_view: 'circle' }, extra);
    await settled(page);
    for (const m of menus) {
      const menu = await openMenu(page, m);
      const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', 'button.pill.on']]).analyze();
      expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${m} ${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    }
  });
