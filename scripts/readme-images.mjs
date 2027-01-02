// The pictures in README.md, from the sanitised test fixtures. Usage: npm run build && node scripts/readme-images.mjs [names]
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const PORT = 8793;
const server = spawn(process.execPath, ['test/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const all = '&components=zha,matter,zwave_js';

/** Yesterday's data, as in test/e2e/insight16.spec.ts: two routers got worse, two sensors moved, one of them often; two low batteries. */
const yesterday = () => {
  const el = window.el, topo = el._state.zigbee.topo, nodes = [...el._state.zigbee.graph.nodes.values()];
  const H = 'mesh-network-card:history:v1', P = 'mesh-network-card:parents:v1';
  const h = JSON.parse(localStorage.getItem(H)), p = JSON.parse(localStorage.getItem(P));
  for (const s of [h.zigbee, p.zigbee]) for (const k of Object.keys(s)) s[k] = s[k].map((x) => [x[0] - 1, ...x.slice(1)]);
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const q = (n) => topo.plqi.get(n.id);
  const linked = (role) => nodes.filter((n) => n.role === role && n.available && topo.parent.get(n.id) && !topo.inferred.has(n.id) && q(n) >= 0);
  const worse = [linked('router').find((n) => q(n) < 80), linked('router').find((n) => q(n) >= 80 && q(n) < 150)];
  for (const n of worse) { const k = key(n.id, topo.parent.get(n.id)); h.zigbee[k] = [[(h.zigbee[k] ?? [[0]])[0][0], 250, 1]]; }
  const day = h.zigbee[key(worse[0].id, topo.parent.get(worse[0].id))][0][0];
  linked('end').slice(0, 2).forEach((n, i) => {
    const now = topo.parent.get(n.id), other = nodes.find((x) => x.role === 'router' && x.id !== now).id;
    p.zigbee[n.id] = i ? [[day, other]] : [[day - 2, now], [day - 1, other], [day, now], [day, other]];
  });
  localStorage.setItem(H, JSON.stringify(h));
  localStorage.setItem(P, JSON.stringify(p));
};
const batteries = () => {
  const hass = window.hass, el = window.el, states = { ...hass.states }, entities = { ...hass.entities };
  const ends = [...el._state.zigbee.graph.nodes.values()].filter((n) => n.role === 'end' && n.available && n.deviceId).slice(3, 5);
  ends.forEach((n, i) => {
    const id = `sensor.picture_battery_${i}`;
    entities[id] = { entity_id: id, device_id: n.deviceId };
    states[id] = { entity_id: id, state: String([9, 17][i]), attributes: { device_class: 'battery', unit_of_measurement: '%' } };
  });
  el.hass = { ...hass, states, entities };
};

const wide = { w: 1280, h: 800, scale: 1.5 }, phone = { w: 422, h: 832, scale: 2 };
/** Level 1 over the invented plan in test/fixtures/floor-plan.svg. */
const planned = async (l, page) => {
  await l('.nb.arrange').click(); await l('input[type=file]').setInputFiles('test/fixtures/floor-plan.svg'); await l('.floorpic').waitFor();
  await page.evaluate(() => {
    const at = { 'Room 07': [420, 200, 236, 456], 'Room 10': [656, 396, 268, 260], 'Room 01': [0, 0, 420, 376], 'Room 02': [656, 0, 268, 270], 'Room 03': [656, 270, 268, 126], 'Room 12': [420, 0, 236, 200], 'Room 11': [200, 376, 220, 280] };
    const el = window.el, a = el._arr, names = new Map(el._viewsOf(el._nets).flatMap((v) => [...v.g.nodes.values()].map((n) => [n.area?.id ?? '', n.area?.name])));
    a.set({ rooms: Object.fromEntries(Object.entries(a.plan.rooms).map(([id, r]) => [id, { ...r, box: at[names.get(id)] ?? r.box }])), pic: { ...a.plan.pic, box: [0, 0, 924, 656] } });
    el.requestUpdate();
  });
  await l('.arrbar .save').click(); await l('.nb.arrange').waitFor();
};
const SHOTS = [
  { file: 'dark-all-circle', ...wide, theme: 'ha-dark', cfg: { default_view: 'circle' }, extra: all },
  { file: 'light-zigbee-tree', ...wide, theme: 'ha-light', cfg: { default_network: 'zigbee' }, extra: all, act: (l) => l('.tree .row').nth(3).click() },
  { file: 'dark-web', ...wide, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'web' }, extra: all },
  { file: 'light-columns', ...wide, theme: 'ha-light', cfg: { default_network: 'zigbee', default_view: 'columns' }, extra: all, act: (l) => l('svg.columns .node.router').first().click() },
  { file: 'dark-changes', ...wide, scale: 1, theme: 'ha-dark', cfg: { networks: ['zigbee'] }, extra: '', seed: true },
  { file: 'dark-show-menu', ...wide, theme: 'ha-dark', cfg: { default_view: 'circle' }, extra: all, act: (l) => l('[data-menu="show"]').click() },
  { file: 'phone-tree-light', ...phone, theme: 'ha-light', cfg: { default_network: 'zigbee' }, extra: '&components=zha,matter', act: (l) => l('.tree .row').nth(4).click() },
  { file: 'phone-thread-circle-dark', ...phone, theme: 'ha-dark', cfg: { default_network: 'thread', default_view: 'circle' }, extra: '&components=zha,matter' },
  { file: 'phone-all-tree-light', ...phone, theme: 'ha-light', cfg: {}, extra: '&components=zha,matter' },
  { file: 'phone-web-dark', ...phone, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'web' }, extra: '&components=zha,matter' },
  { file: 'phone-web-zoom-dark', ...phone, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'web' }, extra: '&components=zha,matter', act: async (l) => {
    await l('[data-z="in"]').click(); await l('[data-z="in"]').click();
    await l('.view').evaluate((v) => { const c = v.querySelector('.node.root').getBoundingClientRect(), b = v.getBoundingClientRect(); v.scrollLeft += c.x - b.x - b.width / 2; v.scrollTop += c.y - b.y - b.height / 2; });
  } },
  { file: 'phone-columns-light', ...phone, theme: 'ha-light', cfg: { default_network: 'zigbee', default_view: 'columns' }, extra: '&components=zha,matter' },
  { file: 'dark-rooms', ...wide, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'map' }, extra: all },
  { file: 'dark-arrange', ...wide, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'map' }, extra: all, act: async (l) => { await l('.nb.arrange').click(); await l('.room').first().focus(); await l('.room').first().press('Enter'); } },
  { file: 'dark-floor-plan', ...wide, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'map' }, extra: all, act: planned },
  { file: 'phone-rooms-light', ...phone, theme: 'ha-light', cfg: { default_network: 'zigbee', default_view: 'map' }, extra: '&components=zha,matter' },
  { file: 'phone-rooms-device-dark', ...phone, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'map' }, extra: '&components=zha,matter', act: (l) => l('svg.rooms .node').filter({ hasText: 'Router 15' }).first().click() },
  { file: 'dark-guide', ...wide, theme: 'ha-dark', cfg: { default_network: 'zigbee', default_view: 'circle' }, extra: '&components=zha&small=8', act: (l) => l('[data-step="place"] .nb').filter({ hasText: 'Show me' }).click() },
  { file: 'phone-guide-light', ...phone, theme: 'ha-light', cfg: { default_network: 'zigbee' }, extra: '&components=zha&small=8', act: (l) => l('.gline').click() },
  { file: 'phone-guide-line-dark', ...phone, theme: 'ha-dark', cfg: { default_network: 'zigbee' }, extra: '&components=zha&small=8' },
].filter((s) => process.argv.length < 3 || process.argv.includes(s.file));
try {
  await Promise.all(SHOTS.map(async (s) => {
    const page = await browser.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale });
    const l = (sel) => page.locator(`mesh-network-card ${sel}`);
    const open = async (more = '') => {
      await page.goto(`http://localhost:${PORT}/test/harness.html?cfg=${encodeURIComponent(JSON.stringify(s.cfg))}&theme=${s.theme}&w=${s.w}&h=${s.h - 32}${s.extra}${more}`);
      await page.waitForFunction(() => { const r = window.el?.shadowRoot; return r && !r.querySelector('.banner.muted') && r.querySelector('.row, svg.mesh .node'); });
    };
    await open();
    if (s.seed) { await page.evaluate(yesterday); await open('&keephistory=1'); await page.evaluate(batteries); }
    await page.waitForTimeout(400);
    if (s.act) await s.act(l, page);
    await page.mouse.move(1, 1);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `images/${s.file}.png` });
    await page.close();
  }));
} finally {
  await browser.close();
  server.kill();
}
console.log(`${SHOTS.length} pictures in images/`);
