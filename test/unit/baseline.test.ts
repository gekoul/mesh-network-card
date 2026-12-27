import { describe, expect, it } from 'vitest';
import { BASELINE_KEY, clearBaseline, compareBaseline, readBaseline, saveBaseline, snapshot } from '../../src/baseline';
import { cfg } from '../helpers';
import { mini } from './mini';

const net = (r1 = 200, eParent = 'R1', extra = true) => mini('zigbee', [
  { id: 'C', role: 'root' }, { id: 'R1', role: 'router', parent: 'C', raw: r1 }, { id: 'R2', role: 'router', parent: 'C', raw: 200 },
  { id: 'E', role: 'end', parent: eParent, raw: 120 }, ...(extra ? [{ id: 'G', role: 'end' as const, parent: 'R2', raw: 120 }] : []),
]);

/** A hass whose system store is a plain object; fail makes every call reject. */
function hass(store: Record<string, unknown> = {}, fail = false) {
  return { store, callWS: async (m: any) => {
    if (fail) throw { code: 'unknown_command', message: 'Unknown command.' };
    if (m.type === 'frontend/get_system_data') return { value: store[m.key] ?? null };
    if (m.type === 'frontend/set_system_data') { store[m.key] = m.value; return null; }
    throw new Error(m.type);
  } } as any;
}

describe('baseline', () => {
  it('snapshots every non-root node with its parent and raw value', () => {
    const s = snapshot(net(), cfg, new Date('2026-12-14T10:00:00Z'));
    expect(Object.keys(s.links).sort()).toEqual(['E', 'G', 'R1', 'R2']);
    expect(s.links.R1).toEqual(['C', 200]);
    expect(s.savedAt).toBe('2026-12-14T10:00:00.000Z');
  });

  it('marks a link that dropped a band as worse and a new parent as moved', () => {
    const d = compareBaseline(net(60, 'R2'), snapshot(net(), cfg), cfg);
    expect(d.worse).toEqual(['R1']);
    expect(d.better).toEqual([]);
    expect(d.moved).toEqual(['E']);
  });

  it('counts devices gone or added since, without marking them', () => {
    const d = compareBaseline(net(200, 'R1', false), snapshot(net(), cfg), cfg);
    expect(d.gone).toBe(1);
    expect(d.added).toBe(0);
    expect([...d.better, ...d.worse, ...d.moved]).not.toContain('G');
    expect(compareBaseline(net(), snapshot(net(200, 'R1', false), cfg), cfg).added).toBe(1);
  });

  it('reads null when Home Assistant has no system store', async () => {
    expect(await readBaseline(hass({}, true))).toBeNull();
    expect(await readBaseline(hass())).toEqual({});
  });

  it('saves one network without touching the other, and clears it', async () => {
    const h = hass({ [BASELINE_KEY]: { thread: { savedAt: 'x', links: {}, weak: 0, offline: 0 } } });
    const base = (await readBaseline(h))!;
    const after = await saveBaseline(h, base, 'zigbee', snapshot(net(), cfg));
    expect(Object.keys(h.store[BASELINE_KEY]).sort()).toEqual(['thread', 'zigbee']);
    expect(after.zigbee?.links.R1).toEqual(['C', 200]);
    const cleared = await clearBaseline(h, after, 'zigbee');
    expect(Object.keys(h.store[BASELINE_KEY])).toEqual(['thread']);
    expect(cleared.zigbee).toBeUndefined();
  });
});

describe('compare counts only real parent changes (review)', () => {
  it('a Zigbee router whose next hop changed is not marked as moved; an end device is', () => {
    const before = snapshot(net(), cfg);
    const after = mini('zigbee', [
      { id: 'C', role: 'root' }, { id: 'R1', role: 'router', parent: 'R2', raw: 200 }, { id: 'R2', role: 'router', parent: 'C', raw: 200 },
      { id: 'E', role: 'end', parent: 'R2', raw: 120 }, { id: 'G', role: 'end', parent: 'R2', raw: 120 },
    ]);
    expect(compareBaseline(after, before, cfg).moved).toEqual(['E']);
  });

  it('an end device seen without a parent now is not marked as moved', () => {
    const after = mini('zigbee', [
      { id: 'C', role: 'root' }, { id: 'R1', role: 'router', parent: 'C', raw: 200 }, { id: 'R2', role: 'router', parent: 'C', raw: 200 },
      { id: 'E', role: 'end', parent: null }, { id: 'G', role: 'end', parent: 'R2', raw: 120 },
    ]);
    expect(compareBaseline(after, snapshot(net(), cfg), cfg).moved).toEqual([]);
  });
});
