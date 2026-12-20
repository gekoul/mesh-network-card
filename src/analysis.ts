// Mesh analysis (1.3): why a link is weak, what a router's failure would do, where another router would help.
// Pure functions over one network view; the costly ones are memoised per topology, so once per load.
import type { Battery } from './battery';
import { ZW_OFFSET } from './quality';
import type { Key } from './localize';
import { linkKey, type AreaRef } from './model';
import type { Topology } from './topology';
import type { CardConfig } from './types';
import { isBusy, minLqi, pathToRoot, qOf, type NetView } from './views/common';

export interface Reason { key: Key; params?: Record<string, string | number> }

/** Thresholds (agreed 2026-12-14): many hops, a good signal, ends that disagree. */
export const MANY_HOPS = 4;
export const GOOD_RSSI = -70;
const DISAGREE = { zigbee: 60, thread: 1, zwave: 10 };
const BETTER = { zigbee: 40, thread: 1, zwave: 8 };
/** A raw value as the reasons show it: dBm for Z-Wave (1.4). */
const shown = (v: NetView, r: number) => (v.net === 'zwave' ? `${r - ZW_OFFSET} dBm` : r);

/** Likely causes of a fair or poor uplink, most telling first; [] for a good link or the root. */
export function weakReasons(v: NetView, id: string, cfg: CardConfig, bat?: (deviceId?: string) => Battery | null): Reason[] {
  const n = v.g.nodes.get(id);
  if (!n || n.role === 'root') return [];
  const raw = v.topo.plqi.get(id);
  const q = qOf(v, raw, cfg);
  if (q !== 'poor' && q !== 'fair') return [];
  const lab = (x: string) => v.g.nodes.get(x)?.label ?? x;
  const p = v.topo.parent.get(id) ?? null;
  const pn = p ? v.g.nodes.get(p) : undefined;
  const out: Reason[] = [];
  const b = n.role === 'end' ? bat?.(n.deviceId) : null;
  if (b?.low) out.push({ key: 'r_battery', params: { pct: b.pct ?? '?' } });
  if (pn && !pn.available) out.push({ key: 'r_parent_off', params: { name: pn.label } });
  const link = p ? v.g.links.find((l) => linkKey(l.a, l.b) === linkKey(id, p)) : undefined;
  if (v.net === 'zigbee' && raw != null && raw >= 0) {
    const rs = (link?.views ?? []).map((w) => w.rssi).filter((x): x is number => x != null);
    const rssi = rs.length ? Math.max(...rs) : pn?.role === 'root' ? n.hw?.rssi : undefined;
    if (rssi != null && rssi >= GOOD_RSSI) out.push({ key: 'r_noise', params: { rssi } });
  }
  if (n.floor && pn?.floor && n.floor.id !== pn.floor.id) out.push({ key: 'r_floors', params: { a: n.floor.name, b: pn.floor.name } });
  const hops = v.topo.hops.get(id);
  if (hops != null && hops >= MANY_HOPS) out.push({ key: 'r_hops', params: { n: hops } });
  if (link && link.views.length >= 2) {
    const l = link.views.map((w) => w.lqi);
    const hi = Math.max(...l), lo = Math.min(...l);
    if (hi - lo > DISAGREE[v.net]) out.push({ key: 'r_asym', params: { a: shown(v, hi), b: shown(v, lo) } });
  }
  if (p && isBusy(v, p, cfg)) out.push({ key: 'r_busy', params: { name: lab(p) } });
  if (v.topo.inferred.has(id)) out.push({ key: 'r_inferred' });
  const better = betterParent(v, id, raw ?? -1);
  if (better) out.push({ key: 'r_better', params: { name: lab(better.id), raw: shown(v, better.raw) } });
  if (!out.length) out.push({ key: 'r_none' });
  return out;
}

/** A clearly stronger neighbour the device could use instead of its parent: reachable, online, not its own descendant. */
function betterParent(v: NetView, id: string, cur: number): { id: string; raw: number } | undefined {
  const n = v.g.nodes.get(id)!;
  const p = v.topo.parent.get(id);
  const min = cur + BETTER[v.net];
  let best: { id: string; raw: number } | undefined;
  const take = (x: string, raw: number) => {
    if (x === p || raw < min || !v.g.nodes.get(x)?.available) return;
    if (!v.g.rootIds.includes(x) && !v.topo.parent.get(x)) return;
    if (pathToRoot(v, x).includes(id)) return;
    if (!best || raw > best.raw) best = { id: x, raw };
  };
  if (n.role === 'router') for (const b of v.topo.backups.get(id) ?? []) take(b.id, b.raw);
  else for (const c of v.g.childOf.get(id) ?? []) take(c.parent, c.raw);
  return best;
}

// ---- what if a router fails ------------------------------------------------------------------------------------

export interface Impact {
  /** Routers with no other path to the root, and the end devices under them. */
  cut: string[];
  /** Routers that have another path, and end devices with a known other parent. */
  moves: string[];
  /** The failed router's own end devices with no other parent known: they look for one in range. */
  rejoin: string[];
}

const adjMemo = new WeakMap<Topology, { min: number; adj: Map<string, string[]> }>();

/** Router-to-router links usable for routing (at or above min_lqi), plus every parent link. */
function adjacency(v: NetView, min: number): Map<string, string[]> {
  const m = adjMemo.get(v.topo);
  if (m && m.min === min) return m.adj;
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    const l = adj.get(a);
    if (l) l.push(b);
    else adj.set(a, [b]);
  };
  const routerish = (x: string) => { const r = v.g.nodes.get(x)?.role; return r === 'router' || r === 'root'; };
  for (const l of v.g.links) if (l.raw >= min && routerish(l.a) && routerish(l.b)) { add(l.a, l.b); add(l.b, l.a); }
  for (const [c, p] of v.topo.parent) if (p && routerish(c)) { add(c, p); add(p, c); }
  adjMemo.set(v.topo, { min, adj });
  return adj;
}

/** What happens to the devices a router serves if it stops working. */
export function impact(v: NetView, failed: string, cfg: CardConfig): Impact {
  const adj = adjacency(v, minLqi(v, cfg));
  const up = (x: string) => x !== failed && !!v.g.nodes.get(x)?.available;
  const reach = new Set<string>();
  const queue = v.g.rootIds.filter(up);
  for (const r of queue) reach.add(r);
  while (queue.length) {
    const x = queue.pop()!;
    for (const y of adj.get(x) ?? []) if (!reach.has(y) && up(y)) { reach.add(y); queue.push(y); }
  }
  const cut: string[] = [], moves: string[] = [], rejoin: string[] = [];
  const endsOf = (x: string) => (v.topo.ends.get(x) ?? []).filter((e) => v.g.nodes.get(e)?.available);
  const walk = (x: string) => {
    for (const k of v.topo.kids.get(x) ?? []) {
      if (v.g.nodes.get(k)?.available) {
        if (reach.has(k)) moves.push(k);
        else cut.push(k, ...endsOf(k));
      }
      walk(k);
    }
  };
  walk(failed);
  for (const e of endsOf(failed)) {
    const alt = (v.g.childOf.get(e) ?? []).some((c) => c.parent !== failed && reach.has(c.parent));
    (alt ? moves : rejoin).push(e);
  }
  return { cut, moves, rejoin };
}

const spofMemo = new WeakMap<Topology, { min: number; res: Map<string, Impact> }>();

/** Routers whose failure would cut other routers off, with what they would cut; once per load. */
export function singlePoints(v: NetView, cfg: CardConfig): Map<string, Impact> {
  const min = minLqi(v, cfg);
  const m = spofMemo.get(v.topo);
  if (m && m.min === min) return m.res;
  const res = new Map<string, Impact>();
  for (const n of v.g.nodes.values()) {
    if (n.role !== 'router' || !n.available || !v.topo.kids.get(n.id)?.length) continue;
    const imp = impact(v, n.id, cfg);
    if (imp.cut.length) res.set(n.id, imp);
  }
  spofMemo.set(v.topo, { min, res });
  return res;
}

/** Devices that one router's failure would cut off (the union over all single points of failure). */
export function atRisk(v: NetView, cfg: CardConfig): Set<string> {
  const s = new Set<string>();
  for (const imp of singlePoints(v, cfg).values()) for (const x of imp.cut) s.add(x);
  return s;
}

// ---- where to add a router --------------------------------------------------------------------------------------

export interface Advice {
  area: AreaRef;
  floor?: string;
  score: number;
  /** Devices with a poor uplink. */
  weak: number;
  /** Devices one router's failure would cut off. */
  dep: number;
  /** The router most of them depend on alone. */
  via?: string;
  /** Devices under a router at its end-device limit. */
  busy: number;
}

/** Areas where a router would help most: weak uplinks, devices behind a single point of failure, full parents. */
export function adviseRouters(v: NetView, cfg: CardConfig, max = 3): Advice[] {
  const depOn = new Map<string, string>();
  for (const [r, imp] of singlePoints(v, cfg)) for (const x of imp.cut) if (!depOn.has(x)) depOn.set(x, r);
  const areas = new Map<string, Advice & { vias: Map<string, number> }>();
  for (const n of v.g.nodes.values()) {
    if (n.role === 'root' || !n.available || !n.area) continue;
    let a = areas.get(n.area.id);
    if (!a) {
      a = { area: n.area, floor: n.floor?.name, score: 0, weak: 0, dep: 0, busy: 0, vias: new Map<string, number>() };
      areas.set(n.area.id, a);
    }
    const q = qOf(v, v.topo.plqi.get(n.id), cfg);
    if (q === 'poor') { a.weak++; a.score += 2; } else if (q === 'fair') a.score += 1;
    const r = depOn.get(n.id);
    if (r) { a.dep++; a.score += 2; a.vias.set(r, (a.vias.get(r) ?? 0) + 1); }
    const p = v.topo.parent.get(n.id);
    if (p && isBusy(v, p, cfg)) { a.busy++; a.score += 1; }
  }
  return [...areas.values()]
    .filter((a) => a.score >= 3 && (a.weak || a.dep || a.busy))
    .sort((a, b) => b.score - a.score || a.area.name.localeCompare(b.area.name))
    .slice(0, max)
    .map(({ vias, ...a }) => ({ ...a, via: [...vias].sort((x, y) => y[1] - x[1])[0]?.[0] }));
}
