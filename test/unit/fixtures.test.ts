import { describe, expect, it } from 'vitest';
import zha from '../fixtures/zha-house-a.json';
import thread from '../fixtures/thread-house-a.json';
import registry from '../fixtures/registry-house-a.json';

// Guards against a raw capture being committed in place of a sanitised one.
const ZHA_KEYS = ['active_coordinator', 'area_id', 'available', 'device_reg_id', 'device_type', 'entities', 'ieee', 'last_seen', 'lqi',
  'manufacturer', 'model', 'name', 'neighbors', 'nwk', 'power_source', 'routes', 'rssi', 'user_given_name'];

describe('sanitised fixtures', () => {
  it('ZHA devices carry only allowlisted fields and fake addresses', () => {
    expect(zha.length).toBe(66);
    for (const d of zha) {
      for (const k of Object.keys(d)) expect(ZHA_KEYS, k).toContain(k);
      expect(d.ieee).toMatch(/^f0:0d:/);
      for (const n of d.neighbors) expect(n.ieee).toMatch(/^f0:0d:/);
      if (d.user_given_name) expect(d.user_given_name).toMatch(/^(Group \d+ - )?(Router|Sensor) \d+$/);
    }
  });

  it('Thread nodes keep the topology attributes only', () => {
    expect(thread.nodes.length).toBe(17);
    expect(thread.otbr.extended_address).toMatch(/^f00d/);
    for (const n of thread.nodes) {
      for (const k of Object.keys(n.attributes)) expect(['0/51/0', '0/53/0', '0/53/1', '0/53/2', '0/53/7', '0/53/8', '0/53/9', '0/53/13']).toContain(k);
    }
    for (const d of thread.devices) {
      expect(d.identifiers[0][1]).toMatch(/^deviceid_F00DF00DF00DF00D-/);
      expect(d.name_by_user).toMatch(/Thread (Router|Sensor) \d+$/);
    }
    expect(new Set(thread.nodes.map((n) => n.attributes['0/53/9'])).size).toBe(3);
  });

  it('floors and areas are generic but keep their structure', () => {
    expect(registry.floors.map((f) => f.name)).toEqual(['Level 1', 'Level 0', 'Level -1']);
    expect(registry.areas.length).toBe(33);
    for (const a of registry.areas) expect(a.name).toMatch(/^Room \d+$/);
  });
});
