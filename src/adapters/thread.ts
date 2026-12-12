// Thread adapter (spec §4.4), through the Matter integration. fetchThread does the I/O; normaliseThread is pure.
import type { Kind, MeshGraph, MeshLink, MeshNode, MeshRoute, Partition } from '../model';
import { linkKey } from '../model';
import { labelFor, prefixOf } from '../naming';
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

export async function fetchThread(hass: HomeAssistant, cfg: Pick<CardConfig, 'thread'>, timeoutMs = 30000): Promise<ThreadRaw> {
  try {
    const entries = await withTimeout(hass.callWS<{ entry_id: string; state: string }[]>({ type: 'config_entries/get', domain: 'matter' }), timeoutMs, 'config_entries/get');
    const entry = (entries ?? []).find((e) => e.state === 'loaded') ?? (entries ?? [])[0];
    if (!entry) throw new AdapterError('not_loaded', 'Matter integration not found');
    const [devs, otbr, entities] = await Promise.all([
      withTimeout(hass.callWS<DeviceRegistryEntry[]>({ type: 'config/device_registry/list' }), timeoutMs, 'config/device_registry/list'),
      hass.callWS<Record<string, { extended_address?: string }>>({ type: 'otbr/info' }).catch(() => null),
      Promise.resolve(hass.entities ? Object.values(hass.entities) : []),
    ]);
    const mdevs = selectMatterDevices(Array.isArray(devs) ? devs : [], entry.entry_id);
    const nodes: Record<string, ThreadNodeRaw | null> = {};
    await pool(mdevs, cfg.thread.concurrency, async (d) => {
      const [nd, dg] = await Promise.all([
        hass.callWS<{ available?: boolean; mac_address?: string; node_type?: string }>({ type: 'matter/node_diagnostics', device_id: d.id }).catch(() => null),
        hass.callApi ? hass.callApi<any>('GET', `diagnostics/config_entry/${entry.entry_id}/device/${d.id}`).catch(() => null) : Promise.resolve(null),
      ]);
      const node = dg?.data?.node ?? dg?.data?.data?.node;
      if (!nd && !node) { nodes[d.id] = null; return; }
      nodes[d.id] = { available: nd?.available ?? node?.available ?? false, attributes: node?.attributes ?? {}, macAddress: nd?.mac_address, nodeType: nd?.node_type ?? null };
    });
    let brs = otbr ? Object.values(otbr).map((b) => b.extended_address).filter((x): x is string => !!x) : [];
    if (!brs.length && cfg.thread.border_router_extaddr) brs = ([] as string[]).concat(cfg.thread.border_router_extaddr);
    return { entryId: entry.entry_id, devices: mdevs, nodes, borderRouters: brs, entities, states: hass.states };
  } catch (e) {
    throw classify(e);
  }
}

function threadKind(deviceId: string, raw: ThreadRaw): Kind {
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

  // Matter devices.
  const nodeType = new Map<string, string | null>();
  for (const d of raw.devices) {
    const o = raw.nodes[d.id];
    const id = `thread:${d.id}`;
    const name = d.name_by_user || d.name || 'Matter device';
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
  if (rootPart) {
    rootPart.hasRoot = true;
    for (const x of brExts) nodes.get(`thread:br:${x}`)!.thread!.partitionId = rootPart.id;
  }
  if (parts.size > 1)
    warnings.push(`Thread network may be split into ${parts.size} partitions (from the Matter server's last reports, which can be stale)`);
  const noTable = [...nodes.values()].filter((n) => n.role !== 'root' && !n.hasNeighbourTable).length;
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
    },
    fetchedAt: new Date(),
    warnings,
  };
}
