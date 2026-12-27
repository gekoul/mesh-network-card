import { describe, expect, it } from 'vitest';
import { weakReasons } from '../../src/analysis';
import { batteryOf } from '../../src/battery';
import { cfg } from '../helpers';
import { mini } from './mini';

const hass = (ents: [string, string, string, string?][]) => ({
  entities: Object.fromEntries(ents.map(([id, dev]) => [id, { entity_id: id, device_id: dev }])),
  states: Object.fromEntries(ents.map(([id, , state, dc]) => [id, { entity_id: id, state, attributes: dc ? { device_class: dc } : {} }])),
});

describe('battery level', () => {
  it('reads a battery sensor and marks it low at or below battery_low', () => {
    expect(batteryOf(hass([['sensor.e_battery', 'd1', '12', 'battery']]), 'd1', 20)).toEqual({ pct: 12, low: true });
    expect(batteryOf(hass([['sensor.e_battery', 'd1', '45', 'battery']]), 'd1', 20)).toEqual({ pct: 45, low: false });
    expect(batteryOf(hass([['sensor.e_battery', 'd1', '20', 'battery']]), 'd1', 20)?.low).toBe(true);
  });

  it('ignores battery sensors that are not a number', () => {
    for (const st of ['unknown', 'unavailable', '']) expect(batteryOf(hass([['sensor.e_battery', 'd1', st, 'battery']]), 'd1', 20)).toBeNull();
  });

  it('falls back to a battery binary sensor (on = low)', () => {
    expect(batteryOf(hass([['binary_sensor.e_battery_low', 'd1', 'on', 'battery']]), 'd1', 20)).toEqual({ pct: null, low: true });
    expect(batteryOf(hass([['binary_sensor.e_battery_low', 'd1', 'off', 'battery']]), 'd1', 20)).toEqual({ pct: null, low: false });
  });

  it('is null for a device without a battery entity, or other device classes', () => {
    expect(batteryOf(hass([['sensor.e_temp', 'd1', '21', 'temperature']]), 'd1', 20)).toBeNull();
    expect(batteryOf(hass([['sensor.e_battery', 'd2', '5', 'battery']]), 'd1', 20)).toBeNull();
    expect(batteryOf(hass([]), undefined, 20)).toBeNull();
  });
});

describe('low battery as a reason for a weak link', () => {
  const v = mini('zigbee', [{ id: 'C', role: 'root' }, { id: 'R', role: 'router', parent: 'C', raw: 60 }, { id: 'E', role: 'end', parent: 'R', raw: 60 }]);
  const bat = () => ({ pct: 12, low: true });

  it('comes first for a weak end device with a low battery', () => {
    expect(weakReasons(v, 'E', cfg, bat)[0]).toEqual({ key: 'r_battery', params: { pct: 12 } });
  });

  it('is not given for routers', () => {
    expect(weakReasons(v, 'R', cfg, bat).map((r) => r.key)).not.toContain('r_battery');
  });
});

describe('battery fingerprint', () => {
  it('changes when a battery state changes, not when another entity does', async () => {
    const { batteryKey } = await import('../../src/battery');
    const h1 = hass([['sensor.e_battery', 'd1', '45', 'battery'], ['switch.x', 'd2', 'on']]);
    const k1 = batteryKey(h1);
    expect(batteryKey({ ...h1, states: { ...h1.states, 'switch.x': { entity_id: 'switch.x', state: 'off', attributes: {} } } })).toBe(k1);
    expect(batteryKey({ ...h1, states: { ...h1.states, 'sensor.e_battery': { entity_id: 'sensor.e_battery', state: '12', attributes: { device_class: 'battery' } } } })).not.toBe(k1);
    const h2 = hass([['sensor.e_battery', 'd1', '45', 'battery'], ['sensor.f_battery', 'd3', '9', 'battery']]);
    expect(batteryKey(h2)).not.toBe(k1);
  });
});
