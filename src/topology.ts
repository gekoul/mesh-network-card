// Protocol-agnostic topology from a MeshGraph (spec §5): parents, hops, children, backups, orphans and stats. Pure.
import type { MeshGraph, MeshNode } from './model';
import { linkKey } from './model';
import { quality } from './quality';
import type { CardConfig } from './types';

const MAX_DEPTH = 25;

export interface Backup { id: string; raw: number }

export interface TopologyStats {
  routers: number;
  ends: number;
  direct: number;
  deepest: number;
  /** Weak links to the parent, routers and end devices. */
  weakUplinks: number;
  /** The routers among weakUplinks. */
  weakRouterUplinks: number;
  offline: number;
  crossFloor: number;
  /** Router uplinks by floor, keyed "fromFloorId→toFloorId" ("none" for no floor). */
  floorMatrix: Record<string, number>;
  orphans: number;
  hidden: number;
  unknownNeighbours: number;
}

export interface Topology {
  parent: Map<string, string | null>;
  hops: Map<string, number | null>;
  /** Raw link value to the parent; -1 when there is no reading. */
  plqi: Map<string, number>;
  inferred: Set<string>;
  /** Child routers: floor order (top first), then subtree size, then name. */
  kids: Map<string, string[]>;
  /** End devices by name. */
  ends: Map<string, string[]>;
  /** Router-to-router links other than the parent link, best first. All of them: views apply min_lqi. */
  backups: Map<string, Backup[]>;
  orphans: string[];
  hidden: string[];
  /** Thread routers that are not in Matter and whose uplink nothing shows (1.6.1): running, so not counted as unreachable. */
  uplinkUnknown: string[];
  /** Depth-first order from the roots, for the tree view. */
  order: string[];
  stats: TopologyStats;
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
};

export function computeTopology(g: MeshGraph, cfg: Pick<CardConfig, 'zigbee'> & Partial<Pick<CardConfig, 'zwave' | 'thread'>>): Topology {
  const N = g.nodes;
  const roots = new Set(g.rootIds);
  const isRouter = (id: string) => N.get(id)?.role === 'router';
  const linkRaw = new Map<string, number>();
  for (const l of g.links) linkRaw.set(linkKey(l.a, l.b), l.raw);
  const L = (a: string, b: string) => linkRaw.get(linkKey(a, b)) ?? -1;

  const parent = new Map<string, string | null>();
  const inferred = new Set<string>();
  for (const r of g.routes) {
    if (roots.has(r.from) || !N.has(r.nextHop)) continue;
    parent.set(r.from, r.nextHop);
    if (r.source === 'inferred') inferred.add(r.from);
  }
  for (const [id, cands] of g.childOf) {
    if (N.get(id)?.role !== 'end' || !cands.length) continue;
    const best = [...cands].sort((a, b) => b.raw - a.raw)[0]; // stable: first of the best wins
    parent.set(id, best.parent);
  }

  const hopsCache = new Map<string, number | null>();
  const depth = (id: string): number | null => {
    if (hopsCache.has(id)) return hopsCache.get(id)!;
    let d = 0;
    let c: string | null | undefined = id;
    while (c && !roots.has(c)) {
      c = parent.get(c);
      if (++d > MAX_DEPTH) return null;
    }
    const v = c && roots.has(c) ? d : null;
    hopsCache.set(id, v);
    return v;
  };

  const hops = new Map<string, number | null>();
  const plqi = new Map<string, number>();
  const kids = new Map<string, string[]>();
  const ends = new Map<string, string[]>();
  const orphans: string[] = [];
  const hidden: string[] = [];
  const uplinkUnknown: string[] = [];
  for (const n of N.values()) {
    const p = roots.has(n.id) ? null : parent.get(n.id) ?? null;
    parent.set(n.id, p);
    const h = roots.has(n.id) ? 0 : p ? depth(n.id) : null;
    hops.set(n.id, h);
    plqi.set(n.id, p ? L(n.id, p) : -1);
    if (n.role === 'end') {
      if (p) push(ends, p, n.id);
      else orphans.push(n.id);
    } else if (n.role === 'router') {
      if (p && h != null) push(kids, p, n.id);
      else (n.external ? uplinkUnknown : hidden).push(n.id);
    }
  }

  const floorIdx = (n: MeshNode) => (n.floor ? n.floor.colorIndex : 99);
  const size = new Map<string, number>();
  const sz = (k: string): number => {
    const v = 1 + (kids.get(k) ?? []).reduce((s, c) => s + sz(c), 0);
    size.set(k, v);
    return v;
  };
  for (const r of g.rootIds) sz(r);
  for (const list of kids.values())
    list.sort((a, b) => floorIdx(N.get(a)!) - floorIdx(N.get(b)!) || size.get(b)! - size.get(a)! || N.get(a)!.name.localeCompare(N.get(b)!.name));
  for (const list of ends.values()) list.sort((a, b) => N.get(a)!.name.localeCompare(N.get(b)!.name));

  const backups = new Map<string, Backup[]>();
  const routerish = (id: string) => isRouter(id) || roots.has(id);
  for (const l of g.links) {
    const { a, b, raw } = l;
    if (!routerish(a) || !routerish(b) || parent.get(a) === b || parent.get(b) === a) continue;
    push(backups, a, { id: b, raw });
    push(backups, b, { id: a, raw });
  }
  for (const list of backups.values()) list.sort((x, y) => y.raw - x.raw);

  const order: string[] = [];
  const dfs = (k: string) => {
    order.push(k);
    for (const c of kids.get(k) ?? []) dfs(c);
  };
  for (const r of g.rootIds) dfs(r);

  const routers = [...N.values()].filter((n) => n.role === 'router');
  const endNodes = [...N.values()].filter((n) => n.role === 'end');
  const floorMatrix: Record<string, number> = {};
  let crossFloor = 0;
  for (const n of routers) {
    const p = parent.get(n.id);
    if (!p || hops.get(n.id) == null) continue;
    const from = n.floor?.id ?? 'none';
    const to = N.get(p)!.floor?.id ?? 'none';
    floorMatrix[`${from}→${to}`] = (floorMatrix[`${from}→${to}`] ?? 0) + 1;
    if (from !== to) crossFloor++;
  }
  const withUplink = [...routers, ...endNodes].filter((n) => parent.get(n.id));
  const weak = withUplink.filter((n) => quality(g.protocol, plqi.get(n.id), cfg) === 'poor');
  const stats: TopologyStats = {
    routers: routers.length,
    ends: endNodes.length,
    direct: routers.filter((n) => hops.get(n.id) === 1).length,
    deepest: Math.max(0, ...routers.map((n) => hops.get(n.id) ?? 0)),
    weakUplinks: weak.length,
    weakRouterUplinks: weak.filter((n) => n.role === 'router').length,
    offline: [...N.values()].filter((n) => !n.available).length,
    crossFloor,
    floorMatrix,
    orphans: orphans.length,
    hidden: hidden.length,
    unknownNeighbours: g.unknownNeighbours,
  };

  return { parent, hops, plqi, inferred, kids, ends, backups, orphans, hidden, uplinkUnknown, order, stats };
}
