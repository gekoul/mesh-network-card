import { describe, expect, it } from 'vitest';
import type { MeshGraph, MeshNode } from '../../src/model';
import { linkKey } from '../../src/model';
import { computeTopology } from '../../src/topology';
import { cfg } from '../helpers';

const node = (id: string, role: MeshNode['role'], extra: Partial<MeshNode> = {}): MeshNode => ({
  id, protocol: 'zigbee', role, name: id, label: id, available: true, kind: role === 'root' ? 'coord' : role === 'end' ? 'end' : 'router', hasNeighbourTable: true, ...extra,
});
function graph(nodes: MeshNode[], links: [string, string, number][], routes: [string, string, ('route-table' | 'inferred')?][], childOf: [string, string, number][] = []): MeshGraph {
  const cm = new Map<string, { parent: string; raw: number }[]>();
  for (const [c, p, raw] of childOf) cm.set(c, [...(cm.get(c) ?? []), { parent: p, raw }]);
  return {
    protocol: 'zigbee', rootIds: nodes.filter((n) => n.role === 'root').map((n) => n.id), nodes: new Map(nodes.map((n) => [n.id, n])),
    links: links.map(([a, b, raw]) => ({ a, b, raw, quality: 'good', views: [] })),
    routes: routes.map(([from, nextHop, source]) => ({ from, nextHop, source: source ?? 'route-table' })),
    childOf: cm, unknownNeighbours: 0, fetchedAt: new Date(0), warnings: [],
  };
}

describe('computeTopology', () => {
  it('follows routes to the root and counts hops', () => {
    const t = computeTopology(graph([node('C', 'root'), node('R1', 'router'), node('R2', 'router'), node('E', 'end')],
      [['C', 'R1', 200], ['R1', 'R2', 120], ['R2', 'E', 90], ['C', 'R2', 60]], [['R1', 'C'], ['R2', 'R1']], [['E', 'R2', 90]]), cfg);
    expect(t.parent.get('R2')).toBe('R1');
    expect(t.hops.get('R2')).toBe(2);
    expect(t.hops.get('E')).toBe(3);
    expect(t.kids.get('C')).toEqual(['R1']);
    expect(t.ends.get('R2')).toEqual(['E']);
    expect(t.plqi.get('R2')).toBe(120);
  });

  it('lists backups as router links other than the parent link, best first', () => {
    const t = computeTopology(graph([node('C', 'root'), node('R1', 'router'), node('R2', 'router'), node('R3', 'router')],
      [['C', 'R1', 200], ['R1', 'R2', 120], ['C', 'R2', 60], ['R2', 'R3', 150], ['C', 'R3', 40]], [['R1', 'C'], ['R2', 'R1'], ['R3', 'R2']]), cfg);
    expect(t.backups.get('R2')).toEqual([{ id: 'C', raw: 60 }]);
    expect(t.backups.get('C')).toEqual([{ id: 'R2', raw: 60 }, { id: 'R3', raw: 40 }]);
  });

  it('survives a route cycle: the nodes in it are hidden, not looping', () => {
    const t = computeTopology(graph([node('C', 'root'), node('A', 'router'), node('B', 'router')], [['A', 'B', 100]], [['A', 'B'], ['B', 'A']]), cfg);
    expect(t.hops.get('A')).toBeNull();
    expect(t.hidden.sort()).toEqual(['A', 'B']);
  });

  it('reports orphans and routers without a route', () => {
    const t = computeTopology(graph([node('C', 'root'), node('R', 'router'), node('E', 'end')], [], []), cfg);
    expect(t.orphans).toEqual(['E']);
    expect(t.hidden).toEqual(['R']);
  });

  it('picks the end device parent with the best link', () => {
    const t = computeTopology(graph([node('C', 'root'), node('R1', 'router'), node('R2', 'router'), node('E', 'end')], [], [['R1', 'C'], ['R2', 'C']],
      [['E', 'R1', 40], ['E', 'R2', 180]]), cfg);
    expect(t.parent.get('E')).toBe('R2');
  });

  it('computes the summary stats', () => {
    const f = (id: string) => ({ floor: { id, name: id, level: 0, colorIndex: id === 'up' ? 0 : 1 } });
    const t = computeTopology(graph([node('C', 'root', f('down')), node('R1', 'router', f('down')), node('R2', 'router', { ...f('up'), available: false }), node('E', 'end', f('up'))],
      [['C', 'R1', 200], ['R1', 'R2', 50]], [['R1', 'C'], ['R2', 'R1']], [['E', 'R2', 200]]), cfg);
    expect(t.stats).toMatchObject({ routers: 2, ends: 1, direct: 1, deepest: 2, weakUplinks: 1, weakRouterUplinks: 1, offline: 1, crossFloor: 1, orphans: 0, hidden: 0 });
    expect(t.stats.floorMatrix).toEqual({ 'up→down': 1, 'down→down': 1 });
    expect(linkKey('b', 'a')).toBe(linkKey('a', 'b'));
  });
});
