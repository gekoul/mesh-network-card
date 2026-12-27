import { expect, test } from '@playwright/test';
import { inCard, load } from './helpers';

/** Synthetic ZHA network (spec §10): 1 coordinator, 150 routers, 149 end devices, ~1500 neighbour links. */
function synthetic() {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ieee = (i: number) => `f0:0d:00:00:00:00:${((i >> 8) & 255).toString(16).padStart(2, '0')}:${(i & 255).toString(16).padStart(2, '0')}`;
  const nwk = (i: number) => (i === 0 ? 0 : 0x1000 + i);
  const hex = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
  const R = 150, E = 149;
  const devs: any[] = [];
  const nb = (j: number, rel: string, type: string) => ({ device_type: type, rx_on_when_idle: type === 'EndDevice' ? 'Off' : 'On', relationship: rel, extended_pan_id: 'f0:0d:f0:0d:f0:0d:f0:0d', ieee: ieee(j), nwk: hex(nwk(j)), permit_joining: 'Unknown', depth: '1', lqi: String(30 + Math.floor(rnd() * 220)) });
  for (let i = 0; i <= R + E; i++) {
    const router = i <= R, coord = i === 0;
    const neighbors: any[] = [];
    if (router) {
      for (let k = 0; k < 10; k++) { const j = Math.floor(rnd() * (R + 1)); if (j !== i) neighbors.push(nb(j, 'Sibling', j === 0 ? 'Coordinator' : 'Router')); }
      for (let e = R + 1; e <= R + E; e++) if ((e - R) % (R + 1) === i % (R + 1) || (e % R) === i) neighbors.push(nb(e, 'Child', 'EndDevice'));
    }
    devs.push({
      ieee: ieee(i), nwk: nwk(i), manufacturer: 'Synth', model: router ? 'R1' : 'E1', name: `Synth ${i}`, user_given_name: coord ? 'Coordinator' : `${router ? 'Router' : 'Sensor'} ${String(i).padStart(3, '0')}`,
      power_source: router ? 'Mains' : 'Battery', lqi: 30 + Math.floor(rnd() * 220), rssi: -60, last_seen: '2026-12-12T00:00:00', available: rnd() > 0.03,
      device_type: coord ? 'Coordinator' : router ? 'Router' : 'EndDevice', active_coordinator: coord, device_reg_id: `syn_${i}`, area_id: `room_${String(1 + (i % 30)).padStart(2, '0')}`,
      entities: [], neighbors, routes: coord ? Array.from({ length: 60 }, (_, k) => ({ dest_nwk: hex(nwk(1 + k * 2)), route_status: 'Active', memory_constrained: false, many_to_one: false, route_record_required: false, next_hop: hex(nwk(1 + ((k * 7) % R))) })) : [],
    });
  }
  return devs;
}

test('performance budget on a 300-node, ~1500-link graph (spec §10)', async ({ page }) => {
  const devs = synthetic();
  const links = devs.reduce((s, d) => s + d.neighbors.length, 0);
  expect(devs.length).toBe(300);
  expect(links).toBeGreaterThan(1400);
  await page.route('**/test/fixtures/zha-house-a.json', (r) => r.fulfill({ json: devs }));
  await load(page, { networks: ['zigbee'], default_view: 'tree' });
  await page.waitForFunction(() => (window as any).el.shadowRoot.querySelectorAll('.tree .row').length > 100);
  const first = await page.evaluate(() => new Promise<number>((res) => requestAnimationFrame(() => res(performance.now() - (window as any).tZha))));

  // Re-layout: tree → circle, measured from the click to the painted frame.
  const relayout = await page.evaluate(async () => {
    const r = (window as any).el.shadowRoot;
    r.querySelector('[data-menu="view"]').click();
    await (window as any).el.updateComplete;
    const btn = [...r.querySelectorAll('.mr')].find((b: any) => b.querySelector('.g').textContent.trim() === 'Circle') as HTMLElement;
    const t0 = performance.now();
    btn.click();
    await (window as any).el.updateComplete;
    return new Promise<number>((res) => requestAnimationFrame(() => res(performance.now() - t0)));
  });
  const svgEls = await page.evaluate(() => (window as any).el.shadowRoot.querySelectorAll('svg.circle *').length);
  // Hover re-layout: focus changes redraw the circle without re-creating nodes.
  const hover = await page.evaluate(async () => {
    const node = (window as any).el.shadowRoot.querySelectorAll('svg.circle g.node')[20];
    const t0 = performance.now();
    node.dispatchEvent(new MouseEvent('mouseenter'));
    await (window as any).el.updateComplete;
    return new Promise<number>((res) => requestAnimationFrame(() => res(performance.now() - t0)));
  });
  console.log(`perf: ${links} links; first render ${first.toFixed(0)} ms; tree→circle ${relayout.toFixed(0)} ms; hover ${hover.toFixed(0)} ms; ${svgEls} SVG elements`);
  test.info().annotations.push({ type: 'perf', description: JSON.stringify({ links, first, relayout, hover, svgEls }) });
  expect(await inCard(page, 'svg.circle g.node').count()).toBe(151);
  // Budgets (spec §10), with headroom for CI runners.
  expect(first).toBeLessThan(150 * 2);
  expect(relayout).toBeLessThan(150 * 2);
  expect(hover).toBeLessThan(50 * 2);
  expect(svgEls).toBeLessThan(2000);
});
