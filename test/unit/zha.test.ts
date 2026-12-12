import { describe, expect, it } from 'vitest';
import { compute as legacy } from '../legacy/zigbee-mesh-map-3.0.0.js';
import { normaliseZha, zigbeeKind } from '../../src/adapters/zha';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import { cfg, reg, zhaDevices } from '../helpers';

const id = (ieee: string) => `zigbee:${ieee}`;

describe('ZHA adapter on the house-a fixture', () => {
  const graph = normaliseZha(zhaDevices, buildRegistries(reg.areas, reg.floors), cfg);
  const topo = computeTopology(graph, cfg);
  const old = legacy(zhaDevices, reg.areas, reg.floors);

  it('normalises every device and counts unknown neighbours', () => {
    expect(graph.nodes.size).toBe(66);
    expect(graph.rootIds).toHaveLength(1);
    expect(graph.unknownNeighbours).toBe(old.unknown);
  });

  it('parity with zigbee-mesh-map-card 3.0.0: same parents, hops and inferred uplinks', () => {
    for (const n of Object.values<any>(old.N)) {
      expect(topo.parent.get(id(n.ieee)) ?? null, n.name).toBe(n.parent ? id(n.parent) : null);
      expect(topo.hops.get(id(n.ieee)) ?? null, n.name).toBe(n.hops);
      expect(topo.inferred.has(id(n.ieee)), n.name).toBe(n.inferred);
      expect(topo.plqi.get(id(n.ieee)) ?? -1, n.name).toBe(n.plqi);
    }
  });

  it('parity: same child order, end devices, orphans and backups', () => {
    for (const [k, list] of Object.entries<string[]>(old.kids)) expect(topo.kids.get(id(k)), k).toEqual(list.map(id));
    for (const [k, list] of Object.entries<any[]>(old.sens)) expect(topo.ends.get(id(k)), k).toEqual(list.map((n) => id(n.ieee)));
    expect([...topo.orphans].sort()).toEqual(old.orphans.map((n: any) => id(n.ieee)).sort());
    for (const [k, list] of Object.entries<any[]>(old.bk)) expect(topo.backups.get(id(k)), k).toEqual(list.map((b) => ({ id: id(b.o), raw: b.q })));
  });

  it('marks route sources and keeps device-level radio values', () => {
    expect(graph.routes.filter((r) => r.source === 'inferred')).toHaveLength(3);
    const any = [...graph.nodes.values()].find((n) => n.role === 'router')!;
    expect(any.hw?.lqi).toBeTypeOf('number');
    expect(any.label).toMatch(/^(Router|Sensor) \d+$/);
    expect(any.prefix).toMatch(/^Group \d+$/);
  });
});

describe('zigbeeKind', () => {
  const st = (dc: string) => ({ attributes: { device_class: dc } });
  it('tells device kinds apart from entities and names', () => {
    expect(zigbeeKind({ device_type: 'Router', user_given_name: 'Hall - Repeater', entities: [] }, {})).toBe('repeater');
    expect(zigbeeKind({ device_type: 'Router', entities: [{ entity_id: 'light.x' }] }, {})).toBe('bulb');
    expect(zigbeeKind({ device_type: 'Router', entities: [{ entity_id: 'switch.x' }] }, {})).toBe('plug');
    expect(zigbeeKind({ device_type: 'EndDevice', entities: [{ entity_id: 'binary_sensor.x' }] }, { 'binary_sensor.x': st('moisture') })).toBe('leak');
    expect(zigbeeKind({ device_type: 'EndDevice', entities: [{ entity_id: 'binary_sensor.x' }] }, { 'binary_sensor.x': st('occupancy') })).toBe('motion');
    expect(zigbeeKind({ device_type: 'EndDevice', name: 'Remote', entities: [] }, {})).toBe('button');
    expect(zigbeeKind({ device_type: 'Coordinator', entities: [] }, {})).toBe('coord');
  });
});
