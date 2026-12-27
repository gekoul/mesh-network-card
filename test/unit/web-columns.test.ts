import { beforeEach, describe, expect, it } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { edgesOf } from '../../src/views/graph';
import { fitWeb, labelsThatFit, netBoxes } from '../../src/views/web-layout';
import { arrange, clearPlaces, placesFor, PLACES_KEY } from '../../src/views/places';
import { layoutColumns, spread } from '../../src/views/columns-layout';
import { legendSections } from '../../src/views/legend';
import type { NetView, ViewCtx } from '../../src/views/common';
import { localizer } from '../../src/localize';
import { cfg } from '../helpers';
import { mini } from './mini';

const N = [
  { id: 'c', role: 'root' }, { id: 'r1', role: 'router', parent: 'c', raw: 200 }, { id: 'r2', role: 'router', parent: 'c', raw: 60 },
  { id: 'r3', role: 'router', parent: 'r1', raw: 120 }, { id: 'e1', role: 'end', parent: 'r1', raw: 180 }, { id: 'e2', role: 'end', parent: 'r3', raw: 90 },
  { id: 'lost', role: 'end', available: false },
] as Parameters<typeof mini>[1];
const net = () => {
  const v = mini('zigbee', N);
  v.g.links.push({ a: 'r2', b: 'r1', raw: 10, quality: 'poor', views: [] }); // below min_lqi: still a connection
  return v;
};
const store = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, s: string) => void m.set(k, s) }; };

describe('edges (1.10): every connection, routes apart from the rest', () => {
  it('has one route per device with a parent, child first, and every other link', () => {
    const e = edgesOf(net());
    expect(e.filter((x) => x.route).map((x) => `${x.a}>${x.b}`).sort()).toEqual(['e1>r1', 'e2>r3', 'r1>c', 'r2>c', 'r3>r1']);
    expect(e.filter((x) => !x.route)).toMatchObject([{ a: 'r2', b: 'r1', raw: 10 }]);
  });
  it('a route that no table reported is still an edge', () => {
    const v = net();
    v.g.links = v.g.links.filter((l) => !(l.a === 'r3' || l.b === 'r3'));
    expect(edgesOf(v).some((x) => x.route && x.a === 'r3' && x.b === 'r1')).toBe(true);
  });
});

describe('places (1.10): a device keeps its place', () => {
  let s: ReturnType<typeof store>;
  beforeEach(() => { s = store(); clearPlaces(undefined, s); });
  it('gives every connected device a place between 0 and 1, the same each time', () => {
    const p = arrange(net(), 1.3);
    expect(Object.keys(p).sort()).toEqual(['c', 'e1', 'e2', 'r1', 'r2', 'r3']);
    for (const [x, y] of Object.values(p)) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(1); }
    expect(arrange(net(), 1.3)).toEqual(p);
  });
  it('is remembered when the links change', () => {
    const p = placesFor(net(), 1.3, s);
    const v = net();
    for (const l of v.g.links) l.raw = 255 - l.raw;
    expect(placesFor(v, 0.5, s)).toEqual(p);
    expect(JSON.parse(s.m.get(PLACES_KEY)!).zigbee.r1).toEqual(p.r1);
  });
  it('a new device gets a place; the others do not move', () => {
    const p = placesFor(net(), 1.3, s);
    const v = mini('zigbee', [...N, { id: 'new', role: 'router', parent: 'r3', raw: 200 }] as typeof N);
    const q = placesFor(v, 1.3, s);
    expect(q.new).toHaveLength(2);
    for (const id of Object.keys(p)) expect(q[id]).toEqual(p[id]);
  });
  it('broken storage is ignored', () => {
    s.m.set(PLACES_KEY, '{"zigbee":{"r1":["x",null],"c":7}}');
    const p = placesFor(net(), 1.3, s);
    expect(p.r1.every(Number.isFinite) && p.c.every(Number.isFinite)).toBe(true);
  });
  it('one device alone is placed, not divided by zero', () => {
    const p = arrange(mini('zigbee', [{ id: 'c', role: 'root' }]), 1);
    expect(p.c.every(Number.isFinite)).toBe(true);
  });
});

describe('web layout (1.10)', () => {
  it('puts every device inside the box, apart from each other; unconnected ones along the bottom', () => {
    const v = net(), P = fitWeb(v, arrange(v, 1.3), { x: 0, y: 0, w: 800, h: 600 }, false);
    expect(P.size).toBe(7);
    const a = [...P.values()];
    for (const p of a) { expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(800); expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(600); }
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(Math.abs(a[i].x - a[j].x) > 80 || Math.abs(a[i].y - a[j].y) > 24).toBe(true);
    expect(P.get('lost')!.y).toBe(Math.max(...a.map((p) => p.y)));
  });
  it('several networks: side by side when wide, stacked on a phone, without overlap', () => {
    const v = [net(), mini('thread', [{ id: 'b', role: 'root' }])];
    const [a, b] = netBoxes(v, 900, 600, false);
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.w);
    expect(a.w).toBeGreaterThan(b.w);
    const [c, d] = netBoxes(v, 360, 600, true);
    expect(d.y).toBeGreaterThanOrEqual(c.y + c.h);
  });
  it('names that would cover each other are left out, the more important one stays', () => {
    const on = labelsThatFit([{ id: 'a', x: 50, y: 50, w: 60, r: 7 }, { id: 'b', x: 70, y: 52, w: 60, r: 4 }, { id: 'c', x: 300, y: 50, w: 60, r: 4 }]);
    expect([...on].sort()).toEqual(['a', 'c']);
  });
});

describe('columns layout (1.10)', () => {
  it('one column per hop; devices without a route below', () => {
    const L = layoutColumns(net(), { width: 900, height: 600, hops: 3, phone: false });
    const x = (id: string) => L.nodes.get(id)!.x;
    expect(x('c')).toBeLessThan(x('r1'));
    expect(x('r1')).toBe(x('r2'));
    expect(x('r3')).toBe(x('e1'));
    expect(x('r3')).toBeLessThan(x('e2'));
    expect(L.loose).toEqual(['lost']);
    expect(L.nodes.get('lost')!.y).toBeGreaterThan(Math.max(...['c', 'r1', 'r2', 'r3', 'e1', 'e2'].map((i) => L.nodes.get(i)!.y)));
    expect(L.height).toBeGreaterThan(L.nodes.get('lost')!.y);
  });
  it('keeps names apart and in order, as close to their wish as possible', () => {
    expect(spread([10, 10, 10], 20, 0, 100)).toEqual([0, 20, 40]);
    expect(spread([50, 50], 20, 0, 100)).toEqual([40, 60]);
    expect(spread([5, 95], 20, 0, 100)).toEqual([5, 95]);
    expect(spread([99, 99], 20, 0, 100)).toEqual([80, 100]);
  });
  it('grows taller instead of squeezing a full column', () => {
    const many = mini('zigbee', [{ id: 'c', role: 'root' }, ...Array.from({ length: 80 }, (_, i) => ({ id: `r${i}`, role: 'router', parent: 'c', raw: 200 }))] as typeof N);
    const L = layoutColumns(many, { width: 900, height: 600, hops: 1, phone: false });
    const y = [...Array(80)].map((_, i) => L.nodes.get(`r${i}`)!.y).sort((a, b) => a - b);
    expect(Math.min(...y.slice(1).map((v, i) => v - y[i]))).toBeGreaterThanOrEqual(19.9);
    expect(L.height).toBeGreaterThan(1500);
  });
});

describe('config and legend know the new views', () => {
  it('accepts web and columns', () => {
    for (const v of ['web', 'columns']) expect(normaliseConfig({ default_view: v }).config.default_view).toBe(v);
  });
  it('the other links are thin grey lines there', () => {
    const c = { t: localizer({ language: 'en' } as never), cfg, phone: false, trend: {}, bat: () => undefined, base: { compare: false, diff: {} }, floorColor: () => '#123456' } as unknown as ViewCtx;
    for (const view of ['web', 'columns'] as const) {
      const items = legendSections([net()] as NetView[], c, view).flatMap((s) => s.items);
      expect(items.find((i) => i.id === 'backup')!.name).toBe('Thin grey: backup link');
    }
  });
});
