// What the Web and Columns views draw (1.10): every connection, and the tree of routes. Pure, no DOM.
import type { NetView } from './common';

/** One line on the map. A route goes from the device (a) to its parent (b); any other link has no direction. raw -1 = no reading. */
export interface Edge { a: string; b: string; raw: number; route: boolean }

function memo<K extends object, T>(f: (v: NetView) => T, key: (v: NetView) => K) {
  const m = new WeakMap<K, T>();
  return (v: NetView): T => {
    const k = key(v);
    let r = m.get(k);
    if (r === undefined) m.set(k, (r = f(v)));
    return r;
  };
}

/** Other links first, routes after them, so that routes are drawn on top. A route no table reported is included. */
export const edgesOf = memo((v) => {
  const { nodes, links } = v.g, P = v.topo.parent;
  const out: Edge[] = [];
  for (const l of links) if (nodes.has(l.a) && nodes.has(l.b) && P.get(l.a) !== l.b && P.get(l.b) !== l.a) out.push({ a: l.a, b: l.b, raw: l.raw, route: false });
  for (const [a, b] of P) if (b && nodes.has(a) && nodes.has(b)) out.push({ a, b, raw: v.topo.plqi.get(a) ?? -1, route: true });
  return out;
}, (v) => v.topo);

export interface Tree {
  /** Devices with a route, each after its parent, branches together. */
  order: string[];
  depth: Map<string, number>;
  kids: Map<string, string[]>;
  /** Devices without a known route to the root. */
  loose: string[];
}

/** The routes as a tree, end devices included; larger branches first. */
export const treeOf = memo((v): Tree => {
  const N = v.g.nodes;
  const kids = new Map<string, string[]>();
  for (const [id, p] of v.topo.parent) if (p && N.has(id) && N.has(p)) kids.set(p, [...(kids.get(p) ?? []), id]);
  const depth = new Map<string, number>();
  const size = new Map<string, number>();
  const walk = (id: string, d: number): number => {
    depth.set(id, d);
    const s = (kids.get(id) ?? []).reduce((n, k) => n + (depth.has(k) ? 0 : walk(k, d + 1)), 1);
    size.set(id, s);
    return s;
  };
  const roots = v.g.rootIds.filter((r) => N.has(r));
  for (const r of roots) if (!depth.has(r)) walk(r, 0);
  for (const l of kids.values()) l.sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0) || N.get(a)!.label.localeCompare(N.get(b)!.label));
  const order: string[] = [];
  const seen = new Set<string>();
  const dfs = (id: string) => { if (seen.has(id)) return; seen.add(id); order.push(id); (kids.get(id) ?? []).forEach(dfs); };
  roots.forEach(dfs);
  const loose = [...N.values()].filter((n) => !seen.has(n.id)).sort((a, b) => a.label.localeCompare(b.label)).map((n) => n.id);
  return { order, depth, kids, loose };
}, (v) => v.topo);

/** Devices with at least one connection, and the root: the rest have nothing to be drawn next to. */
export const connected = memo((v): Set<string> => {
  const s = new Set<string>(v.g.rootIds.filter((r) => v.g.nodes.has(r)));
  for (const e of edgesOf(v)) { s.add(e.a); s.add(e.b); }
  return s;
}, (v) => v.topo);
