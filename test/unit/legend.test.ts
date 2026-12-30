import { describe, expect, it } from 'vitest';
import { curveMid } from '../../src/views/circle-layout';
import { legendSections } from '../../src/views/legend';
import type { NetView, ViewCtx } from '../../src/views/common';
import type { ViewMode } from '../../src/types';
import { localizer } from '../../src/localize';
import { cfg } from '../helpers';
import { mini } from './mini';

const ctx = (o: Partial<ViewCtx> = {}) => ({
  t: localizer({ language: 'en' } as never), cfg, phone: false, trend: {}, bat: () => undefined, base: { compare: false, diff: {} }, floorColor: () => '#123456', ...o,
}) as unknown as ViewCtx;
const ids = (v: NetView[], view: ViewMode, o: Partial<ViewCtx> = {}) => legendSections(v, ctx(o), view).flatMap((s) => s.items.map((i) => i.id));
const healthy = () => mini('zigbee', [{ id: 'c', role: 'root' }, { id: 'r1', role: 'router', parent: 'c', raw: 200 }, { id: 'e1', role: 'end', parent: 'r1', raw: 180 }]);

describe('legend (1.7): only what the current view shows', () => {
  it('a healthy network: no estimated line, no offline, no marks', () => {
    expect(ids([healthy()], 'tree')).toEqual(['good', 'fair', 'poor', 'root', 'router_zigbee', 'end', 'num_zigbee', 'hops']);
  });

  it('dashed is explained when an uplink is inferred or a router is offline', () => {
    const inferred = mini('zigbee', [{ id: 'c', role: 'root' }, { id: 'r1', role: 'router', parent: 'c', raw: 200, inferred: true }]);
    expect(ids([inferred], 'circle')).toContain('est');
    const off = mini('zigbee', [{ id: 'c', role: 'root' }, { id: 'r1', role: 'router', parent: 'c', raw: 200, available: false }]);
    expect(ids([off], 'circle')).toEqual(expect.arrayContaining(['est', 'off']));
    // An offline end device has no line of its own.
    const offEnd = mini('zigbee', [{ id: 'c', role: 'root' }, { id: 'e1', role: 'end', parent: 'c', raw: 200, available: false }]);
    expect(ids([offEnd], 'circle')).not.toContain('est');
    expect(ids([offEnd], 'circle')).toContain('off');
  });

  it('dotted backup links only when there are some to draw', () => {
    const v = healthy();
    v.topo.backups.set('r1', [{ id: 'c', raw: 10 } as never]);
    expect(ids([v], 'circle')).not.toContain('backup'); // below min_lqi: never drawn
    v.topo.backups.set('r1', [{ id: 'c', raw: 90 } as never]);
    expect(ids([v], 'circle')).toContain('backup');
    expect(ids([v], 'tree', { phone: true })).not.toContain('backup'); // the phone tree draws no arcs
  });

  it('one router shape per network, and each network\'s own thresholds', () => {
    const th = mini('thread', [{ id: 'b', role: 'root' }, { id: 't1', role: 'router', parent: 'b', raw: 3 }]);
    const s = legendSections([healthy(), th], ctx(), 'circle').flatMap((x) => x.items);
    expect(s.filter((i) => i.id.startsWith('router_')).map((i) => i.name)).toEqual(['Router (Zigbee)', 'Router (Thread)']);
    expect(s.find((i) => i.id === 'good')!.sub).toBe('Zigbee 150+ · Thread 3');
    expect(s.find((i) => i.id === 'poor')!.sub).toBe('Zigbee < 80 · Thread 0–1');
    const zw = mini('zwave', [{ id: 'z', role: 'root' }, { id: 'z1', role: 'router', parent: 'z', raw: 40 }]);
    expect(legendSections([zw], ctx(), 'tree')[0].items[0].sub).toBe('≥ -75 dBm');
  });

  it('thresholds follow the configuration', () => {
    const c2 = { ...cfg, zigbee: { ...cfg.zigbee, good_lqi: 170, weak_lqi: 60 } };
    expect(legendSections([healthy()], ctx({ cfg: c2 }), 'tree')[0].items.map((i) => i.sub)).toEqual(['170+', '60 … 169', '< 60']);
  });

  it('marks in use are listed; small dots in the circle are ringed instead', () => {
    const bat = (d?: string) => (d === 'dev_e1' ? { low: true, pct: 9 } : undefined) as never;
    expect(ids([healthy()], 'tree', { bat })).toContain('mk-bat');
    expect(ids([healthy()], 'circle', { bat })).toContain('ring');
    expect(ids([healthy()], 'circle', { bat })).not.toContain('mk-bat');
  });

  it('rooms view: lines, shapes and numbers; the floor marker only when a device uses it', () => {
    const s = legendSections([healthy()], ctx(), 'map');
    expect(s.map((x) => x.id)).toEqual(['lines', 'shapes', 'numbers']);
    expect(ids([healthy()], 'map')).not.toContain('away');
    const v = healthy();
    v.g.nodes.get([...v.topo.parent.keys()].find((k) => v.topo.parent.get(k))!)!.floor = { id: 'up', name: 'Up', level: 1, colorIndex: 0 };
    expect(ids([v], 'map')).toContain('away');
  });
});

it('curveMid is the middle of the curve drawn between two nodes', () => {
  const L = { cx: 0, cy: 0 } as never;
  expect(curveMid(L, { x: 100, y: 0 }, { x: 0, y: 100 }, 1)).toEqual({ x: 50, y: 50 });
  const m = curveMid(L, { x: 100, y: 0 }, { x: 0, y: 100 }, 0);
  expect(m).toEqual({ x: 25, y: 25 });
});
