import { describe, expect, it } from 'vitest';
import zw from '../fixtures/zwave-synthetic.json';
import { normaliseZwave, type ZwaveRaw } from '../../src/adapters/zwave';
import { quality, scaleOf, zwRaw } from '../../src/quality';
import { buildRegistries } from '../../src/registries';
import { computeTopology } from '../../src/topology';
import { cfg, reg } from '../helpers';

const raw = (): ZwaveRaw => ({
  entryId: zw.entry_id,
  ownNodeId: zw.status.controller.own_node_id,
  nodes: zw.status.controller.nodes,
  devices: zw.devices as ZwaveRaw['devices'],
  stats: Object.fromEntries(Object.entries(zw.stats).map(([d, s]) => [Number(d.split('-').pop()), s])) as ZwaveRaw['stats'],
});
const id = (n: number) => `zwave:${n}`;

describe('Z-Wave adapter on a synthetic network', () => {
  const g = normaliseZwave(raw(), buildRegistries(reg.areas, reg.floors), cfg);
  const t = computeTopology(g, cfg);

  it('has the controller as root; routing nodes are routers, battery and Long Range nodes end devices', () => {
    expect(g.rootIds).toEqual([id(1)]);
    expect(g.nodes.get(id(1))!.label).toBe('Controller');
    expect(g.nodes.get(id(2))!.role).toBe('router');
    expect(g.nodes.get(id(5))!.role).toBe('end');
    expect(g.nodes.get(id(300))!.role).toBe('end');
    expect(g.nodes.get(id(300))!.zwave).toMatchObject({ longRange: true, dataRate: 100 });
    expect(g.nodes.get(id(300))!.roleDetail).toContain('long range');
    expect(g.nodes.get(id(2))!.label).toBe('Plug 02');
    expect(g.nodes.get(id(2))!.area?.id).toBe('room_02');
  });

  it('takes uplinks from the last working route: repeaters from the controller outwards', () => {
    expect(t.parent.get(id(2))).toBe(id(1));
    expect(t.parent.get(id(4))).toBe(id(2));
    expect(t.parent.get(id(5))).toBe(id(4));
    expect(t.hops.get(id(5))).toBe(3);
    expect(t.parent.get(id(7))).toBe(id(3));
    expect(g.routes.every((r) => r.source === 'route-table')).toBe(true);
  });

  it('puts each hop\'s acknowledgement RSSI on its link (raw = dBm + 110)', () => {
    expect(t.plqi.get(id(2))).toBe(-58 + 110);
    // 2–4 is reported by 4's own route (-79) and by 5's route through it (-70): the better report wins, as for Zigbee.
    expect(t.plqi.get(id(4))).toBe(-70 + 110);
    expect(g.links.find((l) => l.a === id(2) && l.b === id(4))!.views.map((v) => v.rssi)).toEqual([-79, -70]);
    expect(t.plqi.get(id(5))).toBe(-91 + 110);
    expect(quality('zwave', t.plqi.get(id(5)), cfg)).toBe('poor');
    expect(quality('zwave', t.plqi.get(id(2)), cfg)).toBe('good');
    expect(quality('zwave', t.plqi.get(id(7)), cfg)).toBe('poor');
    expect(quality('zwave', -82 + 110, cfg)).toBe('fair');
  });

  it('keeps the route before the last one as a backup link, and where a route failed', () => {
    expect(g.nodes.get(id(3))!.zwave!.nlwr).toEqual([id(2)]);
    expect(t.backups.get(id(3))?.map((b) => b.id)).toContain(id(2));
    expect(g.nodes.get(id(7))!.zwave!.failedBetween).toEqual([id(3), id(7)]);
  });

  it('marks dead nodes offline and says which nodes have no statistics', () => {
    expect(g.nodes.get(id(6))!.available).toBe(false);
    expect(t.hidden).toContain(id(6));
    expect(g.warnings.join()).toMatch(/1 Z-Wave node has no route statistics/);
  });

  it('ignores RSSI "not available" codes', () => {
    expect(zwRaw(127)).toBeNull();
    expect(zwRaw(-60)).toBe(50);
    expect(g.nodes.get(id(5))!.hw?.rssi).toBeUndefined();
    expect(scaleOf('zwave', cfg).text(50)).toBe('-60');
  });
});
