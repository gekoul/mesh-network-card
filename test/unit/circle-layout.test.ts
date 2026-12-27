import { describe, expect, it } from 'vitest';
import { normaliseThread } from '../../src/adapters/thread';
import { normaliseZha } from '../../src/adapters/zha';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import { layoutRings, ringMembers } from '../../src/views/circle-layout';
import type { NetView } from '../../src/views/common';
import { cfg, reg, threadRaw, zhaDevices } from '../helpers';

const registries = buildRegistries(reg.areas, reg.floors);
const zg = normaliseZha(zhaDevices, registries, cfg);
const th = normaliseThread(threadRaw(), registries, cfg);
const zigbee: NetView = { net: 'zigbee', g: zg, topo: computeTopology(zg, cfg) };
const thread: NetView = { net: 'thread', g: th, topo: computeTopology(th, cfg) };
const routers = (v: NetView) => [...v.g.nodes.values()].filter((n) => n.role !== 'end').length;

describe('ringMembers', () => {
  it('holds every router once, end devices none, top floor first', () => {
    const m = ringMembers(zigbee);
    const ids = m.flatMap((g) => g.ids);
    expect(ids.length).toBe(routers(zigbee));
    expect(new Set(ids).size).toBe(ids.length);
    const idx = m.map((g) => g.colorIndex);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });
  it('puts the root first in its floor', () => {
    const gr = ringMembers(zigbee).find((g) => g.ids.some((id) => zg.nodes.get(id)!.role === 'root'))!;
    expect(zg.nodes.get(gr.ids[0])!.role).toBe('root');
  });
});

describe('layoutRings', () => {
  it('places each router once on the ring, inside the box', () => {
    const L = layoutRings([zigbee], 900, 760, { phone: false });
    expect(L.nodes.size).toBe(routers(zigbee));
    for (const n of L.nodes.values()) {
      expect(Math.hypot(n.x - L.cx, n.y - L.cy)).toBeCloseTo(L.radii[0], 6);
      expect(n.x).toBeGreaterThan(0);
      expect(n.x).toBeLessThan(900);
    }
    expect(L.order[0].length).toBe(L.nodes.size);
  });
  it('dual ring: Zigbee outside, Thread at 0.56 R, floor arcs shared and not overlapping', () => {
    const L = layoutRings([zigbee, thread], 900, 760, { phone: false });
    expect(L.radii).toHaveLength(2);
    expect(L.radii[1]).toBeCloseTo(L.radii[0] * 0.56, 6);
    for (const id of L.order[0]) expect(L.nodes.get(id)!.ring).toBe(0);
    for (const id of L.order[1]) expect(L.nodes.get(id)!.ring).toBe(1);
    const arcs = [...L.arcs].sort((a, b) => a.a0 - b.a0);
    for (let i = 1; i < arcs.length; i++) expect(arcs[i].a0).toBeGreaterThan(arcs[i - 1].a1);
    expect(arcs[arcs.length - 1].a1 - arcs[0].a0).toBeLessThan(2 * Math.PI);
    expect(L.labelChars).toEqual([16, 12]);
    expect(L.maxDots).toBe(4);
  });
  it('a node of one floor stays inside that floor arc on both rings', () => {
    const L = layoutRings([zigbee, thread], 900, 760, { phone: false });
    for (const v of [zigbee, thread])
      for (const n of v.g.nodes.values()) {
        const p = L.nodes.get(n.id);
        if (!p || !n.floor) continue;
        const arc = L.arcs.find((a) => a.floorId === n.floor!.id)!;
        expect(p.a).toBeGreaterThan(arc.a0);
        expect(p.a).toBeLessThan(arc.a1);
      }
  });
  it('phone: no labels, three dots, minimum radius kept', () => {
    const L = layoutRings([thread], 300, 300, { phone: true });
    expect(L.labelChars).toEqual([0]);
    expect(L.maxDots).toBe(3);
    expect(L.radii[0]).toBeGreaterThanOrEqual(90);
  });
});
