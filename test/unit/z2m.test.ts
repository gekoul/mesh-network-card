import { describe, expect, it } from 'vitest';
import { normaliseZ2m, readCache, slimMap, writeCache, z2mIeee, z2mToZha, type Z2mCache, type Z2mMap } from '../../src/adapters/z2m';
import { normaliseZha } from '../../src/adapters/zha';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import { cfg, reg, zhaDevices } from '../helpers';

// The ZHA fixture written as Zigbee2MQTT would report it: each neighbour-table entry is a link from the neighbour
// (source) to the device that reported it (target); routes ride on the reporting device's links.
const x = (ieee: string) => '0x' + ieee.replace(/:/g, '');
const num = (v: unknown) => (typeof v === 'number' ? v : parseInt(String(v), 16));
const REL = ['Parent', 'Child', 'Sibling', 'None', 'PreviousChild'];
function zhaToZ2m(): Z2mMap {
  const nodes = zhaDevices.map((d) => ({ ieeeAddr: x(d.ieee), friendlyName: d.user_given_name || d.name, type: d.device_type, networkAddress: num(d.nwk), lastSeen: 1765497600000 }));
  const links = zhaDevices.flatMap((d) => (d.neighbors ?? []).map((nb, i) => ({
    source: { ieeeAddr: x(nb.ieee) }, target: { ieeeAddr: x(d.ieee), networkAddress: num(d.nwk) },
    lqi: Number(nb.lqi), depth: Number(nb.depth ?? 0), relationship: Math.max(0, REL.indexOf(String(nb.relationship))),
    routes: i === 0 ? (d.routes ?? []).map((r) => ({ destinationAddress: num(r.dest_nwk), nextHop: num(r.next_hop), status: r.route_status === 'Active' ? 'ACTIVE' : 'INACTIVE' })) : [],
  })));
  return { nodes, links };
}

describe('Zigbee2MQTT adapter', () => {
  const R = buildRegistries(reg.areas, reg.floors);
  const zha = computeTopology(normaliseZha(zhaDevices, R, cfg), cfg);
  const cache: Z2mCache = { at: '2026-12-16T10:00:00.000Z', topic: 'zigbee2mqtt', channel: 15, map: zhaToZ2m() };
  const g = normaliseZ2m(cache, [], R, cfg);
  const topo = computeTopology(g, cfg);
  const id = (ieee: string) => `zigbee:${x(ieee)}`;

  it('draws the same mesh as ZHA from the same network: parents, hops, inferred uplinks and link values', () => {
    expect(g.nodes.size).toBe(zhaDevices.length);
    for (const d of zhaDevices) {
      const p = zha.parent.get(`zigbee:${d.ieee}`);
      expect(topo.parent.get(id(d.ieee)) ?? null, d.ieee).toBe(p ? `zigbee:${x(p.slice(7))}` : null);
      expect(topo.hops.get(id(d.ieee)), d.ieee).toBe(zha.hops.get(`zigbee:${d.ieee}`));
      expect(topo.inferred.has(id(d.ieee)), d.ieee).toBe(zha.inferred.has(`zigbee:${d.ieee}`));
      expect(topo.plqi.get(id(d.ieee)), d.ieee).toBe(zha.plqi.get(`zigbee:${d.ieee}`));
    }
  });

  it('marks the source, the channel and the map time', () => {
    expect(g.network?.source).toBe('zigbee2mqtt');
    expect(g.network?.channel).toBe(15);
    expect(g.fetchedAt.toISOString()).toBe(cache.at);
    expect([...g.nodes.values()].every((n) => n.source === 'zigbee2mqtt')).toBe(true);
  });

  it('takes names, areas and availability from the HA device registry and entity states', () => {
    const first = cache.map.nodes.find((n) => n.type === 'Router')!;
    const dev = { id: 'dev1', identifiers: [['mqtt', `zigbee2mqtt_${first.ieeeAddr}`]], area_id: reg.areas[0].area_id, name: 'Z2M name', name_by_user: 'Hall - Plug' };
    const devs = z2mToZha(cache.map, [dev], [{ entity_id: 'switch.p', device_id: 'dev1' }], { 'switch.p': { state: 'unavailable', attributes: {} } });
    const d = devs.find((x) => x.ieee === first.ieeeAddr)!;
    expect(d.user_given_name).toBe('Hall - Plug');
    expect(d.area_id).toBe(reg.areas[0].area_id);
    expect(d.available).toBe(false);
    expect(d.device_reg_id).toBe('dev1');
    expect(devs.find((x) => x.ieee !== first.ieeeAddr)!.available).toBe(true);
  });

  it('reads the IEEE address from HA identifiers, the bridge carrying the coordinator', () => {
    expect(z2mIeee({ identifiers: [['mqtt', 'zigbee2mqtt_0x00158D0001A2B3C4']] })).toBe('0x00158d0001a2b3c4');
    expect(z2mIeee({ identifiers: [['mqtt', 'zigbee2mqtt_bridge_0x00124b0001a2b3c4']] })).toBe('0x00124b0001a2b3c4');
    expect(z2mIeee({ identifiers: [['zha', '00:15']] })).toBeNull();
  });

  it('keeps only what it draws from a raw networkmap response, and caches it', () => {
    const raw = { data: { type: 'raw', value: { nodes: [{ ieeeAddr: '0x1', friendlyName: 'A', type: 'Coordinator', networkAddress: 0, extra: 'x' }],
      links: [{ source: { ieeeAddr: '0x2' }, target: { ieeeAddr: '0x1' }, linkquality: 120, depth: 1, relationship: 1, routes: [] }] } }, status: 'ok' };
    const m = slimMap(raw);
    expect(m.nodes[0]).not.toHaveProperty('extra');
    expect(m.links[0].lqi).toBe(120);
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    writeCache({ at: 'now', topic: 'z', map: m }, s);
    expect(readCache('z', s)?.map.nodes).toHaveLength(1);
    expect(readCache('other', s)).toBeNull();
  });
});
