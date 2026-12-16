import { describe, expect, it } from 'vitest';
import { candidates, componentsKey, detect } from '../../src/detect';

const hass = (components?: string[], states: string[] = []) => ({
  config: components ? { components } : {},
  states: Object.fromEntries(states.map((id) => [id, { entity_id: id, state: 'on', attributes: {} }])),
});

describe('detect', () => {
  it('finds Zigbee from ZHA and Thread from Matter', () => {
    expect(detect(hass(['zha', 'matter', 'otbr'])).ready).toEqual(['zigbee', 'thread']);
    expect(detect(hass(['zha'])).ready).toEqual(['zigbee']);
    expect(detect(hass(['matter'])).ready).toEqual(['thread']);
  });

  it('finds nothing to draw when no supported integration is loaded', () => {
    const d = detect(hass(['light', 'sun']));
    expect(d).toEqual({ ready: [], later: [], z2m: false, threadWithoutMatter: false, known: true });
  });

  it('draws Z-Wave from Z-Wave JS (1.4)', () => {
    const d = detect(hass(['zwave_js']));
    expect(d.ready).toEqual(['zwave']);
    expect(d.later).toEqual([]);
    expect(detect(hass(['zha', 'matter', 'zwave_js'])).ready).toEqual(['zigbee', 'thread', 'zwave']);
  });

  it('draws Zigbee from Zigbee2MQTT when MQTT is loaded, a bridge entity exists and ZHA is not (1.4)', () => {
    const z = detect(hass(['mqtt'], ['binary_sensor.zigbee2mqtt_bridge_connection_state']));
    expect(z.ready).toEqual(['zigbee']);
    expect(z.z2m).toBe(true);
    expect(detect(hass(['mqtt'], ['binary_sensor.z2m_home_bridge_connection_state'])).z2m).toBe(true);
    expect(detect(hass(['mqtt'], ['sensor.mqtt_temperature'])).ready).toEqual([]);
    expect(detect(hass([], ['binary_sensor.zigbee2mqtt_bridge_connection_state'])).ready).toEqual([]);
    const both = detect(hass(['zha', 'mqtt'], ['binary_sensor.zigbee2mqtt_bridge_connection_state']));
    expect(both.ready).toEqual(['zigbee']);
    expect(both.z2m).toBe(false);
  });

  it('flags a Thread border router without the Matter integration', () => {
    expect(detect(hass(['otbr'])).threadWithoutMatter).toBe(true);
    expect(detect(hass(['thread'])).threadWithoutMatter).toBe(true);
    expect(detect(hass(['otbr', 'matter'])).threadWithoutMatter).toBe(false);
  });

  it('tries every network when Home Assistant does not list its integrations', () => {
    expect(detect(hass())).toEqual({ ready: ['zigbee', 'thread'], later: [], z2m: false, threadWithoutMatter: false, known: false });
    expect(detect(undefined).known).toBe(false);
  });
});

describe('candidates', () => {
  it('uses the configured networks over the detected ones', () => {
    const d = detect(hass(['zha']));
    expect(candidates(d, { networks: null })).toEqual(['zigbee']);
    expect(candidates(d, { networks: ['thread'] })).toEqual(['thread']);
  });
});

describe('componentsKey', () => {
  it('changes only when a mesh-related integration appears or goes', () => {
    expect(componentsKey(hass(['zha', 'light']))).toBe(componentsKey(hass(['zha', 'light', 'sun'])));
    expect(componentsKey(hass(['zha']))).not.toBe(componentsKey(hass(['zha', 'matter'])));
    expect(componentsKey(hass(['light']))).toBe('-');
    expect(componentsKey(hass())).toBe('');
  });
});
