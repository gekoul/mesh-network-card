import { describe, expect, it } from 'vitest';
import { normaliseThread, type ThreadRaw } from '../../src/adapters/thread';
import { normaliseConfig } from '../../src/config';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import { cfg, reg, threadRaw } from '../helpers';

// Issue #24: Thread routers that are not Matter devices (an ESPHome router, another border router) are known only from the
// neighbour tables of the Matter devices around them. Synthetic network, no real addresses.
const R = buildRegistries(reg.areas, reg.floors);
const BR = 'a2b3c4d5e6f70811', X = 'b1c2d3e4f5061722', Y = 'c1c2d3e4f5061733';
const BR_ID = 29, X_ID = 5, Y_ID = 9;
const PART = 1175058232, OLD = 631091711;
const num = (h: string) => Number(BigInt('0x' + h));
const nb = (ext: string, routerId: number, more: Record<string, unknown> = {}) => ({ '0': num(ext), '2': routerId << 10, '5': 3, '6': -60, '11': true, '13': false, ...more });

interface N { id: string; nbs: Record<string, unknown>[]; part?: number; leader?: number; role?: number; up?: boolean; mac?: string }
function net(list: N[]): ThreadRaw {
  const nodes: ThreadRaw['nodes'] = {};
  list.forEach((n, i) => {
    nodes[n.id] = {
      available: n.up ?? true, macAddress: n.mac ?? 'd0000000000000' + (10 + i), networkType: 'thread', nodeType: n.role === 5 ? 'routing_end_device' : 'sleepy_end_device',
      attributes: { '0/53/0': 15, '0/53/1': n.role ?? 2, '0/53/9': n.part ?? PART, '0/53/13': n.leader ?? BR_ID, '0/53/7': n.nbs, '0/53/8': [] },
    };
  });
  return { entryId: 'e', devices: list.map((n) => ({ id: n.id, name: n.id, identifiers: [['matter', n.id]] })), nodes, borderRouters: [BR] };
}
/** The reporter's network: three sensors on the border router, three on a router Matter does not know. */
const issue24 = () => net([
  { id: 's1', nbs: [nb(BR, BR_ID)] }, { id: 's2', nbs: [nb(BR, BR_ID)], part: OLD }, { id: 's3', nbs: [nb(BR, BR_ID)], part: OLD },
  { id: 's4', nbs: [nb(X, X_ID)], part: OLD }, { id: 's5', nbs: [nb(X, X_ID)], part: OLD }, { id: 's6', nbs: [nb(X, X_ID, { '5': 2 })], part: OLD },
]);
const run = (raw: ThreadRaw, c = cfg) => { const g = normaliseThread(raw, R, c); return { g, t: computeTopology(g, c), ext: [...g.nodes.values()].filter((n) => n.external) }; };

describe('Thread routers that are not in Matter (issue #24)', () => {
  it('draws the router with its devices under it, at their reported link quality', () => {
    const { g, t, ext } = run(issue24());
    expect(ext).toHaveLength(1);
    expect(ext[0]).toMatchObject({ role: 'router', name: 'Thread router (not in Matter)', available: true });
    expect(ext[0].deviceId).toBeUndefined();
    expect(ext[0].thread!.routerId).toBe(X_ID);
    expect(t.ends.get(ext[0].id)).toEqual(['thread:s4', 'thread:s5', 'thread:s6']);
    expect(t.plqi.get('thread:s6')).toBe(2);
    expect(t.orphans).toEqual([]);
    expect(g.unknownNeighbours).toBe(0);
    expect(t.stats).toMatchObject({ routers: 1, ends: 6, orphans: 0, hidden: 0, weakUplinks: 0 });
  });

  it('infers its uplink to the border router when it is the only other router', () => {
    const { g, t, ext } = run(issue24());
    expect(t.parent.get(ext[0].id)).toBe(`thread:br:${BR}`);
    expect(t.inferred.has(ext[0].id)).toBe(true);
    expect(t.plqi.get(ext[0].id)).toBe(-1); // nobody reported that link, so no quality is claimed
    expect(t.hops.get('thread:s4')).toBe(2);
    expect(g.links.some((l) => l.a.includes(':br:') && l.b === ext[0].id)).toBe(false);
  });

  it('does not warn of a split when the partitions have the same leader', () => {
    const { g } = run(issue24());
    expect(g.network!.partitions).toHaveLength(1);
    expect(g.network!.stalePartitionReports).toBe(5);
    expect(g.warnings).toEqual([]);
  });

  it('still warns of a split when the leaders differ and nothing links the two', () => {
    const raw = issue24();
    for (const id of ['s2', 's3']) raw.nodes[id]!.attributes['0/53/9'] = PART;
    for (const id of ['s4', 's5', 's6']) raw.nodes[id]!.attributes['0/53/13'] = X_ID;
    const { g, t, ext } = run(raw);
    expect(g.warnings.join()).toMatch(/may be split into 2/);
    expect(t.parent.get(ext[0].id)).toBeNull(); // another partition: no uplink to the border router is claimed
    expect(t.uplinkUnknown).toEqual([ext[0].id]);
  });

  it('leaves the uplink unknown when several routers are not in Matter', () => {
    const raw = issue24();
    raw.nodes.s6!.attributes['0/53/7'] = [nb(Y, Y_ID)];
    const { t, ext } = run(raw);
    expect(ext.map((n) => n.name)).toEqual(['Thread router b1c2 (not in Matter)', 'Thread router c1c2 (not in Matter)']);
    expect([...t.uplinkUnknown].sort()).toEqual(ext.map((n) => n.id).sort());
    expect(t.stats).toMatchObject({ hidden: 0, orphans: 0 });
  });

  it('takes the label by full address or by the 12 digits the card shows', () => {
    for (const key of [X, X.slice(0, 12), 'B1:C2:D3:E4:F5:06:17:22']) {
      const c = normaliseConfig({ type: 'custom:mesh-network-card', labels: { [key]: 'Hall router' } }).config;
      const { ext } = run(issue24(), c);
      expect(ext[0].label).toBe('Hall router');
      expect(ext[0].thread!.extAddress).toBe(X.slice(0, 12));
    }
  });

  it('keeps the same node id from one load to the next', () => {
    expect(run(issue24()).ext[0].id).toBe(run(issue24()).ext[0].id);
  });

  it('uses the link a Matter router reports to it', () => {
    const raw = net([
      { id: 'r1', role: 5, nbs: [nb(BR, BR_ID), nb(X, X_ID, { '5': 2 })], mac: 'e000000000000001' },
      { id: 's1', nbs: [nb(X, X_ID)] },
    ]);
    const { t, ext } = run(raw);
    expect(t.parent.get(ext[0].id)).toBe('thread:r1');
    expect(t.inferred.has(ext[0].id)).toBe(true);
    expect(t.plqi.get(ext[0].id)).toBe(2);
  });

  it('invents no router from unknown children, offline reporters, or an old address of a known router', () => {
    const child = net([{ id: 'r1', role: 5, nbs: [nb(BR, BR_ID), nb(X, X_ID, { '2': (3 << 10) + 7, '11': false, '13': true })] }]);
    expect(run(child).ext).toEqual([]);
    expect(run(child).g.unknownNeighbours).toBe(1);
    const reed = net([{ id: 's1', nbs: [nb(X, X_ID, { '2': (X_ID << 10) + 4 })] }]);
    expect(run(reed).ext).toEqual([]);
    const off = net([{ id: 's1', nbs: [nb(BR, BR_ID)] }, { id: 's2', nbs: [nb(X, X_ID)], up: false }]);
    expect(run(off).ext).toEqual([]);
    const old = net([{ id: 's1', nbs: [nb(BR, BR_ID)] }, { id: 's2', nbs: [nb(X, BR_ID)] }]);
    expect(run(old).ext).toEqual([]);
  });

  it('changes nothing on a network whose routers are all in Matter', () => {
    const { g, t } = run(threadRaw());
    expect([...g.nodes.values()].filter((n) => n.external)).toEqual([]);
    expect(t.uplinkUnknown).toEqual([]);
  });
});
