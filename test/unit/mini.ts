// A small hand-made NetView for unit tests that only read nodes, parents, inferred links and plqi (1.6).
import type { MeshNode, Protocol, Role } from '../../src/model';
import type { NetView } from '../../src/views/common';

export interface MiniNode { id: string; role: Role; parent?: string | null; raw?: number; inferred?: boolean; available?: boolean; deviceId?: string }

export function mini(protocol: Protocol, list: MiniNode[], rootIds = list.filter((n) => n.role === 'root').map((n) => n.id)): NetView {
  const nodes = new Map<string, MeshNode>(list.map((n) => [n.id, {
    id: n.id, protocol, role: n.role, name: n.id, label: n.id, available: n.available ?? true, kind: n.role === 'root' ? 'coord' : n.role === 'end' ? 'end' : 'router',
    hasNeighbourTable: true, deviceId: n.deviceId ?? `dev_${n.id}`,
  }]));
  const parent = new Map(list.map((n) => [n.id, n.parent ?? null]));
  const plqi = new Map(list.map((n) => [n.id, n.raw ?? -1]));
  const inferred = new Set(list.filter((n) => n.inferred).map((n) => n.id));
  const g = { protocol, rootIds, nodes, links: [], routes: [], childOf: new Map(), unknownNeighbours: 0, fetchedAt: new Date(0), warnings: [] };
  const topo = { parent, plqi, inferred, hops: new Map(), kids: new Map(), ends: new Map(), backups: new Map(), stats: { weakUplinks: 0, offline: 0 } };
  return { net: protocol, g, topo } as unknown as NetView;
}

/** An in-memory Storage. */
export function memStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), clear: () => m.clear(), raw: m };
}
