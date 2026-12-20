import { beforeEach, describe, expect, it } from 'vitest';
import { dayOf } from '../../src/history';
import { changesIn7d, countedParent, parentOn, parentTimeline, recordParents, resetParentsCache } from '../../src/parents';
import { memStorage, mini } from './mini';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 20, 10, 0);
const s = memStorage();
beforeEach(() => { s.clear(); resetParentsCache(); });

const zig = (endParent: string) => mini('zigbee', [
  { id: 'C', role: 'root' }, { id: 'R1', role: 'router', parent: 'C' }, { id: 'R2', role: 'router', parent: 'R1' },
  { id: 'E', role: 'end', parent: endParent }, { id: 'EI', role: 'end', parent: 'R1', inferred: true },
]);

describe('which parents count', () => {
  it('counts end devices and Z-Wave nodes, never Zigbee or Thread routers, roots or inferred parents', () => {
    const v = zig('R2');
    expect(countedParent(v, 'E')).toBe('R2');
    expect(countedParent(v, 'R2')).toBeUndefined();
    expect(countedParent(v, 'C')).toBeUndefined();
    expect(countedParent(v, 'EI')).toBeUndefined();
    const t = mini('thread', [{ id: 'B', role: 'root' }, { id: 'TR', role: 'router', parent: 'B' }]);
    expect(countedParent(t, 'TR')).toBeUndefined();
    const z = mini('zwave', [{ id: 'K', role: 'root' }, { id: 'N2', role: 'router', parent: 'K' }, { id: 'N3', role: 'router', parent: 'N2' }]);
    expect(countedParent(z, 'N3')).toBe('N2');
    expect(countedParent(z, 'N2')).toBe('K');
  });
});

describe('parent store', () => {
  it('records a parent only when it changes', () => {
    recordParents(zig('R1'), T0, s);
    recordParents(zig('R1'), T0 + 60_000, s);
    expect(parentTimeline('zigbee', 'E', T0, s)).toEqual([{ day: dayOf(T0), parent: 'R1' }]);
    expect(changesIn7d('zigbee', 'E', T0, s)).toBe(0);
  });

  it('counts A→B→A in one day as two changes', () => {
    recordParents(zig('R1'), T0, s);
    recordParents(zig('R2'), T0 + 1000, s);
    recordParents(zig('R1'), T0 + 2000, s);
    expect(changesIn7d('zigbee', 'E', T0 + 3000, s)).toBe(2);
  });

  it('gives the last parent on or before a day', () => {
    recordParents(zig('R1'), T0 - DAY, s);
    recordParents(zig('R2'), T0, s);
    expect(parentOn('zigbee', 'E', dayOf(T0 - DAY), T0, s)).toBe('R1');
    expect(parentOn('zigbee', 'E', dayOf(T0), T0, s)).toBe('R2');
    expect(parentOn('zigbee', 'E', dayOf(T0 - 2 * DAY), T0, s)).toBeUndefined();
  });

  it('drops entries older than 7 days', () => {
    recordParents(zig('R1'), T0 - 8 * DAY, s);
    recordParents(zig('R2'), T0, s);
    expect(parentTimeline('zigbee', 'E', T0, s).map((p) => p.parent)).toEqual(['R2']);
    expect(changesIn7d('zigbee', 'E', T0, s)).toBe(0);
  });

  it('survives storage that is full', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(() => recordParents(zig('R1'), T0, full)).not.toThrow();
  });
});

describe('local days', () => {
  it('splits days at local midnight, not UTC (Athens, UTC+2)', () => {
    expect(dayOf(Date.UTC(2026, 11, 20, 21, 59), -120)).not.toBe(dayOf(Date.UTC(2026, 11, 20, 22, 1), -120));
    expect(dayOf(Date.UTC(2026, 11, 20, 1, 0), -120)).toBe(dayOf(Date.UTC(2026, 11, 20, 21, 0), -120));
  });
});

describe('a missing parent is not a change (review)', () => {
  it('an end device seen with no parent keeps its last parent and counts no change', () => {
    recordParents(zig('R2'), T0, s);
    const orphan = mini('zigbee', [{ id: 'C', role: 'root' }, { id: 'R1', role: 'router', parent: 'C' }, { id: 'E', role: 'end', parent: null }]);
    recordParents(orphan, T0 + DAY, s);
    recordParents(zig('R2'), T0 + 2 * DAY, s);
    recordParents(orphan, T0 + 3 * DAY, s);
    expect(countedParent(orphan, 'E')).toBeUndefined();
    expect(parentTimeline('zigbee', 'E', T0 + 3 * DAY, s).map((x) => x.parent)).toEqual(['R2']);
    expect(changesIn7d('zigbee', 'E', T0 + 3 * DAY, s)).toBe(0);
  });
});
