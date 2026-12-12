// Turns the sanitised fixtures into the inputs the adapters (and the legacy code) take.
import zha from './fixtures/zha-house-a.json';
import thread from './fixtures/thread-house-a.json';
import registry from './fixtures/registry-house-a.json';
import type { ThreadRaw } from '../src/adapters/thread';
import type { ZhaDevice } from '../src/adapters/zha';
import { normaliseConfig } from '../src/config';

export const cfg = normaliseConfig({ type: 'custom:mesh-network-card' }).config;
export const zhaDevices = zha as unknown as ZhaDevice[];
export const reg = registry;

const nodeIdOf = (d: { identifiers: string[][] }) => parseInt(d.identifiers[0][1].split('-')[1], 16);
const ownExt = (attrs: Record<string, any>) => {
  const b = attrs['0/51/0']?.[0]?.['4'];
  return b ? [...atob(b)].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('') : undefined;
};

export function threadRaw(): ThreadRaw {
  const nodes: ThreadRaw['nodes'] = {};
  for (const d of thread.devices) {
    const n = thread.nodes.find((x) => x.node_id === nodeIdOf(d));
    nodes[d.id] = n ? { available: n.available, attributes: n.attributes as Record<string, unknown>, macAddress: ownExt(n.attributes) } : null;
  }
  return { entryId: thread.matter_entry_id, devices: thread.devices as ThreadRaw['devices'], nodes, borderRouters: [thread.otbr.extended_address] };
}

/** The legacy Thread card's input, built from the same fixture. */
export function legacyThreadInput() {
  return thread.devices.map((d) => {
    const n = thread.nodes.find((x) => x.node_id === nodeIdOf(d))!;
    const a = n.attributes as Record<string, any>;
    return { dev: d, nd: { mac_address: ownExt(a), node_type: null, available: n.available }, nbrs: a['0/53/7'] ?? null, role: a['0/53/1'], available: n.available };
  });
}
