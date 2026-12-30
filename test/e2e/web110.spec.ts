import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closeMenu, inCard, load, menuRow, openMenu, pick, settled } from './helpers';

// 1.10: the Web and Columns views show every device and every connection.
const zig = (view: string) => ({ networks: ['zigbee'], default_view: view });
const phone = '&w=422&h=812';
const counts = (page: Page) => page.evaluate(() => {
  const el = (window as any).el, r = el.shadowRoot;
  const n = (f: (v: any) => number) => el._views.reduce((s: number, v: any) => s + f(v), 0);
  return {
    nodes: n((v) => v.g.nodes.size), links: n((v) => v.g.links.length),
    drawn: r.querySelectorAll('.view svg .node').length, routes: r.querySelectorAll('.view svg .uplink').length, backups: r.querySelectorAll('.view svg .backup').length,
    parents: n((v) => [...v.topo.parent.values()].filter(Boolean).length),
  };
});

for (const view of ['web', 'columns'])
  test.describe(view, () => {
    test('draws every device and every link', async ({ page }) => {
      const errors = await load(page, zig(view));
      await settled(page);
      const c = await counts(page);
      expect(c.drawn).toBe(c.nodes);
      expect(c.routes).toBe(c.parents);
      expect(c.routes + c.backups).toBeGreaterThanOrEqual(c.links);
      expect(errors).toEqual([]);
    });

    test('all networks at once: every device, nothing outside the map', async ({ page }) => {
      const errors = await load(page, { default_view: view }, '&components=zha,matter,zwave_js');
      await settled(page);
      await page.waitForFunction(() => (window as any).el._views.length === 3);
      const c = await counts(page);
      expect(c.drawn).toBe(c.nodes);
      expect(errors).toEqual([]);
    });

    test('Show switches the other links off and remembers it', async ({ page }) => {
      await load(page, { ...zig(view), remember_state: true });
      await settled(page);
      await openMenu(page, 'show');
      const sw = menuRow(page, 'Backup links');
      await expect(sw).toHaveAttribute('aria-checked', 'true');
      await sw.click();
      await expect(inCard(page, 'svg .backup')).toHaveCount(0);
      await expect(inCard(page, 'svg .uplink')).not.toHaveCount(0);
      expect(await page.evaluate(() => (window as any).el._links)).toBe(false);
      expect(await page.evaluate(() => Object.values(localStorage).some((s) => String(s).includes('"links":false')))).toBe(true);
      await closeMenu(page);
    });

    test('selecting a device lights its links and its route, and shows it in the panel', async ({ page }) => {
      await load(page, zig(view));
      await settled(page);
      const node = inCard(page, 'svg .node').filter({ hasText: 'Router 07' }).first();
      await node.click();
      await expect(inCard(page, '.side')).toContainText('Router 07');
      await expect(inCard(page, 'svg .backup.hot')).not.toHaveCount(0);
      await expect(inCard(page, 'svg .uplink.hot')).not.toHaveCount(0);
      await expect(inCard(page, 'svg .node.dim')).not.toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(inCard(page, 'svg .hot')).toHaveCount(0);
    });

    test('a floor filter pales the rest; arrow keys move between devices', async ({ page }) => {
      await load(page, zig(view));
      await settled(page);
      await pick(page, 'show', 'Level 0');
      await expect(inCard(page, 'svg .node.dim')).not.toHaveCount(0);
      const first = inCard(page, 'svg .node').first();
      await first.focus();
      const id = await first.getAttribute('data-id');
      await page.keyboard.press('ArrowDown');
      expect(await page.evaluate(() => (window as any).el.shadowRoot.activeElement?.dataset.id)).not.toBe(id);
    });

    for (const [name, extra] of [['dark', '&theme=dark'], ['tinted light', '&theme=tint'], ['phone', '&theme=light' + phone]] as const)
      test(`axe: no serious or critical violations (${name})`, async ({ page }) => {
        await load(page, { default_view: view }, extra);
        await settled(page);
        const r = await new AxeBuilder({ page }).include('mesh-network-card').exclude([['mesh-network-card', 'button.on']]).analyze();
        expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
      });

    test('phone: tapping a device opens its details', async ({ page }) => {
      await load(page, zig(view), phone);
      await settled(page);
      await inCard(page, 'svg .node.root').click();
      await expect(inCard(page, '.sheet')).toContainText('Coordinator');
    });
  });

test.describe('web only', () => {
  const at = (page: Page) => page.evaluate(() => Object.fromEntries([...(window as any).el.shadowRoot.querySelectorAll('svg.web .node')].map((n: any) => [n.dataset.id, n.getAttribute('transform')])));

  /** Draws the map, reloads it with other link values, and returns the connected devices whose place changed. */
  const reload = async (page: Page, lqi: (n: number) => number) => {
    await load(page, zig('web'));
    await settled(page);
    const before = await at(page);
    await page.route('**/test/fixtures/zha-house-a.json', async (r) => {
      const j = await (await r.fetch()).json();
      for (const d of j) for (const n of d.neighbors ?? []) n.lqi = String(lqi(Number(n.lqi)));
      await r.fulfill({ json: j });
    });
    await load(page, zig('web'), '&keephistory=1');
    await settled(page);
    const connected = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mesh-network-card:places:v2')!).zigbee));
    expect(connected.length).toBeGreaterThan(50);
    const after = await at(page);
    return { after, share: connected.filter((id) => after[id] !== before[id]).length / connected.length };
  };

  test('devices are in the same place after a reload with other link values', async ({ page }) => {
    expect((await reload(page, (n) => Math.max(1, n - 1))).share).toBe(0);
  });

  test('when many routes change most devices stay, until Rearrange', async ({ page }) => {
    const { after, share } = await reload(page, (n) => 255 - n);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(0.5);
    await pick(page, 'show', 'Rearrange');
    expect(await at(page)).not.toEqual(after);
  });

  for (const [name, extra] of [['wide', ''], ['phone', phone], ['small', '&w=632&h=460']] as const)
    test(`1.10.1: no route line crosses another, all names inside the map (${name})`, async ({ page }) => {
      await load(page, zig('web'), extra);
      await settled(page);
      const r = await page.evaluate(() => {
        const svg = (window as any).el.shadowRoot.querySelector('svg.web');
        const L: number[][] = [...svg.querySelectorAll('.uplink')].map((e: any) => e.getAttribute('d').match(/[\d.-]+/g).map(Number));
        const side = (a: number, b: number, c: number, d: number, e: number, f: number) => Math.sign((c - a) * (f - b) - (d - b) * (e - a));
        const same = (a: number, b: number, c: number, d: number) => Math.hypot(a - c, b - d) < 0.3;
        let cross = 0;
        L.forEach(([a, b, c, d], i) => L.slice(i + 1).forEach(([e, f, g, h]) => {
          if (same(a, b, e, f) || same(a, b, g, h) || same(c, d, e, f) || same(c, d, g, h)) return;
          if (side(a, b, c, d, e, f) !== side(a, b, c, d, g, h) && side(e, f, g, h, a, b) !== side(e, f, g, h, c, d)) cross++;
        }));
        const m = svg.getBoundingClientRect();
        const cut = [...svg.querySelectorAll('.label')].filter((t: any) => { const b = t.getBoundingClientRect(); return b.left < m.left - 2 || b.right > m.right + 2; }).map((t: any) => t.textContent);
        return { lines: L.length, cross, cut };
      });
      expect(r.lines).toBeGreaterThan(50);
      expect(r).toMatchObject({ cross: 0, cut: [] });
    });

  test('zoom: buttons enlarge the map, more names fit, fit goes back', async ({ page }) => {
    await load(page, zig('web'), phone);
    await settled(page);
    const width = () => inCard(page, 'svg.web').evaluate((e) => e.getBoundingClientRect().width);
    const names = () => inCard(page, 'svg.web .label').count();
    const [w, n] = [await width(), await names()];
    await expect(inCard(page, '.zoomer button[data-z="fit"]')).toHaveCount(0);
    await inCard(page, '.zoomer button[data-z="in"]').click();
    await inCard(page, '.zoomer button[data-z="in"]').click();
    expect(await width()).toBeGreaterThan(w * 1.8);
    expect(await names()).toBeGreaterThan(n);
    await inCard(page, '.zoomer button[data-z="fit"]').click();
    expect(await width()).toBe(w);
  });

  test('zoom: Ctrl and the wheel keep the point under the mouse; dragging pans and does not clear the selection', async ({ page }) => {
    await load(page, zig('web'));
    await settled(page);
    const node = inCard(page, 'svg.web .node.root');
    await node.click();
    const c = (await node.boundingBox())!;
    const [x, y] = [c.x + c.width / 2, c.y + c.height / 2];
    await page.mouse.move(x, y);
    await page.keyboard.down('Control');
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -120);
    await page.keyboard.up('Control');
    await expect.poll(() => page.evaluate(() => (window as any).el._zoom)).toBeGreaterThan(1.3);
    await page.waitForTimeout(100);
    const d = (await node.boundingBox())!;
    expect(Math.hypot(d.x + d.width / 2 - x, d.y + d.height / 2 - y)).toBeLessThan(60);
    const scroll = () => inCard(page, '.view').evaluate((v) => [v.scrollLeft, v.scrollTop]);
    await inCard(page, '.view').evaluate((v) => { v.scrollLeft = 40; v.scrollTop = 40; });
    const box = (await inCard(page, '.view').boundingBox())!;
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 330, box.y + 330, { steps: 4 });
    await page.mouse.up();
    expect(await scroll()).toEqual([10, 10]);
    await expect(inCard(page, '.side')).toContainText('Coordinator');
  });

  test('zoom: two fingers', async ({ page }) => {
    await load(page, zig('web'), phone);
    await settled(page);
    await page.evaluate(() => {
      const v = (window as any).el.shadowRoot.querySelector('.view');
      const fire = (type: string, d: number) => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(e, 'touches', { value: [{ clientX: 200 - d, clientY: 400 }, { clientX: 200 + d, clientY: 400 }] });
        v.dispatchEvent(e);
      };
      fire('touchstart', 40); fire('touchmove', 80); fire('touchend', 80);
    });
    await expect.poll(() => page.evaluate(() => (window as any).el._zoom)).toBeCloseTo(2, 1);
  });
});

test('columns: a heading for each step stays in sight while scrolling', async ({ page }) => {
  await load(page, zig('columns'), '&w=1192&h=460');
  await settled(page);
  const head = inCard(page, '.colhead');
  await expect(head).toContainText(/1 hop.*2 hops.*3 hops/s);
  const y = (await head.boundingBox())!.y;
  await inCard(page, '.view').evaluate((v) => (v.scrollTop = 200));
  expect(Math.abs((await head.boundingBox())!.y - y)).toBeLessThan(2);
});

test('columns: names do not overlap in a column', async ({ page }) => {
  await load(page, zig('columns'));
  await settled(page);
  const bad = await page.evaluate(() => {
    const b = [...(window as any).el.shadowRoot.querySelectorAll('svg.columns .label')].map((t: any) => t.getBoundingClientRect());
    let n = 0;
    b.forEach((p, i) => b.slice(i + 1).forEach((q) => { if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 2 && q.top < p.bottom - 2) n++; }));
    return n;
  });
  expect(bad).toBe(0);
});

test('five views in the menu and as tabs', async ({ page }) => {
  const names = ['Tree', 'Columns', 'Circle', 'Web', 'Rooms'];
  await load(page);
  await settled(page);
  await expect((await openMenu(page, 'view')).locator('.g')).toHaveText(names);
  await menuRow(page, 'Web').click();
  await expect(inCard(page, 'svg.web .node')).not.toHaveCount(0);
  await load(page, {}, phone);
  await settled(page);
  await expect(inCard(page, '.vtabs button')).toHaveText(names);
});

test('nothing lies under the zoom and Legend buttons', async ({ page }) => {
  for (const [cfg, extra] of [[zig('web'), phone], [{ default_view: 'web' }, '&components=zha,matter,zwave_js']] as const) {
    await load(page, cfg, extra);
    await settled(page);
    await page.waitForTimeout(300);
    const under = await page.evaluate(() => {
      const r = (window as any).el.shadowRoot;
      const b = [...r.querySelectorAll('.zoomer .nb, .lgbtn.float')].map((x: any) => x.getBoundingClientRect());
      return [...r.querySelectorAll('svg.web .node .shape')].filter((n: any) => { const p = n.getBoundingClientRect(); return b.some((q) => p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top); }).length;
    });
    expect(under).toBe(0);
  }
});

test('columns: a click on a name selects the device', async ({ page }) => {
  await load(page, zig('columns'));
  await settled(page);
  await inCard(page, 'svg.columns .label').filter({ hasText: 'Router 16' }).click();
  await expect(inCard(page, '.side h4').first()).toContainText('Router 16');
});

test('300 devices: Web, Columns and Rooms each draw within a second', async ({ page }) => {
  await load(page, { networks: ['zigbee'] });
  await settled(page);
  // The house, five times over.
  const ms = await page.evaluate(async () => {
    const el = (window as any).el, s = el._state.zigbee, g = s.graph;
    const nodes = new Map(g.nodes), links = [...g.links], routes = [...g.routes], childOf = new Map(g.childOf);
    const root = g.rootIds[0], id = (x: string, i: number) => (x === root ? x : `${x}#${i}`);
    for (let i = 1; i < 5; i++) {
      for (const [k, n] of g.nodes) if (k !== root) nodes.set(id(k, i), { ...n, id: id(k, i) });
      for (const l of g.links) links.push({ ...l, a: id(l.a, i), b: id(l.b, i) });
      for (const r of g.routes) routes.push({ ...r, from: id(r.from, i), nextHop: id(r.nextHop, i) });
      for (const [k, c] of g.childOf) childOf.set(id(k, i), c.map((x: any) => ({ ...x, parent: id(x.parent, i) })));
    }
    const T = s.topo, m = (o: Map<string, any>, f: (v: any, i: number) => any) => new Map([...o].flatMap(([k, v]) => [0, 1, 2, 3, 4].filter((i) => !i || k !== root).map((i) => [i ? id(k, i) : k, f(v, i)])));
    const ref = (v: any, i: number) => (v && i ? id(v, i) : v);
    el._state = { zigbee: { ...s, graph: { ...g, nodes, links, routes, childOf }, topo: { ...T, parent: m(T.parent, ref), plqi: m(T.plqi, (v) => v), hops: m(T.hops, (v) => v) } } };
    await el.updateComplete;
    const out: Record<string, number> = {};
    for (const v of ['web', 'columns', 'map']) {
      const t = performance.now();
      el._view = v;
      await el.updateComplete;
      await new Promise((r) => requestAnimationFrame(r));
      out[v] = Math.round(performance.now() - t);
      out[v + 'Nodes'] = el.shadowRoot.querySelectorAll('.view svg .node').length;
    }
    el._hover = [...nodes.keys()][20];
    const t = performance.now();
    await el.updateComplete;
    out.hover = Math.round(performance.now() - t);
    return out;
  });
  console.log(JSON.stringify(ms));
  expect(ms.webNodes).toBeGreaterThan(300);
  expect(ms.columnsNodes).toBe(ms.webNodes);
  expect(ms.web).toBeLessThan(1000);
  expect(ms.columns).toBeLessThan(1000);
  expect(ms.mapNodes).toBeGreaterThan(100); // one floor
  expect(ms.map).toBeLessThan(1000);
});
