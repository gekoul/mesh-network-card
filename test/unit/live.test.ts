import { describe, expect, it } from 'vitest';
import { allUnavailable, duration, effective, entitiesByDevice, lastChanged, LiveAvailability, since } from '../../src/live';
import type { MeshGraph, MeshNode } from '../../src/model';
import type { HomeAssistant } from '../../src/types';
import { busyCount, fold, found, isBusy, type NetView } from '../../src/views/common';
import { computeTopology } from '../../src/topology';
import { cfg } from '../helpers';

const st = (state: string, last_changed?: string) => ({ entity_id: '', state, attributes: {}, last_changed });
const node = (id: string, role: MeshNode['role'], extra: Partial<MeshNode> = {}): MeshNode => ({
  id, protocol: 'zigbee', role, name: id, label: id, available: true, kind: 'router', hasNeighbourTable: true, ...extra,
});
const graph = (nodes: MeshNode[]): MeshGraph => ({
  protocol: 'zigbee', rootIds: nodes.filter((n) => n.role === 'root').map((n) => n.id), nodes: new Map(nodes.map((n) => [n.id, n])),
  links: [], routes: [], childOf: new Map(), unknownNeighbours: 0, fetchedAt: new Date(0), warnings: [],
});

describe('live availability', () => {
  it('maps entities to devices and reads their states', () => {
    const m = entitiesByDevice({ a: { entity_id: 'a', device_id: 'd1' }, b: { entity_id: 'b', device_id: 'd1' }, c: { entity_id: 'c', device_id: null } });
    expect(m.get('d1')).toEqual(['a', 'b']);
    expect(allUnavailable(['a', 'b'], { a: st('unavailable'), b: st('unavailable') })).toBe(true);
    expect(allUnavailable(['a', 'b'], { a: st('unavailable'), b: st('unknown') })).toBe(false);
    expect(allUnavailable(['a', 'b'], {})).toBeNull();
    expect(lastChanged(['a', 'b'], { a: st('x', '2026-12-10T10:00:00Z'), b: st('x', '2026-12-12T10:00:00Z') })).toBe('2026-12-12T10:00:00Z');
  });

  it('trusts the integration at load and flips only on a change since', () => {
    expect(effective(true, false, true)).toBe(false);
    expect(effective(false, true, false)).toBe(true);
    expect(effective(false, false, false)).toBe(false); // disagreed at load: keep the integration's answer
    expect(effective(true, null, true)).toBe(true);
  });

  it('greys a node out when its entities go unavailable, and back', () => {
    const r = node('R', 'router', { deviceId: 'd1' });
    const g = graph([node('C', 'root'), r]);
    const hass = { states: { 'light.r': st('on') }, entities: { 'light.r': { entity_id: 'light.r', device_id: 'd1' } } } as unknown as HomeAssistant;
    const live = new LiveAvailability();
    expect(live.reset([g], hass)).toBe(false);
    expect(live.key).toBe('');
    const off = { 'light.r': st('unavailable', '2026-12-14T06:00:00Z') };
    expect(live.keyFor(off)).toBe('R,');
    expect(live.apply(off)).toBe(true);
    expect(r.available).toBe(false);
    expect(r.offlineSince).toBe('2026-12-14T06:00:00Z');
    expect(live.apply({ 'light.r': st('on') })).toBe(true);
    expect(r.available).toBe(true);
    expect(r.offlineSince).toBeUndefined();
  });

  it('formats how long ago', () => {
    expect(since('2026-12-14T10:00:00Z', Date.parse('2026-12-14T13:00:00Z'))).toBe(3 * 3600e3);
    expect(since(undefined)).toBeNull();
    expect(duration(5 * 60e3, 'en')).toBe('5 minutes');
    expect(duration(3 * 3600e3, 'en')).toBe('3 hours');
    expect(duration(3 * 86400e3, 'en')).toBe('3 days');
  });
});

describe('search and router load', () => {
  it('finds by name, area and model, ignoring case and accents', () => {
    const n = node('x', 'router', { label: 'Φωτιστικό', model: 'TRADFRI bulb', area: { id: 'a', name: 'Σαλόνι' } });
    expect(found(n, fold('σαλονι'))).toBe(true);
    expect(found(n, fold('TRADFRI  bulb'))).toBe(true);
    expect(found(n, fold('bulb tradfri'))).toBe(false);
    expect(found(n, fold('kitchen'))).toBe(false);
  });

  it('marks a router busy at its end-device limit, never the root', () => {
    const ends = ['E1', 'E2', 'E3'].map((id) => node(id, 'end'));
    const g = graph([node('C', 'root'), node('R', 'router'), ...ends]);
    g.routes = [{ from: 'R', nextHop: 'C', source: 'route-table' }];
    g.links = [{ a: 'C', b: 'R', raw: 200, quality: 'good', views: [] }];
    for (const e of ends) g.childOf.set(e.id, [{ parent: 'R', raw: 150 }]);
    const v: NetView = { net: 'zigbee', g, topo: computeTopology(g, cfg) };
    const c3 = { ...cfg, zigbee: { ...cfg.zigbee, max_children: 3 } };
    expect(isBusy(v, 'R', c3)).toBe(true);
    expect(isBusy(v, 'R', { ...cfg, zigbee: { ...cfg.zigbee, max_children: 4 } })).toBe(false);
    expect(isBusy(v, 'C', { ...cfg, zigbee: { ...cfg.zigbee, max_children: 0 } })).toBe(false);
    expect(busyCount(v, c3)).toBe(1);
  });
});
