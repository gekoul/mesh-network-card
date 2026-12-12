#!/usr/bin/env node
// Turns raw captures of a live Home Assistant into fixtures that are safe to publish.
//
//   node scripts/sanitise-fixtures.mjs <raw-dir> --br-ext <hex> [--name house-a]
//
// <raw-dir> holds (never commit these; .gitignore blocks *.raw.json):
//   zha-devices.raw.json         result of WS zha/devices            ({ result: [...] } or [...])
//   matter-diagnostics.raw.json  Matter config entry diagnostics     (nodes at diagnostics.data.data.server.nodes)
//   matter-devices.raw.json      device registry, Matter devices     ({ devices: [...] })
//   registry.raw.json            { floors: [{floor_id,name,level}], areas: [{area_id,name,floor_id}] }
// --br-ext is the border router's extended address (from otbr/info), used to fake it consistently.
//
// Allowlist, not denylist: each fixture is rebuilt from the fields the adapters read. Names become "Router 01" /
// "Sensor 01", areas "Room 01", floors "Level <n>" (structure and levels kept), IEEE and extended addresses become stable
// fakes, ids are replaced. Topology (nwk, rloc16, router ids, LQI, routes, partitions) is kept as captured.
// Before writing, every real name, id and address from the input is searched for in the output; any hit aborts.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const dir = args[0];
const brExt = (opt('--br-ext', '') || '').toLowerCase().replace(/[^0-9a-f]/g, '');
const name = opt('--name', 'house-a');
const out = opt('--out', 'test/fixtures');
if (!dir || brExt.length !== 16) {
  console.error('usage: node scripts/sanitise-fixtures.mjs <raw-dir> --br-ext <16 hex digits> [--name house-a] [--out test/fixtures]');
  process.exit(2);
}
const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const pad = (n) => String(n).padStart(2, '0');
const forbidden = new Set();
const ban = (s) => { if (typeof s === 'string' && s.trim().length >= 4) forbidden.add(s.trim().toLowerCase()); };

// ---------- registry: floors and areas ----------
const reg = read('registry.raw.json');
const floors = [...reg.floors].sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
const floorMap = {};
const outFloors = floors.map((f, i) => {
  ban(f.floor_id); ban(f.name);
  const id = `level_${i}`;
  floorMap[f.floor_id] = id;
  return { floor_id: id, name: `Level ${f.level ?? i}`, level: f.level ?? null };
});
const areaMap = {};
let ai = 0;
const outAreas = [];
for (const f of [...floors, { floor_id: null }]) {
  for (const a of reg.areas.filter((x) => (x.floor_id ?? null) === f.floor_id)) {
    ban(a.area_id); ban(a.name);
    const id = `room_${pad(++ai)}`;
    areaMap[a.area_id] = id;
    outAreas.push({ area_id: id, name: `Room ${pad(ai)}`, floor_id: f.floor_id ? floorMap[f.floor_id] : null });
  }
}
const mapArea = (a) => (a == null ? null : areaMap[a] ?? (ban(a), null));

// ---------- shared naming: "Prefix - Short" keeps its shape ----------
const groupMap = {};
const counters = {};
function fakeName(real, kind) {
  ban(real);
  counters[kind] = (counters[kind] || 0) + 1;
  const short = `${kind} ${pad(counters[kind])}`;
  if (typeof real === 'string' && real.includes(' - ')) {
    const pre = real.split(' - ')[0].trim();
    ban(pre);
    groupMap[pre] ??= `Group ${pad(Object.keys(groupMap).length + 1)}`;
    return `${groupMap[pre]} - ${short}`;
  }
  return short;
}

// ---------- Zigbee (zha/devices) ----------
const zraw = read('zha-devices.raw.json');
const zdevs = Array.isArray(zraw) ? zraw : zraw.result;
const ieeeMap = {};
let ieeeN = 0;
const fakeIeee = (real) => {
  if (!real) return real;
  const k = real.toLowerCase();
  if (!ieeeMap[k]) {
    ban(k);
    const n = ++ieeeN;
    ieeeMap[k] = `f0:0d:00:00:00:00:${(n >> 8).toString(16).padStart(2, '0')}:${(n & 255).toString(16).padStart(2, '0')}`;
  }
  return ieeeMap[k];
};
const FAKE_EPID = 'f0:0d:f0:0d:f0:0d:f0:0d';
const order = [...zdevs].sort((a, b) => rank(a) - rank(b));
function rank(d) { return d.device_type === 'Coordinator' ? 0 : d.device_type === 'Router' ? 1 : 2; }
order.forEach((d) => fakeIeee(d.ieee));
const zOut = order.map((d, i) => {
  ban(d.user_given_name); ban(d.device_reg_id);
  for (const nb of d.neighbors || []) if (nb.extended_pan_id) ban(nb.extended_pan_id);
  const kind = d.device_type === 'Coordinator' ? 'Coordinator' : d.device_type === 'Router' ? 'Router' : 'Sensor';
  const label = kind === 'Coordinator' ? 'Coordinator' : fakeName(d.user_given_name || null, kind);
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const domains = [...new Set((d.entities || []).map((e) => String(e.entity_id).split('.')[0]))];
  for (const e of d.entities || []) ban(String(e.entity_id).split('.')[1]);
  return {
    ieee: fakeIeee(d.ieee),
    nwk: d.nwk,
    manufacturer: d.manufacturer,
    model: d.model,
    name: [d.manufacturer, d.model].filter(Boolean).join(' '),
    user_given_name: kind === 'Coordinator' ? null : label,
    power_source: d.power_source,
    lqi: d.lqi,
    rssi: d.rssi,
    last_seen: d.last_seen,
    available: d.available,
    device_type: d.device_type,
    active_coordinator: d.active_coordinator,
    device_reg_id: `zdev_${pad(i + 1)}`,
    area_id: mapArea(d.area_id),
    entities: domains.map((dom) => ({ entity_id: `${dom}.${slug}` })),
    neighbors: (d.neighbors || []).map((n) => ({
      device_type: n.device_type,
      rx_on_when_idle: n.rx_on_when_idle,
      relationship: n.relationship,
      extended_pan_id: FAKE_EPID,
      ieee: fakeIeee(n.ieee),
      nwk: n.nwk,
      permit_joining: n.permit_joining,
      depth: n.depth,
      lqi: n.lqi,
    })),
    routes: (d.routes || []).map((r) => ({
      dest_nwk: r.dest_nwk,
      route_status: r.route_status,
      memory_constrained: r.memory_constrained,
      many_to_one: r.many_to_one,
      route_record_required: r.route_record_required,
      next_hop: r.next_hop,
    })),
  };
});
// zha/devices order is not meaningful; keep the original order of the capture so fixtures diff cleanly.
const byIeee = Object.fromEntries(zOut.map((d) => [d.ieee, d]));
const zFixture = zdevs.map((d) => byIeee[fakeIeee(d.ieee)]);

// ---------- Thread (Matter) ----------
const mdiag = read('matter-diagnostics.raw.json');
const nodes = mdiag.diagnostics?.data?.data?.server?.nodes ?? mdiag.data?.server?.nodes ?? mdiag.nodes;
const nodeList = Array.isArray(nodes) ? nodes : Object.values(nodes);
const mdevs = read('matter-devices.raw.json').devices;
const fabricOf = (s) => /^deviceid_([0-9A-F]+)-/i.exec(s)?.[1];
const FAKE_FABRIC = 'F00DF00DF00DF00D';
const entryIds = new Set();
const devByNode = {};
for (const d of mdevs) {
  const ident = (d.identifiers || []).map((x) => x[1]).find((s) => typeof s === 'string' && s.startsWith('deviceid_'));
  if (!ident) continue;
  ban(fabricOf(ident));
  devByNode[parseInt(ident.split('-')[1], 16)] = d;
  for (const e of d.config_entries || []) entryIds.add(e);
}
entryIds.forEach(ban);
const extHex = (b64) => Buffer.from(b64, 'base64').toString('hex');
const toNum = (hex) => Number(BigInt('0x' + hex));
// Fakes differ in high bits so they stay distinct after the same float rounding the real addresses suffer.
const fakeExt = (n) => (0xf00d000000000000n + BigInt(n) * 0x100000000n).toString(16);
const extMap = new Map(); // float value of the real address -> fake hex
let extN = 0;
const fakeFor = (hex) => {
  ban(hex);
  const k = toNum(hex);
  if (!extMap.has(k)) extMap.set(k, fakeExt(++extN));
  return extMap.get(k);
};
const brFake = fakeFor(brExt);
for (const n of nodeList) { const b = n.attributes?.['0/51/0']?.[0]?.['4']; if (b) fakeFor(extHex(b)); }
const fakeEntryExt = (v) => {
  if (typeof v !== 'number') return v;
  if (!extMap.has(v)) extMap.set(v, fakeExt(++extN));
  return toNum(extMap.get(v));
};
const keep = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
const NB_KEYS = ['0', '1', '2', '5', '6', '7', '8', '11', '13'];
const RT_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ROLE_KIND = { 2: 'Sensor', 3: 'Sensor', 4: 'Router', 5: 'Router', 6: 'Router' };
const tNodes = [];
const tDevs = [];
const sortedNodes = [...nodeList].sort((a, b) => a.node_id - b.node_id);
sortedNodes.forEach((n, i) => {
  const a = n.attributes || {};
  const d = devByNode[n.node_id];
  const id = `mdev_${pad(i + 1)}`;
  const kind = ROLE_KIND[a['0/53/1']] || 'Sensor';
  const real = d ? d.name_by_user || d.name : null;
  if (d) { ban(d.id); ban(d.name_by_user); ban(d.serial_number); }
  const label = fakeName(real, `Thread ${kind}`);
  const own = a['0/51/0']?.[0]?.['4'];
  const attrs = {
    '0/53/0': a['0/53/0'],
    '0/53/1': a['0/53/1'],
    '0/53/2': a['0/53/2'] == null ? null : 'MeshNet',
    '0/53/7': (a['0/53/7'] || []).map((e) => ({ ...keep(e, NB_KEYS), 0: fakeEntryExt(e['0']) })),
    '0/53/8': (a['0/53/8'] || []).map((e) => ({ ...keep(e, RT_KEYS), 0: fakeEntryExt(e['0']) })),
    '0/53/9': a['0/53/9'],
    '0/53/13': a['0/53/13'],
  };
  if (own) attrs['0/51/0'] = [{ 4: Buffer.from(fakeFor(extHex(own)), 'hex').toString('base64') }];
  if (typeof a['0/53/2'] === 'string') ban(a['0/53/2']);
  tNodes.push({ node_id: n.node_id, available: n.available, attributes: attrs });
  tDevs.push({
    id,
    identifiers: [['matter', `deviceid_${FAKE_FABRIC}-${n.node_id.toString(16).toUpperCase().padStart(16, '0')}-MatterNodeDevice`]],
    config_entries: ['matter_entry'],
    area_id: d ? mapArea(d.area_id) : null,
    manufacturer: d?.manufacturer ?? null,
    model: d?.model ?? null,
    name: d?.model ?? null,
    name_by_user: label,
  });
});
const channel = sortedNodes.map((n) => n.attributes?.['0/53/0']).find((c) => c != null) ?? null;
const tFixture = {
  matter_entry_id: 'matter_entry',
  otbr: { extended_address: brFake, channel },
  devices: tDevs,
  nodes: tNodes,
};

// ---------- verify and write ----------
const files = {
  [`zha-${name}.json`]: zFixture,
  [`thread-${name}.json`]: tFixture,
  [`registry-${name}.json`]: { floors: outFloors, areas: outAreas },
};
// Bare product names are allowed (they are public); everything personal must be gone.
const allowed = new Set([...zdevs, ...mdevs].flatMap((d) => [d.manufacturer, d.model].filter(Boolean).map((s) => String(s).toLowerCase())));
const hits = [];
for (const [f, data] of Object.entries(files)) {
  const text = JSON.stringify(data).toLowerCase();
  for (const s of forbidden) if (!allowed.has(s) && text.includes(s)) hits.push(`${f}: "${s}"`);
}
if (hits.length) {
  console.error(`Refusing to write: ${hits.length} real value(s) left in the output:\n  ${hits.slice(0, 30).join('\n  ')}`);
  process.exit(1);
}
mkdirSync(out, { recursive: true });
for (const [f, data] of Object.entries(files)) writeFileSync(join(out, f), JSON.stringify(data, null, 1) + '\n');
console.log(`Wrote ${Object.keys(files).map((f) => join(out, f)).join(', ')}`);
console.log(`Zigbee: ${zFixture.length} devices · Thread: ${tNodes.length} nodes · ${outFloors.length} floors, ${outAreas.length} areas · ${forbidden.size} real values checked`);
