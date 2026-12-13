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
    expect(d).toEqual({ ready: [], later: [], threadWithoutMatter: false, known: true });
  });

  it('notes Z-Wave JS as planned, not as a network to draw', () => {
    const d = detect(hass(['zwave_js']));
    expect(d.ready).toEqual([]);
    expect(d.later).toEqual(['zwave']);
  });

  it('notes Zigbee2MQTT only when MQTT is loaded and a bridge entity exists', () => {
    expect(detect(hass(['mqtt'], ['binary_sensor.zigbee2mqtt_bridge_connection_state'])).later).toEqual(['zigbee2mqtt']);
    expect(detect(hass(['mqtt'], ['binary_sensor.z2m_home_bridge_connection_state'])).later).toEqual(['zigbee2mqtt']);
    expect(detect(hass(['mqtt'], ['sensor.mqtt_temperature'])).later).toEqual([]);
    expect(detect(hass([], ['binary_sensor.zigbee2mqtt_bridge_connection_state'])).later).toEqual([]);
  });

  it('flags a Thread border router without the Matter integration', () => {
    expect(detect(hass(['otbr'])).threadWithoutMatter).toBe(true);
    expect(detect(hass(['thread'])).threadWithoutMatter).toBe(true);
    expect(detect(hass(['otbr', 'matter'])).threadWithoutMatter).toBe(false);
  });

  it('tries every network when Home Assistant does not list its integrations', () => {
    expect(detect(hass())).toEqual({ ready: ['zigbee', 'thread'], later: [], threadWithoutMatter: false, known: false });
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
