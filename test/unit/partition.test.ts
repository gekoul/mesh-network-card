import { describe, expect, it } from 'vitest';
import { normaliseThread } from '../../src/adapters/thread';
import { buildRegistries } from '../../src/registries';
import { cfg, reg, threadRaw } from '../helpers';

// 1.4.1: cached partition ids that contradict the neighbour links are stale, not a split. The fixture is a capture in which
// the Matter server's cache showed three partitions (8, 8 and 1 nodes) while the border router led a single one.
const norm = (raw = threadRaw()) => normaliseThread(raw, buildRegistries(reg.areas, reg.floors), cfg);

describe('Thread partitions (1.4.1)', () => {
  it('places nodes linked into the border router partition there, and counts them as stale reports', () => {
    const g = norm();
    expect(g.network!.partitions).toHaveLength(1);
    expect(g.network!.partitions![0].hasRoot).toBe(true);
    expect(g.network!.stalePartitionReports).toBe(8);
    expect(g.warnings.join()).not.toMatch(/partition/);
    const moved = [...g.nodes.values()].filter((n) => n.thread?.stalePartitionId != null);
    expect(moved).toHaveLength(8);
    expect(moved.every((n) => n.thread!.partitionId === g.network!.partitions![0].id)).toBe(true);
  });

  it('leaves offline nodes out of the split count', () => {
    const g = norm();
    const off = [...g.nodes.values()].find((n) => n.name.endsWith('Thread Router 14'))!;
    expect(off.available).toBe(false);
    expect(g.network!.partitions![0].nodes).not.toContain(off.id);
  });

  it('still warns when online nodes have no link into the border router partition', () => {
    const raw = threadRaw();
    // Cut every neighbour table entry of the nodes in one cached partition, and the entries naming them: an island.
    const pid = 1194359043;
    const island = new Set(Object.entries(raw.nodes).filter(([, n]) => n?.attributes['0/53/9'] === pid && n.available).map(([id]) => id));
    expect(island.size).toBeGreaterThan(1);
    const key = (hex: string) => Number(BigInt('0x' + hex.replace(/[^0-9a-f]/gi, '')));
    const islandKeys = new Set([...island].map((id) => raw.nodes[id]!.macAddress).filter((m): m is string => !!m).map(key));
    // Island nodes keep only links among themselves; no one else names them.
    for (const [id, n] of Object.entries(raw.nodes)) {
      if (!n || !Array.isArray(n.attributes['0/53/7'])) continue;
      n.attributes['0/53/7'] = (n.attributes['0/53/7'] as Record<string, number>[]).filter((e) => island.has(id) === islandKeys.has(e['0']));
    }
    const g = norm(raw);
    expect(g.network!.partitions!.length).toBeGreaterThan(1);
    expect(g.warnings.join()).toMatch(/may be split into/);
  });
});
