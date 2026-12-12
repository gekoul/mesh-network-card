// ZHA adapter (spec §4.3). fetchZha does the I/O; normaliseZha is pure and keeps the 3.0.0 route logic exactly.
import type { Kind, MeshGraph, MeshLink, MeshNode, MeshRoute } from '../model';
import { linkKey } from '../model';
import { labelFor, prefixOf } from '../naming';
import { quality } from '../quality';
import type { Registries } from '../registries';
import type { CardConfig, HomeAssistant } from '../types';
import { classify, withTimeout } from './errors';

export interface ZhaNeighbour { ieee: string; lqi: string | number; relationship?: string; depth?: string | number }
export interface ZhaRoute { dest_nwk: string | number; next_hop: string | number; route_status?: string }
export interface ZhaDevice {
  ieee: string;
  nwk?: string | number;
  device_type?: string;
  available?: boolean;
  area_id?: string | null;
  user_given_name?: string | null;
  name?: string;
  model?: string;
  manufacturer?: string;
  device_reg_id?: string;
  lqi?: number | string | null;
  rssi?: number | string | null;
  last_seen?: string | null;
  entities?: { entity_id: string }[];
  neighbors?: ZhaNeighbour[];
  routes?: ZhaRoute[];
}

type States = HomeAssistant['states'] | Record<string, { attributes: Record<string, unknown> }>;

const NUM = (v: unknown) => (typeof v === 'number' ? v : parseInt(String(v), 16));
const num = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
const zid = (ieee: string) => `zigbee:${ieee}`;

export async function fetchZha(hass: HomeAssistant, timeoutMs = 30000): Promise<ZhaDevice[]> {
  try {
    return await withTimeout(hass.callWS<ZhaDevice[]>({ type: 'zha/devices' }), timeoutMs, 'zha/devices');
  } catch (e) {
    throw classify(e);
  }
}

/** Starts a ZHA topology scan; the caller re-reads after zigbee.rescan_delay. */
export async function rescanZha(hass: HomeAssistant): Promise<void> {
  try {
    await hass.callWS({ type: 'zha/topology/update' });
  } catch (e) {
    throw classify(e);
  }
}

export function zigbeeKind(d: Pick<ZhaDevice, 'device_type' | 'user_given_name' | 'name' | 'entities'>, states: States): Kind {
  const ents = (d.entities ?? []).map((e) => e.entity_id);
  const n = (d.user_given_name || d.name || '').toLowerCase();
  if (d.device_type === 'Coordinator') return 'coord';
  if (d.device_type === 'Router') {
    if (n.includes('repeater') || n.includes('extender')) return 'repeater';
    if (ents.some((e) => e.startsWith('light.'))) return 'bulb';
    if (ents.some((e) => e.startsWith('switch.'))) return 'plug';
    return 'router';
  }
  const dc = ents.map((e) => (states as Record<string, { attributes: Record<string, unknown> }>)[e]?.attributes?.device_class).filter(Boolean);
  if (dc.includes('smoke')) return 'smoke';
  if (dc.includes('moisture')) return 'leak';
  if (dc.some((c) => c === 'motion' || c === 'occupancy' || c === 'presence')) return 'motion';
  if (dc.includes('window')) return 'window';
  if (dc.some((c) => c === 'door' || c === 'opening' || c === 'garage_door')) return 'door';
  if (dc.includes('vibration')) return 'vibration';
  if (n.includes('button') || n.includes('remote') || n.includes('switch')) return 'button';
  if (dc.includes('temperature')) return 'temp';
  return 'end';
}

export function normaliseZha(devs: ZhaDevice[], reg: Registries, cfg: Pick<CardConfig, 'zigbee' | 'labels'>, states: States = {}): MeshGraph {
  const nodes = new Map<string, MeshNode>();
  const byNwk = new Map<number, string>();
  for (const d of devs) {
    const id = zid(d.ieee);
    const coord = d.device_type === 'Coordinator';
    const name = coord ? 'Coordinator' : d.user_given_name || d.name || d.ieee;
    const { area, floor } = reg.area(d.area_id);
    nodes.set(id, {
      id,
      protocol: 'zigbee',
      role: coord ? 'root' : d.device_type === 'Router' ? 'router' : 'end',
      roleDetail: d.device_type,
      name,
      label: labelFor(name, [d.ieee], cfg.labels),
      prefix: coord ? d.user_given_name || d.name : prefixOf(name),
      deviceId: d.device_reg_id,
      area,
      floor,
      available: !!d.available,
      kind: zigbeeKind(d, states),
      model: d.model,
      manufacturer: d.manufacturer,
      hw: { lqi: num(d.lqi), rssi: num(d.rssi), lastSeen: d.last_seen ?? undefined },
      hasNeighbourTable: Array.isArray(d.neighbors) && d.neighbors.length > 0,
    });
    if (d.nwk != null) byNwk.set(NUM(d.nwk), id);
  }

  // Links: one per pair, the best LQI either side reported.
  let unknown = 0;
  const E = new Map<string, MeshLink>();
  const childOf = new Map<string, { parent: string; raw: number }[]>();
  const addChild = (c: string, p: string, raw: number) => childOf.set(c, [...(childOf.get(c) ?? []), { parent: p, raw }]);
  for (const d of devs) {
    for (const nb of d.neighbors ?? []) {
      const a = zid(d.ieee), b = zid(nb.ieee);
      if (!nodes.has(b)) { unknown++; continue; }
      const q = Number(nb.lqi), k = linkKey(a, b);
      let l = E.get(k);
      if (!l) E.set(k, (l = { a: a < b ? a : b, b: a < b ? b : a, raw: -1, quality: 'unknown', views: [] }));
      l.raw = Math.max(l.raw, q);
      l.views.push({ from: a, to: b, lqi: q });
      const rel = (nb.relationship ?? '').toLowerCase();
      if (rel === 'child' || rel === 'parent' || rel === 'sibling') l.relationship ??= rel as MeshLink['relationship'];
      if (nb.relationship === 'Child') addChild(b, a, q);
      if (nb.relationship === 'Parent') addChild(a, b, q);
    }
  }
  const links = [...E.values()];
  for (const l of links) l.quality = quality('zigbee', l.raw, cfg);
  const L = (a: string, b: string) => E.get(linkKey(a, b))?.raw ?? -1;
  const nbr = new Map<string, string[]>();
  for (const l of links) {
    nbr.set(l.a, [...(nbr.get(l.a) ?? []), l.b]);
    nbr.set(l.b, [...(nbr.get(l.b) ?? []), l.a]);
  }
  const isR = (k: string) => { const r = nodes.get(k)?.role; return r === 'router' || r === 'root'; };

  // Routes: the coordinator's active routes give next hops (3.0.0 algorithm).
  const cd = devs.find((d) => d.device_type === 'Coordinator');
  const coord = cd ? zid(cd.ieee) : null;
  const nh = new Map<number, number>();
  for (const r of cd?.routes ?? []) if (r.route_status === 'Active') nh.set(NUM(r.dest_nwk), NUM(r.next_hop));
  const parent = new Map<string, string>();
  const groups = new Map<string, string[]>();
  const nwkOf = new Map(devs.map((d) => [zid(d.ieee), d.nwk != null ? NUM(d.nwk) : NaN]));
  for (const [k, n] of nodes) {
    if (n.role !== 'router') continue;
    const h = nh.get(nwkOf.get(k)!);
    if (h === nwkOf.get(k) && coord) parent.set(k, coord);
    else if (h != null && byNwk.has(h)) groups.set(byNwk.get(h)!, [...(groups.get(byNwk.get(h)!) ?? []), k]);
  }
  for (const [H, members] of groups) {
    if (!isR(H)) continue;
    if (H !== coord && !parent.has(H) && coord) parent.set(H, coord);
    const mem = new Set(members);
    const best = new Map<string, number>([[H, 0]]);
    const done = new Set<string>();
    for (let g = 0; g < 400; g++) {
      let u: string | null = null;
      for (const [k, v] of best) if (!done.has(k) && (u === null || v < best.get(u)!)) u = k;
      if (u === null) break;
      done.add(u);
      for (const v of nbr.get(u) ?? []) {
        if (!mem.has(v) || v === H) continue;
        const c = best.get(u)! + 1000 - Math.max(0, L(u, v));
        if (!best.has(v) || c < best.get(v)!) { best.set(v, c); parent.set(v, u); }
      }
    }
  }
  const depth = (k: string) => {
    let d = 0;
    let c: string | undefined = k;
    while (c && c !== coord) { c = parent.get(c); if (++d > 25) return null; }
    return c === coord ? d : null;
  };
  const inferred = new Set<string>();
  for (let p = 0; p < 10; p++) {
    let changed = false;
    for (const [k, n] of nodes) {
      if (n.role !== 'router' || depth(k) != null) continue;
      const c = (nbr.get(k) ?? []).filter((m) => isR(m) && depth(m) != null);
      if (c.length) { c.sort((a, b) => L(k, b) - L(k, a)); parent.set(k, c[0]); inferred.add(k); changed = true; }
    }
    if (!changed) break;
  }
  const routes: MeshRoute[] = [];
  for (const [from, nextHop] of parent) if (nodes.get(from)?.role === 'router') routes.push({ from, nextHop, source: inferred.has(from) ? 'inferred' : 'route-table' });

  const warnings: string[] = [];
  if (!coord) warnings.push('No ZHA coordinator found');
  return {
    protocol: 'zigbee',
    rootIds: coord ? [coord] : [],
    nodes,
    links,
    routes,
    childOf,
    unknownNeighbours: unknown,
    fetchedAt: new Date(),
    warnings,
  };
}
