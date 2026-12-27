import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchThread, normaliseThread } from '../../src/adapters/thread';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import type { HomeAssistant } from '../../src/types';
import { cfg, reg, threadRaw } from '../helpers';

// 1.8.1: a Matter device that does not answer matter/node_diagnostics must not hold up the whole Thread map.
const raw = threadRaw();
const never = new Promise<never>(() => {});

function fakeHass(o: { silent?: string[]; silentRest?: string[]; otbr?: boolean } = {}): HomeAssistant {
  return {
    states: {},
    callWS: async (m: { type: string; device_id?: string }) => {
      if (m.type === 'config_entries/get') return [{ entry_id: raw.entryId, state: 'loaded' }];
      if (m.type === 'config/device_registry/list') return raw.devices;
      if (m.type === 'otbr/info') return o.otbr === false ? never : { a: { extended_address: raw.borderRouters[0] } };
      if (o.silent?.includes(m.device_id!)) return never;
      const n = raw.nodes[m.device_id!]!;
      return { available: n.available, mac_address: n.macAddress };
    },
    callApi: async (_: string, path: string) => {
      const id = path.split('/').pop()!;
      if (o.silentRest?.includes(id)) return never;
      const n = raw.nodes[id]!;
      return { data: { node: { available: n.available, attributes: n.attributes } } };
    },
  } as unknown as HomeAssistant;
}

/** The result once `ms` have passed, or 'still loading'. */
async function after(ms: number, hass: HomeAssistant) {
  const p = fetchThread(hass, cfg);
  const late = new Promise<'still loading'>((r) => setTimeout(() => r('still loading'), ms));
  await vi.advanceTimersByTimeAsync(ms);
  return Promise.race([p, late]);
}
const shape = (r: Awaited<ReturnType<typeof fetchThread>>) => {
  const g = normaliseThread(r, buildRegistries(reg.areas, reg.floors), cfg);
  const t = computeTopology(g, cfg);
  return { nodes: [...g.nodes.values()].map((n) => [n.id, n.role, n.available, n.thread]), parents: [...t.parent], stats: t.stats };
};

describe('slow Matter devices', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const ids = raw.devices.map((d) => d.id);

  it('two silent devices: the map is there within 6 s, the same as when all answer', async () => {
    const all = await after(1000, fakeHass());
    const some = await after(6000, fakeHass({ silent: [ids[1], ids[6]] }));
    if (all === 'still loading' || some === 'still loading') throw new Error('still loading');
    expect(shape(some)).toEqual(shape(all));
  });

  it('every device silent: still a full map, not one wait after another', async () => {
    const all = await after(1000, fakeHass());
    const none = await after(11000, fakeHass({ silent: ids }));
    if (all === 'still loading' || none === 'still loading') throw new Error('still loading');
    expect(shape(none)).toEqual(shape(all));
  });

  it('no answer from the diagnostics download or the border router either: it still ends', async () => {
    const r = await after(31000, fakeHass({ silentRest: [ids[0]], otbr: false }));
    if (r === 'still loading') throw new Error('still loading');
    expect(r.borderRouters).toEqual([]);
    expect(r.nodes[ids[0]]).toMatchObject({ available: raw.nodes[ids[0]]!.available, attributes: {} });
  });

  it('a Wi-Fi interface is not taken for a Thread address', async () => {
    const h = fakeHass({ silent: [ids[0]] });
    h.callApi = (async () => ({ data: { node: { available: true, attributes: { '0/51/0': [{ '4': 'qrvM3e7/', '7': 1 }] } } } })) as never;
    const r = await after(6000, h);
    if (r === 'still loading') throw new Error('still loading');
    expect(r.nodes[ids[0]]!.macAddress).toBeUndefined();
  });
});
