import { describe, expect, it, vi } from 'vitest';
import { actionsFor, identifyEntity, runAction, updateEntity } from '../../src/actions';
import { adviseRouters, atRisk, impact, singlePoints, weakReasons } from '../../src/analysis';
import { normaliseConfig } from '../../src/config';
import type { MeshGraph, MeshNode } from '../../src/model';
import { computeTopology } from '../../src/topology';
import type { HomeAssistant } from '../../src/types';
import type { NetView } from '../../src/views/common';
import { areaTiles } from '../../src/views/map';
import { cfg } from '../helpers';

const F1 = { id: 'f1', name: 'Upstairs', level: 1, colorIndex: 0 };
const F0 = { id: 'f0', name: 'Ground', level: 0, colorIndex: 1 };
const node = (id: string, role: MeshNode['role'], extra: Partial<MeshNode> = {}): MeshNode => ({
  id, protocol: 'zigbee', role, name: id, label: id, available: true, kind: role === 'root' ? 'coord' : role === 'end' ? 'end' : 'router', hasNeighbourTable: true,
  deviceId: `dev_${id}`, floor: F0, area: { id: 'hall', name: 'Hall' }, ...extra,
});

/** C ─ A ─ B ─ D, C ─ X, A ─ X and B ─ X (B has a second path through X); E1 under B, E2 under D. */
function net(): NetView {
  const nodes = [
    node('C', 'root'), node('A', 'router'), node('X', 'router'),
    node('B', 'router', { floor: F1, area: { id: 'bed', name: 'Bedroom' } }),
    node('D', 'router', { floor: F1, area: { id: 'bed', name: 'Bedroom' } }),
    node('E1', 'end', { floor: F1, area: { id: 'bed', name: 'Bedroom' } }),
    node('E2', 'end', { floor: F1, area: { id: 'bed', name: 'Bedroom' } }),
  ];
  const L: [string, string, number, number?][] = [['C', 'A', 200], ['A', 'B', 60, -50], ['B', 'D', 50], ['A', 'X', 150], ['X', 'C', 160], ['B', 'X', 120]];
  const g: MeshGraph = {
    protocol: 'zigbee', rootIds: ['C'], nodes: new Map(nodes.map((n) => [n.id, n])),
    links: L.map(([a, b, raw, rssi]) => ({ a, b, raw, quality: 'good', views: [{ from: a, to: b, lqi: raw, rssi }, { from: b, to: a, lqi: raw }] })),
    routes: [{ from: 'A', nextHop: 'C', source: 'route-table' }, { from: 'B', nextHop: 'A', source: 'route-table' }, { from: 'D', nextHop: 'B', source: 'route-table' }, { from: 'X', nextHop: 'C', source: 'route-table' }],
    childOf: new Map([['E1', [{ parent: 'B', raw: 90 }]], ['E2', [{ parent: 'D', raw: 70 }]]]),
    unknownNeighbours: 0, fetchedAt: new Date(0), warnings: [],
  };
  return { net: 'zigbee', g, topo: computeTopology(g, cfg) };
}

describe('why a link is weak', () => {
  it('names the likely causes of a poor uplink', () => {
    const v = net();
    const keys = weakReasons(v, 'B', cfg).map((r) => r.key);
    expect(keys).toContain('r_noise'); // RSSI -50 with LQI 60
    expect(keys).toContain('r_floors'); // Ground → Upstairs
    expect(weakReasons(v, 'B', cfg).find((x) => x.key === 'r_better')?.params).toEqual({ name: 'X', raw: 120 });
    expect(weakReasons(v, 'A', cfg)).toEqual([]); // good link
    expect(weakReasons(v, 'C', cfg)).toEqual([]); // root
  });

  it('never proposes a descendant as a better parent', () => {
    const v = net();
    expect(weakReasons(v, 'D', cfg).find((x) => x.key === 'r_better')).toBeUndefined();
  });
});

describe('what if a router fails', () => {
  it('B is a single point of failure for D and the end devices behind it', () => {
    const v = net();
    const imp = impact(v, 'B', cfg);
    expect(imp.cut).toEqual(['D', 'E2']);
    expect(imp.rejoin).toEqual(['E1']);
    expect(imp.moves).toEqual([]);
    expect([...singlePoints(v, cfg).keys()]).toEqual(['B']);
    expect([...atRisk(v, cfg)]).toEqual(['D', 'E2']);
  });

  it('A is not one: B reaches the root through X, and D through B', () => {
    const imp = impact(net(), 'A', cfg);
    expect(imp.cut).toEqual([]);
    expect(imp.moves).toEqual(['B', 'D']);
  });

  it('a link below min_lqi does not count as a backup path', () => {
    const imp = impact(net(), 'A', { ...cfg, zigbee: { ...cfg.zigbee, min_lqi: 130 } });
    expect(imp.cut).toEqual(['B', 'E1', 'D', 'E2']);
  });

  it('memoises per load', () => {
    const v = net();
    expect(singlePoints(v, cfg)).toBe(singlePoints(v, cfg));
  });
});

describe('where to add a router', () => {
  it('ranks the area with weak links and a single point of failure first', () => {
    const adv = adviseRouters(net(), cfg);
    expect(adv[0].area.name).toBe('Bedroom');
    expect(adv[0]).toMatchObject({ weak: 2, dep: 2 }); // B and D poor; the end devices have no link reading here
    expect(adv[0].via).toBe('B');
  });
});

describe('area heat map', () => {
  it('groups areas by floor, top first, with the best uplink', () => {
    const t = (k: string) => k;
    const fl = areaTiles(net(), { cfg, t: t as never });
    expect(fl.map((f) => f.floorName)).toEqual(['Upstairs', 'Ground']);
    const bed = fl[0].tiles[0];
    expect(bed).toMatchObject({ name: 'Bedroom', devices: 4, routers: 2, best: 60 }); // end devices without link readings do not count
    expect(fl[1].tiles[0].q).toBe('good'); // the coordinator's area
  });
});

describe('device actions', () => {
  const zn = node('zigbee:aa:bb', 'router');
  it('offers what the device supports', () => {
    expect(actionsFor(zn, ['light.x', 'button.x_identify'])).toEqual(['identify', 'reconfigure']);
    expect(actionsFor(zn, ['light.x'])).toEqual(['reconfigure']);
    expect(actionsFor({ ...zn, protocol: 'thread' }, [])).toEqual(['ping', 'interview']);
    expect(actionsFor(node('C', 'root'), [])).toEqual([]);
    expect(identifyEntity(['button.a', 'button.a_identify'])).toBe('button.a_identify');
    expect(updateEntity(['update.a', 'update.b'], { 'update.a': { entity_id: '', state: 'off', attributes: {} }, 'update.b': { entity_id: '', state: 'on', attributes: {} } })).toBe('update.b');
  });

  it('calls Home Assistant as expected', async () => {
    const callWS = vi.fn(async (m: Record<string, unknown>) => (m.type === 'matter/ping_node' ? { a: true, b: false } : null));
    const subscribeMessage = vi.fn(async () => () => undefined);
    const hass = { states: {}, callWS, connection: { subscribeMessage } } as unknown as HomeAssistant;
    expect(await runAction(hass, 'identify', zn, ['button.x_identify'])).toEqual({ key: 'act_ok_identify' });
    expect(callWS).toHaveBeenLastCalledWith({ type: 'call_service', domain: 'button', service: 'press', target: { entity_id: 'button.x_identify' } });
    await runAction(hass, 'reconfigure', zn, []);
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), { type: 'zha/devices/reconfigure', ieee: 'aa:bb' });
    expect(await runAction(hass, 'ping', { ...zn, protocol: 'thread' }, [])).toEqual({ key: 'act_ok_ping', params: { ok: 1, n: 2 } });
  });
});

describe('layout options', () => {
  it('accepts compact with a dashboard path and rejects bad values', () => {
    expect(normaliseConfig({ layout: 'compact', tap_path: '/lovelace/mesh' }).config).toMatchObject({ layout: 'compact', tap_path: '/lovelace/mesh' });
    expect(() => normaliseConfig({ layout: 'tiny' })).toThrow();
    expect(() => normaliseConfig({ tap_path: 'http://x' })).toThrow();
    expect(normaliseConfig({ default_view: 'map' }).config.default_view).toBe('map');
  });
});
