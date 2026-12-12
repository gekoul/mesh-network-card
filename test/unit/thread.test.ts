import { describe, expect, it } from 'vitest';
import { compute as legacy, LEGACY_BR } from '../legacy/thread-mesh-circle-1.0.1.js';
import { normaliseThread, selectMatterDevices } from '../../src/adapters/thread';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import { cfg, legacyThreadInput, reg, threadRaw } from '../helpers';

const raw = threadRaw();
const R = buildRegistries(reg.areas, reg.floors);
const brId = `thread:br:${raw.borderRouters[0]}`;
const id = (k: string) => (k === LEGACY_BR ? brId : `thread:${k}`);

describe('Thread adapter, route tables ignored: parity with thread-mesh-circle-card 1.0.1', () => {
  const graph = normaliseThread(raw, R, cfg, { useRouteTable: false });
  const topo = computeTopology(graph, cfg);
  const old = legacy(legacyThreadInput(), raw.borderRouters, reg.areas, reg.floors);

  it('same parents, hops, end devices, orphans, hidden routers and unknown neighbours', () => {
    for (const n of Object.values<any>(old.N)) {
      expect(topo.parent.get(id(n.ieee)) ?? null, n.name).toBe(n.parent ? id(n.parent) : null);
      expect(topo.hops.get(id(n.ieee)) ?? null, n.name).toBe(n.hops);
      expect(graph.nodes.get(id(n.ieee))!.role, n.name).toBe(n.ieee === LEGACY_BR ? 'root' : n.type === 'EndDevice' ? 'end' : 'router');
    }
    for (const [k, list] of Object.entries<any[]>(old.sens)) expect(topo.ends.get(id(k)), k).toEqual(list.map((n) => id(n.ieee)));
    for (const [k, list] of Object.entries<string[]>(old.kids)) expect([...(topo.kids.get(id(k)) ?? [])].sort(), k).toEqual(list.map(id).sort());
    expect([...topo.orphans].sort()).toEqual(old.orphans.map((n: any) => id(n.ieee)).sort());
    expect([...topo.hidden].sort()).toEqual(old.hidden.map((n: any) => id(n.ieee)).sort());
    expect(graph.unknownNeighbours).toBe(old.unknown);
  });

  it('same backups', () => {
    for (const [k, list] of Object.entries<any[]>(old.bk)) {
      const got = (topo.backups.get(id(k)) ?? []).map((b) => `${b.id}:${b.raw}`).sort();
      expect(got, k).toEqual(list.map((b) => `${id(b.o)}:${b.q}`).sort());
    }
  });
});

describe('Thread adapter with route tables', () => {
  const graph = normaliseThread(raw, R, cfg);
  const topo = computeTopology(graph, cfg);

  it('takes router uplinks from the route tables and marks the rest inferred', () => {
    const src = graph.routes.reduce<Record<string, number>>((a, r) => ((a[r.source] = (a[r.source] ?? 0) + 1), a), {});
    expect(src['route-table']).toBeGreaterThan(0);
    for (const r of graph.routes) if (r.source === 'route-table') expect(r.pathCost).toBeTypeOf('number');
    for (const n of graph.nodes.values()) if (n.role === 'router' && topo.parent.get(n.id)) expect(topo.hops.get(n.id), n.label).not.toBeNull();
  });

  it('identifies nodes by RLOC16 and finds the border router', () => {
    expect(graph.rootIds).toEqual([brId]);
    expect(graph.nodes.get(brId)!.thread?.rloc16).toBe(0x0800);
    const routers = [...graph.nodes.values()].filter((n) => n.role === 'router' && n.thread?.rloc16 != null);
    expect(routers.length).toBeGreaterThan(8);
    for (const n of routers) expect(n.thread!.routerId).toBe(n.thread!.rloc16! >> 10);
  });

  it('reports the partitions and which one has the border router', () => {
    const parts = graph.network!.partitions!;
    expect(parts).toHaveLength(3);
    expect(parts.filter((p) => p.hasRoot)).toHaveLength(1);
    expect(parts.find((p) => p.hasRoot)!.leaderRouterId).toBe(2);
    expect(graph.network!.channel).toBe(22);
    expect(graph.warnings.some((w) => /partition/i.test(w))).toBe(true);
  });
});

describe('selectMatterDevices', () => {
  it('keeps Matter devices of the entry, and records without config_entries (1.0.1 tolerance)', () => {
    const devs = [
      { id: 'a', identifiers: [['matter', 'deviceid_X-01-MatterNodeDevice']], config_entries: ['E'] },
      { id: 'b', identifiers: [['matter', 'deviceid_X-02-MatterNodeDevice']] },
      { id: 'c', identifiers: [['matter', 'deviceid_X-03-MatterNodeDevice']], config_entries: ['OTHER'] },
      { id: 'd', identifiers: [['zha', '00:11']], config_entries: ['E'] },
    ];
    expect(selectMatterDevices(devs as never, 'E').map((d) => d.id)).toEqual(['a', 'b']);
  });
});
