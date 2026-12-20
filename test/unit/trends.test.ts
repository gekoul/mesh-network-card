import { beforeEach, describe, expect, it } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { HISTORY_KEY, dayOf, resetHistoryCache } from '../../src/history';
import { linkKey } from '../../src/model';
import { PARENTS_KEY, resetParentsCache } from '../../src/parents';
import { changesSince, unstableDevices } from '../../src/trends';
import { cfg } from '../helpers';
import { memStorage, mini } from './mini';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 20, 10, 0);
const today = dayOf(T0), yday = today - 1;
const s = memStorage();
beforeEach(() => { s.clear(); resetHistoryCache(); resetParentsCache(); });

/** Seeds yesterday's link averages and parent entries. */
function seed(links: Record<string, number>, parents: Record<string, [number, string | null][]> = {}) {
  const h: Record<string, [number, number, number][]> = {};
  for (const [k, raw] of Object.entries(links)) { const [a, b] = k.split('-'); h[linkKey(a, b)] = [[yday, raw, 1]]; }
  s.setItem(HISTORY_KEY, JSON.stringify({ zigbee: h }));
  s.setItem(PARENTS_KEY, JSON.stringify({ zigbee: parents }));
}

const net = (o: { r1?: number; e?: number; eParent?: string } = {}) => mini('zigbee', [
  { id: 'C', role: 'root' },
  { id: 'R1', role: 'router', parent: 'C', raw: o.r1 ?? 200 },
  { id: 'R2', role: 'router', parent: 'C', raw: 200 },
  { id: 'E', role: 'end', parent: o.eParent ?? 'R1', raw: o.e ?? 200 },
]);

describe('changed since yesterday', () => {
  it('has nothing on the first day', () => {
    expect(changesSince(net(), cfg, T0, s)).toEqual({ day: null, items: [] });
  });

  it('lists an uplink that dropped a band, not one that improved', () => {
    seed({ 'R1-C': 200, 'E-R1': 100 });
    const r = changesSince(net({ r1: 60, e: 200 }), cfg, T0, s);
    expect(r.day).toBe(yday);
    expect(r.items).toEqual([{ id: 'R1', band: { from: 'good', to: 'poor' } }]);
  });

  it('lists an end device whose parent changed', () => {
    seed({}, { E: [[yday, 'R1']] });
    expect(changesSince(net({ eParent: 'R2' }), cfg, T0, s).items).toEqual([{ id: 'E', parent: { from: 'R1', to: 'R2' } }]);
  });

  it('does not list a router whose parent changed', () => {
    seed({ 'R1-C': 200 }, { R1: [[yday, 'R2']] });
    expect(changesSince(net(), cfg, T0, s).items).toEqual([]);
  });

  it('puts drops to poor before other changes', () => {
    seed({ 'R1-C': 200, 'R2-C': 200 }, { E: [[yday, 'R2']] });
    const v = net({ r1: 100 });
    v.topo.plqi.set('R2', 50);
    expect(changesSince(v, cfg, T0, s).items.map((c) => c.id)).toEqual(['R2', 'R1', 'E']);
  });

  it('names the last earlier day when yesterday is missing', () => {
    s.setItem(HISTORY_KEY, JSON.stringify({ zigbee: { [linkKey('R1', 'C')]: [[today - 3, 200, 1]] } }));
    const r = changesSince(net({ r1: 60 }), cfg, T0, s);
    expect(r.day).toBe(today - 3);
    expect(r.items).toHaveLength(1);
  });
});

describe('unstable devices', () => {
  it('lists devices with at least min_changes parent changes in 7 days', () => {
    s.setItem(PARENTS_KEY, JSON.stringify({ zigbee: {
      E: [[today - 3, 'R1'], [today - 2, 'R2'], [today - 1, 'R1'], [today, 'R2']],
      F: [[today - 2, 'R1'], [today - 1, 'R2'], [today, 'R1']],
    } }));
    const v = mini('zigbee', [{ id: 'C', role: 'root' }, { id: 'R1', role: 'router', parent: 'C' }, { id: 'E', role: 'end', parent: 'R2' }, { id: 'F', role: 'end', parent: 'R1' }]);
    expect(unstableDevices(v, cfg, T0, s)).toEqual([{ id: 'E', n: 3 }]);
    const c2 = normaliseConfig({ type: 'x', stability: { min_changes: 2 } }).config;
    expect(unstableDevices(v, c2, T0, s)).toEqual([{ id: 'E', n: 3 }, { id: 'F', n: 2 }]);
  });
});
