// Thread adapter (spec §4.4), through the Matter integration. fetchThread does the I/O; normaliseThread is pure.
import type { Kind, MeshGraph, MeshLink, MeshNode, MeshRoute, OtherNode, Partition } from '../model';
import { linkKey } from '../model';
import { EXT_DIGITS, labelFor, labelForExt, prefixOf } from '../naming';
import { quality } from '../quality';
import type { Registries } from '../registries';
import type { CardConfig, HomeAssistant } from '../types';
import { AdapterError, classify, withTimeout } from './errors';

export interface DeviceRegistryEntry {
  id: string;
  identifiers?: unknown[];
  config_entries?: string[];
  config_entries_subentries?: Record<string, unknown>;
  primary_config_entry?: string | null;
  area_id?: string | null;
  name?: string | null;
  name_by_user?: string | null;
  manufacturer?: string | null;
  model?: string | null;
}

export interface ThreadNodeRaw {
  available: boolean;
  /** Matter attribute values, keyed "endpoint/cluster/attribute" (0/53/* is Thread Network Diagnostics). */
  attributes: Record<string, unknown>;
  /** The node's own extended address (hex), from matter/node_diagnostics. */
  macAddress?: string;
  /** matter/node_diagnostics node_type, e.g. "sleepy_end_device". */
  nodeType?: string | null;
  /** matter/node_diagnostics network_type: thread, wifi, ethernet or unknown (1.4). */
  networkType?: string | null;
}

export interface ThreadRaw {
  entryId: string;
  devices: DeviceRegistryEntry[];
  /** Per device id; null when the device returned nothing. */
  nodes: Record<string, ThreadNodeRaw | null>;
  /** Extended addresses (hex) of the border routers. */
  borderRouters: string[];
  /** Entities by device, for the node kind. Optional. */
  entities?: { entity_id: string; device_id?: string | null }[];
  states?: Record<string, { attributes: Record<string, unknown> }>;
}

const ROLE: Record<number, string> = { 0: 'unspecified', 1: 'unassigned', 2: 'sleepy end device', 3: 'end device', 4: 'REED', 5: 'router', 6: 'leader' };
/** Thread link cost per LQI, as OpenThread and the 1.0.1 card use it. */
const COST: Record<number, number> = { 3: 1, 2: 2, 1: 4 };
const NO_HOP = 63;

type Nb = Record<string, unknown>;
type Rt = Record<string, unknown>;

/** Extended address → the same rounded number the JSON attribute values carry (they arrive above 2^53). */
const xkey = (hex: string | undefined | null) => {
  try {
    return Number(BigInt('0x' + String(hex ?? '').replace(/[^0-9a-f]/gi, '')));
  } catch {
    return NaN;
  }
};
const normExt = (hex: string) => hex.replace(/[^0-9a-f]/gi, '').toLowerCase();

export function selectMatterDevices(devs: DeviceRegistryEntry[], entryId: string): DeviceRegistryEntry[] {
  const entryIds = (d: DeviceRegistryEntry) => {
    const ids = new Set(Array.isArray(d.config_entries) ? d.config_entries : []);
    if (d.config_entries_subentries && typeof d.config_entries_subentries === 'object') for (const k of Object.keys(d.config_entries_subentries)) ids.add(k);
    if (d.primary_config_entry) ids.add(d.primary_config_entry);
    return ids;
  };
  const isMatter = (d: DeviceRegistryEntry) => (d.identifiers ?? []).some((i) => Array.isArray(i) && i[0] === 'matter');
  return devs.filter((d) => d && isMatter(d) && (entryIds(d).size === 0 || entryIds(d).has(entryId)));
}

/** Runs tasks with at most `limit` in flight. */
async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

/** How long one device may take to answer matter/node_diagnostics, and all of them together (1.8.1). Some devices take a minute. */
const NODE_MS = 5000, ALL_NODES_MS = 10000;
/** The diagnostics download comes from what Home Assistant already holds, the border router from its own add-on: both are quick. */
const DOWNLOAD_MS = 15000, OTBR_MS = 10000;

/** The Thread interface's extended address (hex) in General Diagnostics (0/51/0; type 4 = Thread): what node_diagnostics reports. */
function threadAddress(attrs: Record<string, unknown> | undefined): string | undefined {
  const list = attrs?.['0/51/0'];
  const hw = (Array.isArray(list) ? (list as Record<string, unknown>[]) : []).find((i) => i && Number(i['7'] ?? 4) === 4)?.['4'];
  try {
    const bytes = typeof hw === 'string' ? atob(hw) : '';
    return bytes.length === 8 ? [...bytes].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('') : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchThread(hass: HomeAssistant, cfg: Pick<CardConfig, 'thread'>, timeoutMs = 30000): Promise<ThreadRaw> {
  try {
    const entries = await withTimeout(hass.callWS<{ entry_id: string; state: string }[]>({ type: 'config_entries/get', domain: 'matter' }), timeoutMs, 'config_entries/get');
    const entry = (entries ?? []).find((e) => e.state === 'loaded') ?? (entries ?? [])[0];
    if (!entry) throw new AdapterError('not_loaded', 'Matter integration not found');
    const [devs, otbr, entities] = await Promise.all([
      withTimeout(hass.callWS<DeviceRegistryEntry[]>({ type: 'config/device_registry/list' }), timeoutMs, 'config/device_registry/list'),
      withTimeout(hass.callWS<Record<string, { extended_address?: string }>>({ type: 'otbr/info' }), OTBR_MS, 'otbr/info').catch(() => null),
      Promise.resolve(hass.entities ? Object.values(hass.entities) : []),
    ]);
    const mdevs = selectMatterDevices(Array.isArray(devs) ? devs : [], entry.entry_id);
    const nodes: Record<string, ThreadNodeRaw | null> = {};
    const until = Date.now() + ALL_NODES_MS;
    await pool(mdevs, cfg.thread.concurrency, async (d) => {
      // Without node_diagnostics the download still has the state, role, tables and address, so a slow device costs no detail.
      const ms = Math.min(NODE_MS, until - Date.now());
      const [nd, dg] = await Promise.all([
        ms <= 0 ? null : withTimeout(hass.callWS<{ available?: boolean; mac_address?: string; node_type?: string; network_type?: string }>({ type: 'matter/node_diagnostics', device_id: d.id }), ms, 'matter/node_diagnostics').catch(() => null),
        hass.callApi ? withTimeout(hass.callApi<any>('GET', `diagnostics/config_entry/${entry.entry_id}/device/${d.id}`), DOWNLOAD_MS, 'diagnostics').catch(() => null) : null,
      ]);
      const node = dg?.data?.node ?? dg?.data?.data?.node;
      if (!nd && !node) { nodes[d.id] = null; return; }
      nodes[d.id] = { available: nd?.available ?? node?.available ?? false, attributes: node?.attributes ?? {}, macAddress: nd?.mac_address ?? threadAddress(node?.attributes), nodeType: nd?.node_type ?? null, networkType: nd?.network_type ?? null };
    });
    let brs = otbr ? Object.values(otbr).map((b) => b.extended_address).filter((x): x is string => !!x) : [];
    if (!brs.length && cfg.thread.border_router_extaddr) brs = ([] as string[]).concat(cfg.thread.border_router_extaddr);
    return { entryId: entry.entry_id, devices: mdevs, nodes, borderRouters: brs, entities, states: hass.states };
  } catch (e) {
    throw classify(e);
  }
}

/** Matter device types (Descriptor cluster 0x1D, DeviceTypeList) the card names; infrastructure types are left out. */
export const MATTER_TYPES: Record<number, string> = {
  0x000a: 'Door lock', 0x000e: 'Bridge', 0x000f: 'Generic switch', 0x0015: 'Contact sensor', 0x0022: 'Speaker', 0x0023: 'Casting video player',
  0x0027: 'Mode select', 0x0028: 'Video player', 0x002b: 'Fan', 0x002c: 'Air quality sensor', 0x002d: 'Air purifier',
  0x0041: 'Water freeze detector', 0x0042: 'Water valve', 0x0043: 'Water leak detector', 0x0044: 'Rain sensor',
  0x0070: 'Refrigerator', 0x0072: 'Room air conditioner', 0x0073: 'Laundry washer', 0x0074: 'Robot vacuum', 0x0075: 'Dishwasher',
  0x0076: 'Smoke/CO alarm', 0x007c: 'Laundry dryer', 0x0091: 'Thread border router',
  0x0100: 'On/off light', 0x0101: 'Dimmable light', 0x0103: 'On/off light switch', 0x0104: 'Dimmer switch', 0x0105: 'Colour dimmer switch',
  0x0106: 'Light sensor', 0x0107: 'Occupancy sensor', 0x010a: 'On/off plug', 0x010b: 'Dimmable plug', 0x010c: 'Colour temperature light',
  0x010d: 'Extended colour light', 0x0202: 'Window covering', 0x0300: 'Heating/cooling unit', 0x0301: 'Thermostat',
  0x0302: 'Temperature sensor', 0x0305: 'Pressure sensor', 0x0306: 'Flow sensor', 0x0307: 'Humidity sensor', 0x0510: 'Electrical sensor',
  0x050c: 'EV charger',
};
const TYPE_KIND: Record<number, Kind> = {
  0x0100: 'bulb', 0x0101: 'bulb', 0x010c: 'bulb', 0x010d: 'bulb', 0x010a: 'plug', 0x010b: 'plug', 0x0107: 'motion', 0x0015: 'door',
  0x0043: 'leak', 0x0076: 'smoke', 0x0302: 'temp', 0x0307: 'temp', 0x000f: 'button', 0x0103: 'button', 0x0104: 'button', 0x0105: 'button',
};

/** Device type ids from every endpoint's DeviceTypeList ("<endpoint>/29/0": [{"0": type, "1": revision}]), endpoint order. */
export function matterTypeIds(a: Record<string, unknown>): number[] {
  const out: number[] = [];
  const eps = Object.keys(a).filter((k) => /^\d+\/29\/0$/.test(k)).sort((x, y) => parseInt(x) - parseInt(y));
  for (const k of eps) {
    const list = a[k];
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      const id = Number((e as Record<string, unknown>)?.['0'] ?? (e as Record<string, unknown>)?.deviceType);
      if (Number.isFinite(id) && !out.includes(id)) out.push(id);
    }
  }
  return out;
}
export const matterTypes = (a: Record<string, unknown>) => matterTypeIds(a).map((id) => MATTER_TYPES[id]).filter((x): x is string => !!x);

/** Wi-Fi or Ethernet Matter devices, from node_diagnostics or, failing that, which diagnostics cluster the node has. */
export function transportOf(o: ThreadNodeRaw | null | undefined): 'thread' | 'wifi' | 'ethernet' | 'unknown' {
  const t = String(o?.networkType ?? '').toLowerCase();
  if (t === 'thread' || t === 'wifi' || t === 'ethernet') return t;
  const keys = Object.keys(o?.attributes ?? {});
  if (keys.some((k) => k.startsWith('0/53/'))) return 'thread';
  if (keys.some((k) => k.startsWith('0/54/'))) return 'wifi';
  if (keys.some((k) => k.startsWith('0/55/'))) return 'ethernet';
  return 'unknown';
}

function threadKind(deviceId: string, raw: ThreadRaw): Kind {
  const tk = matterTypeIds(raw.nodes[deviceId]?.attributes ?? {}).map((t) => TYPE_KIND[t]).find(Boolean);
  if (tk) return tk;
  const ents = (raw.entities ?? []).filter((e) => e.device_id === deviceId).map((e) => e.entity_id);
  if (ents.some((e) => e.startsWith('light.'))) return 'bulb';
  if (ents.some((e) => e.startsWith('switch.'))) return 'plug';
  const dc = ents.map((e) => raw.states?.[e]?.attributes?.device_class).filter(Boolean);
  if (dc.some((c) => c === 'occupancy' || c === 'motion' || c === 'presence')) return 'motion';
  return 'end';
}

export interface ThreadOptions {
  /** Use the routers' RouteTable (0/53/8) for uplinks. Off = the 1.0.1 inference only (parity tests). */
  useRouteTable?: boolean;
}

export function normaliseThread(raw: ThreadRaw, reg: Registries, cfg: Pick<CardConfig, 'thread' | 'zigbee' | 'labels'>, opts: ThreadOptions = {}): MeshGraph {
  const useRouteTable = opts.useRouteTable ?? true;
  const warnings: string[] = [];
  const nodes = new Map<string, MeshNode>();
  const attrs = new Map<string, Record<string, unknown>>();

  // Border routers: one root each.
  const brExts = [...new Set(raw.borderRouters.map(normExt).filter(Boolean))];
  const brArea = reg.area(cfg.thread.border_router_area);
  brExts.forEach((x, i) => {
    const name = brExts.length > 1 ? `${cfg.thread.border_router_name} ${i + 1}` : cfg.thread.border_router_name;
    nodes.set(`thread:br:${x}`, {
      id: `thread:br:${x}`, protocol: 'thread', role: 'root', roleDetail: 'border router', name, label: labelFor(name, [x], cfg.labels),
      area: brArea.area, floor: brArea.floor, available: true, kind: 'coord', hasNeighbourTable: false, thread: { extAddress: x },
    });
  });
  if (!brExts.length) warnings.push('No Thread border router found (OTBR not loaded; set thread.border_router_extaddr)');

  // Matter devices. Those on Wi-Fi or Ethernet are listed apart (1.4).
  const nodeType = new Map<string, string | null>();
  const others: OtherNode[] = [];
  for (const d of raw.devices) {
    const o = raw.nodes[d.id];
    const id = `thread:${d.id}`;
    const name = d.name_by_user || d.name || 'Matter device';
    const tr = transportOf(o);
    if (tr === 'wifi' || tr === 'ethernet') {
      const { area, floor } = reg.area(d.area_id);
      others.push({ id, name, label: labelFor(name, [d.id], cfg.labels), deviceId: d.id, transport: tr, available: !!o?.available, area, floor,
        matterTypes: matterTypes(o?.attributes ?? {}), model: d.model ?? undefined, manufacturer: d.manufacturer ?? undefined });
      continue;
    }
    const a = (o?.attributes ?? {}) as Record<string, unknown>;
    attrs.set(id, a);
    nodeType.set(id, o?.nodeType ?? null);
    const role = a['0/53/1'];
    const { area, floor } = reg.area(d.area_id);
    const part = a['0/53/9'], lead = a['0/53/13'];
    nodes.set(id, {
      id, protocol: 'thread', role: 'router', name, label: labelFor(name, [d.id], cfg.labels), prefix: prefixOf(name) || undefined, deviceId: d.id,
      area, floor, available: !!o?.available, kind: threadKind(d.id, raw),
      roleDetail: role != null ? ROLE[Number(role)] ?? String(role) : o?.nodeType ? String(o.nodeType).replace(/_/g, ' ') : 'unknown',
      model: d.model ?? undefined, manufacturer: d.manufacturer ?? undefined,
      matterTypes: matterTypes(a),
      hasNeighbourTable: Array.isArray(a['0/53/7']),
      thread: {
        extAddress: o?.macAddress ? normExt(o.macAddress) : undefined,
        partitionId: typeof part === 'number' ? part : undefined,
        leaderRouterId: typeof lead === 'number' ? lead : undefined,
      },
    });
  }

  // Extended-address keys (rounded the same way as the attribute values). A key two nodes share is ambiguous.
  const byX = new Map<number, string | null>();
  const addX = (k: number, id: string) => { if (!Number.isNaN(k)) byX.set(k, byX.has(k) && byX.get(k) !== id ? null : id); };
  for (const x of brExts) addX(xkey(x), `thread:br:${x}`);
  for (const n of nodes.values()) if (n.role !== 'root' && n.thread?.extAddress) addX(xkey(n.thread.extAddress), n.id);

  // Each node's RLOC16, from the neighbour entries that name it.
  const nbs = (id: string) => (Array.isArray(attrs.get(id)?.['0/53/7']) ? (attrs.get(id)!['0/53/7'] as Nb[]) : []);
  const rts = (id: string) => (Array.isArray(attrs.get(id)?.['0/53/8']) ? (attrs.get(id)!['0/53/8'] as Rt[]).filter((r) => r['8']) : []);
  for (const id of attrs.keys()) {
    for (const nb of nbs(id)) {
      const b = byX.get(Number(nb['0']));
      const r = Number(nb['2']);
      if (b && Number.isFinite(r) && nodes.get(b)!.thread!.rloc16 == null) nodes.get(b)!.thread!.rloc16 = r;
    }
  }
  // A router's own entry in its route table: next hop 63, cost 0, no link.
  for (const id of attrs.keys()) {
    const t = nodes.get(id)!.thread!;
    if (t.rloc16 != null) continue;
    const self = rts(id).filter((r) => Number(r['3']) === NO_HOP && Number(r['4']) === 0 && !r['9']);
    if (self.length === 1) t.rloc16 = Number(self[0]['2']) << 10;
  }

  // 1.6.1 (issue #24): routers that are not Matter devices (an ESPHome router, another border router) appear only in the
  // tables of the Matter devices around them. A neighbour that is not a child and has a router's RLOC16 (low 10 bits zero) is
  // one. Left out: what offline nodes last reported, and an RLOC16 a known node has (an old address of that node).
  const knownRloc = new Set([...nodes.values()].map((n) => n.thread?.rloc16).filter((r) => r != null));
  const ext = new Map<number, number>();
  for (const id of attrs.keys()) {
    if (!nodes.get(id)!.available) continue;
    for (const nb of nbs(id)) {
      const k = Number(nb['0']), r = Number(nb['2'] ?? NaN);
      if (!(k > 0) || byX.has(k) || ext.has(k) || nb['13'] || !Number.isInteger(r) || r & 0x3ff || knownRloc.has(r)) continue;
      ext.set(k, r);
    }
  }
  const hexOf = (k: number) => BigInt(k).toString(16).padStart(16, '0').slice(0, EXT_DIGITS);
  const externals = [...ext].sort((a, b) => a[0] - b[0]).map(([k, rloc16]) => {
    const x = hexOf(k), id = `thread:x:${x}`;
    const name = ext.size > 1 ? `Thread router ${x.slice(0, 4)} (not in Matter)` : 'Thread router (not in Matter)';
    nodes.set(id, {
      id, protocol: 'thread', role: 'router', roleDetail: 'router', name, label: labelForExt(x, cfg.labels) ?? labelFor(name, [], cfg.labels),
      available: true, kind: 'router', hasNeighbourTable: false, external: true, thread: { extAddress: x, rloc16 },
    });
    byX.set(k, id);
    return id;
  });
  for (const n of nodes.values()) if (n.thread?.rloc16 != null) n.thread.routerId = n.thread.rloc16 >> 10;

  // Links, end-device parents (isChild) and full-Thread-device flags, as 1.0.1 builds them.
  let unknown = 0;
  const E = new Map<string, MeshLink>();
  const childOf = new Map<string, { parent: string; raw: number }[]>();
  const isChild = new Set<string>(), ftd = new Set<string>();
  const addChild = (c: string, p: string, q: number) => childOf.set(c, [...(childOf.get(c) ?? []), { parent: p, raw: q }]);
  for (const a of attrs.keys()) {
    for (const nb of nbs(a)) {
      const b = byX.get(Number(nb['0']));
      if (!b) { unknown++; continue; }
      if (b === a) continue;
      const q = Number(nb['5']), k = linkKey(a, b);
      let l = E.get(k);
      if (!l) E.set(k, (l = { a: a < b ? a : b, b: a < b ? b : a, raw: -1, quality: 'unknown', views: [] }));
      l.raw = Math.max(l.raw, q);
      l.views.push({ from: a, to: b, lqi: q, rssi: nb['6'] as number | undefined, frameErrorRate: nb['8'] as number | undefined });
      if (nb['13']) { isChild.add(b); addChild(b, a, q); l.relationship = 'child'; }
      else if (nb['11']) ftd.add(b);
    }
  }
  for (const n of nodes.values()) {
    if (n.role === 'root') continue;
    const r = n.roleDetail, nt = nodeType.get(n.id) ?? '';
    if (isChild.has(n.id)) n.role = 'end';
    else if (ftd.has(n.id) || r === 'router' || r === 'leader' || r === 'REED') n.role = 'router';
    else n.role = /end_device$/.test(nt) && nt !== 'routing_end_device' ? 'end' : 'router';
  }
  for (const a of attrs.keys()) {
    if (nodes.get(a)!.role !== 'end' || childOf.has(a)) continue;
    for (const nb of nbs(a)) {
      const b = byX.get(Number(nb['0']));
      if (b && nodes.get(b)!.role !== 'end') addChild(a, b, Number(nb['5']));
    }
  }
  const links = [...E.values()];
  for (const l of links) l.quality = quality('thread', l.raw, cfg);
  const L = (a: string, b: string) => E.get(linkKey(a, b))?.raw ?? -1;
  const nbr = new Map<string, string[]>();
  for (const l of links) {
    nbr.set(l.a, [...(nbr.get(l.a) ?? []), l.b]);
    nbr.set(l.b, [...(nbr.get(l.b) ?? []), l.a]);
  }
  const isR = (k: string) => nodes.get(k)?.role !== 'end';

  // Partitions; the one led by a border router has the root.
  const parts = new Map<number, Partition>();
  for (const n of nodes.values()) {
    const p = n.thread?.partitionId;
    if (p == null) continue;
    if (!parts.has(p)) parts.set(p, { id: p, leaderRouterId: n.thread!.leaderRouterId ?? null, nodes: [], hasRoot: false });
    parts.get(p)!.nodes.push(n.id);
  }
  const brRouterIds = new Set(brExts.map((x) => nodes.get(`thread:br:${x}`)!.thread!.routerId).filter((r): r is number => r != null));
  let rootPart = [...parts.values()].find((p) => p.leaderRouterId != null && brRouterIds.has(p.leaderRouterId));
  if (!rootPart && parts.size) {
    const linked = (p: Partition) => p.nodes.filter((id) => (nbr.get(id) ?? []).some((o) => nodes.get(o)!.role === 'root')).length;
    rootPart = [...parts.values()].sort((a, b) => linked(b) - linked(a))[0];
  }
  // 1.4.1: the partition ids are the Matter server's cached values, often from the node's last interview. Thread nodes only
  // keep neighbour links inside their own partition, so a node linked (either way) to the border router or to a node of its
  // partition is in that partition too, whatever its cached id says. Applied until nothing moves; what is left (online nodes
  // with no link into the border router's partition) is a possible real split. Checked on Aida's Home, 2026-12-16: the card counted 3–5 partitions, the border router's ot-ctl showed one.
  let stale = 0;
  if (rootPart) {
    rootPart.hasRoot = true;
    for (const x of brExts) nodes.get(`thread:br:${x}`)!.thread!.partitionId = rootPart.id;
    const inRoot = new Set<string>([...rootPart.nodes, ...brExts.map((x) => `thread:br:${x}`)]);
    // 1.6.1: a partition with the same leader is the same network reported at another time: a leader that restarts keeps its
    // router id and starts a new partition id, while the two halves of a split have two leaders.
    const sameLeader = (p: Partition) => p.leaderRouterId != null && p.leaderRouterId === rootPart!.leaderRouterId;
    const linkedIn = (id: string) => (nbr.get(id) ?? []).some((o) => inRoot.has(o));
    for (let moved = true; moved; ) {
      moved = false;
      // Routers outside Matter report no partition: they are where their neighbours are.
      for (const id of externals) {
        if (inRoot.has(id) || !linkedIn(id)) continue;
        rootPart.nodes.push(id);
        inRoot.add(id);
        nodes.get(id)!.thread!.partitionId = rootPart.id;
        moved = true;
      }
      for (const p of parts.values()) {
        if (p === rootPart) continue;
        for (const id of [...p.nodes]) {
          if (!sameLeader(p) && !linkedIn(id)) continue;
          p.nodes.splice(p.nodes.indexOf(id), 1);
          rootPart.nodes.push(id);
          inRoot.add(id);
          nodes.get(id)!.thread!.stalePartitionId = nodes.get(id)!.thread!.partitionId;
          nodes.get(id)!.thread!.partitionId = rootPart.id;
          stale++;
          moved = true;
        }
      }
    }
    // An offline node's cached id says nothing about a split now; it is already shown as offline.
    for (const p of parts.values()) if (p !== rootPart) p.nodes = p.nodes.filter((id) => nodes.get(id)!.available);
    for (const [k, p] of parts) if (!p.nodes.length) parts.delete(k);
  }
  if (parts.size > 1)
    warnings.push(`Thread network may be split into ${parts.size} partitions (from the Matter server's last reports, which can be stale)`);
  const noTable = [...nodes.values()].filter((n) => n.role !== 'root' && !n.external && !n.hasNeighbourTable).length;
  if (noTable) warnings.push(`${noTable} Thread node${noTable === 1 ? '' : 's'} returned no neighbour table`);

  // 1.0.1 inference: Dijkstra from the border routers on the link cost (LQI 3/2/1 → 1/2/4), hops as tie-break.
  const roots = [...nodes.values()].filter((n) => n.role === 'root').map((n) => n.id);
  const best = new Map<string, [number, number]>(roots.map((r) => [r, [0, 0]]));
  const dParent = new Map<string, string>();
  const done = new Set<string>();
  for (let g = 0; g < Math.max(500, nodes.size * 2); g++) {
    let u: string | null = null;
    for (const [k, v] of best) {
      if (done.has(k)) continue;
      const bu = u === null ? null : best.get(u)!;
      if (bu === null || v[0] < bu[0] || (v[0] === bu[0] && v[1] < bu[1])) u = k;
    }
    if (u === null) break;
    done.add(u);
    for (const v of nbr.get(u) ?? []) {
      if (!isR(v) || done.has(v)) continue;
      const w = COST[L(u, v)];
      if (!w) continue;
      const bu = best.get(u)!, cc: [number, number] = [bu[0] + w, bu[1] + 1], bv = best.get(v);
      if (!bv || cc[0] < bv[0] || (cc[0] === bv[0] && cc[1] < bv[1])) { best.set(v, cc); dParent.set(v, u); }
    }
  }

  // Route tables, trusted inside the border router's partition only.
  const rtParent = new Map<string, { hop: string; cost: number }>();
  if (useRouteTable && rootPart && brRouterIds.size) {
    const idMap = new Map<number, string>();
    for (const id of [...rootPart.nodes, ...roots]) {
      const n = nodes.get(id)!;
      if ((n.role === 'router' || n.role === 'root') && n.thread?.routerId != null && !idMap.has(n.thread.routerId)) idMap.set(n.thread.routerId, id);
    }
    const linkCost = (e: Rt | undefined) => {
      if (!e) return Infinity;
      const q = [Number(e['5']), Number(e['6'])].filter((v) => v > 0);
      return q.length ? COST[Math.min(...q)] ?? Infinity : Infinity;
    };
    for (const id of rootPart.nodes) {
      const n = nodes.get(id)!;
      if (n.role !== 'router' || n.thread?.routerId == null) continue;
      const own = n.thread.routerId, rt = rts(id);
      let bestHop: { hop: string; cost: number } | null = null;
      for (const brId of brRouterIds) {
        const e = rt.find((r) => Number(r['2']) === brId);
        if (!e) continue;
        const cands: { hop: string; cost: number }[] = [];
        if (e['9']) cands.push({ hop: idMap.get(brId)!, cost: linkCost(e) });
        const h = Number(e['3']);
        if (h !== NO_HOP && h !== own && idMap.has(h)) {
          const he = rt.find((r) => Number(r['2']) === h && r['9']);
          cands.push({ hop: idMap.get(h)!, cost: linkCost(he) + Number(e['4'] ?? 0) });
        }
        for (const c of cands) if (Number.isFinite(c.cost) && (!bestHop || c.cost < bestHop.cost)) bestHop = c;
      }
      if (bestHop) rtParent.set(id, bestHop);
    }
    // Drop route-table uplinks whose chain does not reach a border router (stale or looping tables).
    const rootSet = new Set(roots);
    for (let changed = true; changed; ) {
      changed = false;
      for (const id of [...rtParent.keys()]) {
        let c: string | undefined = id, d = 0;
        while (c && !rootSet.has(c) && d++ <= 25) c = rtParent.get(c)?.hop;
        if (!c || !rootSet.has(c)) { rtParent.delete(id); changed = true; }
      }
    }
  }

  // The border router's own table cannot be read either, so its link to a router outside Matter is never reported. When that
  // is the only other router, it can only be linked to the border router; with more routers, the uplink stays unknown.
  const routersLeft = [...nodes.values()].filter((n) => n.role === 'router');
  if (roots.length === 1 && routersLeft.length === 1 && routersLeft[0].external && rootPart?.nodes.includes(routersLeft[0].id) && !dParent.has(routersLeft[0].id))
    dParent.set(routersLeft[0].id, roots[0]);

  const routes: MeshRoute[] = [];
  for (const n of nodes.values()) {
    if (n.role !== 'router') continue;
    const rt = rtParent.get(n.id);
    if (rt) routes.push({ from: n.id, nextHop: rt.hop, pathCost: rt.cost, source: 'route-table' });
    else if (dParent.has(n.id)) routes.push({ from: n.id, nextHop: dParent.get(n.id)!, source: 'inferred' });
  }

  const first = [...attrs.values()].find((a) => a['0/53/0'] != null);
  return {
    protocol: 'thread',
    rootIds: roots,
    nodes,
    links,
    routes,
    childOf,
    unknownNeighbours: unknown,
    network: {
      channel: first ? Number(first['0/53/0']) : undefined,
      name: (first?.['0/53/2'] as string | undefined) ?? undefined,
      partitions: [...parts.values()],
      stalePartitionReports: stale,
    },
    others: others.sort((x, y) => x.label.localeCompare(y.label)),
    fetchedAt: new Date(),
    warnings,
  };
}
