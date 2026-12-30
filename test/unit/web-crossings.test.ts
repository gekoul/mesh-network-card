// 1.10.1: in the Web view no route line crosses another, whatever the network, the card size and the changes between scans.
import { describe, expect, it } from 'vitest';
import type { Role } from '../../src/model';
import type { NetView } from '../../src/views/common';
import { edgesOf } from '../../src/views/graph';
import { arrange, clearPlaces, placesFor } from '../../src/views/places';
import { fitWeb, type Points } from '../../src/views/web-layout';
import { memStorage, mini, type MiniNode } from './mini';

/** Counted here on its own, not with the card's code: pairs of route lines that cross, touching at a shared device aside. */
function crossings(v: NetView, P: Points): number {
  const R = edgesOf(v).filter((e) => e.route).map((e) => ({ ...e, p: P.get(e.a)!, q: P.get(e.b)! }));
  const side = (a: { x: number; y: number }, b: typeof a, c: typeof a) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  let n = 0;
  R.forEach((s, i) => R.slice(i + 1).forEach((t) => {
    if (s.a === t.a || s.a === t.b || s.b === t.a || s.b === t.b) return;
    if (side(s.p, s.q, t.p) !== side(s.p, s.q, t.q) && side(t.p, t.q, s.p) !== side(t.p, t.q, s.q)) n++;
  }));
  return n;
}
/** Route lines that run through the dot of a device they do not belong to. */
function throughDots(v: NetView, P: Points): number {
  let n = 0;
  for (const e of edgesOf(v)) if (e.route) {
    const a = P.get(e.a)!, b = P.get(e.b)!, L = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    for (const [id, p] of P) if (id !== e.a && id !== e.b) {
      const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L));
      if (Math.hypot(a.x + t * (b.x - a.x) - p.x, a.y + t * (b.y - a.y) - p.y) < 7) n++;
    }
  }
  return n;
}
const rng = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

/** A random network: `hubs` is how strongly devices gather behind the same few routers. */
function random(seed: number, n: number, hubs = 0.5, roots = 1): NetView {
  const r = rng(seed);
  const list: MiniNode[] = Array.from({ length: roots }, (_, i) => ({ id: `c${i}`, role: 'root' as Role }));
  const routers = list.map((x) => x.id);
  for (let i = 0; i < n; i++) {
    const role: Role = r() < 0.6 ? 'router' : 'end';
    const parent = routers[Math.floor(r() ** (1 + 3 * hubs) * routers.length)];
    list.push({ id: `n${i}`, role, parent, raw: Math.floor(r() * 255) });
    if (role === 'router') routers.push(`n${i}`);
  }
  const v = mini('zigbee', list);
  for (let i = 0; i < n * 4; i++) {
    const a = routers[Math.floor(r() * routers.length)], b = routers[Math.floor(r() * routers.length)];
    if (a !== b) v.g.links.push({ a, b, raw: Math.floor(r() * 255), quality: 'fair', views: [] });
  }
  return v;
}
const SIZES = { wide: [1160, 640, false], full: [1900, 950, false], small: [600, 420, false], phone: [390, 560, true] } as const;
const draw = (v: NetView, [w, h, phone]: readonly [number, number, boolean], s = memStorage()) => {
  clearPlaces(undefined, s);
  return fitWeb(v, placesFor(v, w / h, s), { x: 0, y: 0, w, h }, phone);
};

describe('Web view: route lines never cross (1.10.1)', () => {
  for (const [name, size] of Object.entries(SIZES))
    it(`random networks, ${name}`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const v = random(seed, 8 + seed * 7, (seed % 4) / 3, 1 + (seed % 3 === 0 ? 2 : 0));
        expect(crossings(v, draw(v, size)), `seed ${seed}`).toBe(0);
      }
    });

  it('a chain, a star and a caterpillar', () => {
    const chain = mini('zigbee', [{ id: 'c', role: 'root' }, ...Array.from({ length: 25 }, (_, i): MiniNode => ({ id: `r${i}`, role: 'router', parent: i ? `r${i - 1}` : 'c', raw: 100 }))]);
    const star = mini('zigbee', [{ id: 'c', role: 'root' }, ...Array.from({ length: 60 }, (_, i): MiniNode => ({ id: `r${i}`, role: 'router', parent: 'c', raw: 100 }))]);
    const cat = mini('zigbee', [{ id: 'c', role: 'root' }, ...Array.from({ length: 40 }, (_, i): MiniNode => ({ id: `r${i}`, role: 'router', parent: i < 4 ? 'c' : `r${Math.floor(i / 4) - 1}`, raw: 100 }))]);
    for (const v of [chain, star, cat]) for (const s of Object.values(SIZES)) expect(crossings(v, draw(v, s))).toBe(0);
  });

  it('holds when the card changes size after the places were kept', () => {
    const v = random(5, 60), s = memStorage();
    clearPlaces(undefined, s);
    const p = placesFor(v, 1.8, s);
    for (const [w, h, phone] of Object.values(SIZES)) expect(crossings(v, fitWeb(v, p, { x: 0, y: 0, w, h }, phone))).toBe(0);
  });

  it('holds when devices change their route between scans, and most devices stay where they were', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const r = rng(seed * 99), s = memStorage(), v = random(seed, 60);
      clearPlaces(undefined, s);
      let P = placesFor(v, 1.6, s);
      for (let scan = 0; scan < 5; scan++) {
        const T = v.topo.parent, ids = [...T.keys()].filter((id) => T.get(id)), next = new Map(T);
        for (let i = 0; i < 3; i++) {
          const id = ids[Math.floor(r() * ids.length)];
          const under = (x: string | null | undefined): boolean => !!x && (x === id || under(next.get(x)));
          const to = [...T.keys()].filter((x) => v.g.nodes.get(x)!.role !== 'end' && !under(x));
          next.set(id, to[Math.floor(r() * to.length)]);
        }
        (v as { topo: unknown }).topo = { ...v.topo, parent: next };
        const Q = placesFor(v, 1.6, s);
        expect(crossings(v, fitWeb(v, Q, { x: 0, y: 0, w: 1160, h: 640 }, false)), `seed ${seed} scan ${scan}`).toBe(0);
        const stayed = Object.keys(Q).filter((id) => Math.hypot(Q[id][0] - P[id][0], Q[id][1] - P[id][1]) < 0.02).length;
        expect(stayed / Object.keys(Q).length, `seed ${seed} scan ${scan}`).toBeGreaterThan(0.5);
        P = Q;
      }
    }
  }, 30000);

  it('holds when a device is added', () => {
    const s = memStorage(), v = random(3, 40);
    clearPlaces(undefined, s);
    placesFor(v, 1.6, s);
    const list = [...v.g.nodes.values()].map((n): MiniNode => ({ id: n.id, role: n.role, parent: v.topo.parent.get(n.id), raw: 90 }));
    for (const parent of ['c0', 'n0', 'n1', 'n2']) if (v.g.nodes.get(parent)!.role !== 'end') list.push({ id: `new-${parent}`, role: 'end', parent, raw: 90 });
    const w = mini('zigbee', list);
    expect(crossings(w, fitWeb(w, placesFor(w, 1.6, s), { x: 0, y: 0, w: 1160, h: 640 }, false))).toBe(0);
  });

  it('routes that go round in a circle do not hang the card', () => {
    const v = mini('zigbee', [{ id: 'c', role: 'root' }, { id: 'x', role: 'router', parent: 'y', raw: 9 }, { id: 'y', role: 'router', parent: 'z', raw: 9 }, { id: 'z', role: 'router', parent: 'x', raw: 9 }, { id: 'e', role: 'end', parent: 'x', raw: 9 }]);
    const s = memStorage();
    expect(draw(v, SIZES.wide, s).size).toBe(5);
    const w = mini('zigbee', [...[...v.g.nodes.values()].map((n): MiniNode => ({ id: n.id, role: n.role, parent: v.topo.parent.get(n.id), raw: 9 })), { id: 'f', role: 'end', parent: 'y', raw: 9 }]);
    expect(Object.keys(placesFor(w, 1.6, s))).toHaveLength(6);
  });

  it('on a wide card hardly any line runs through another device', () => {
    let n = 0, all = 0;
    for (let seed = 1; seed <= 10; seed++) { const v = random(seed, 60); n += throughDots(v, draw(v, SIZES.wide)); all += 60; }
    expect(n / all).toBeLessThan(0.01);
  }, 20000);

  it('300 devices do not take long', () => {
    const v = random(1, 320);
    arrange(random(2, 60), 1.5); // warm up
    const t = performance.now();
    expect(crossings(v, draw(v, SIZES.full))).toBe(0);
    expect(performance.now() - t).toBeLessThan(3000); // 0.4 to 1.1 s measured; the limit leaves room for a busy computer
  }, 20000);
});
