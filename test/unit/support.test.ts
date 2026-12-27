import { describe, expect, it } from 'vitest';
import { AdapterError, classify, withTimeout } from '../../src/adapters/errors';
import { labelFor, prefixOf, shortName } from '../../src/naming';
import { quality } from '../../src/quality';
import { buildRegistries } from '../../src/registries';
import { cfg } from '../helpers';

describe('naming', () => {
  it('splits "Prefix - Label" and keeps names without a dash', () => {
    expect(shortName('Hue Bulb 2 - Kitchen - Pendant')).toBe('Kitchen - Pendant');
    expect(prefixOf('Hue Bulb 2 - Kitchen')).toBe('Hue Bulb 2');
    expect(shortName('Porch Light')).toBe('Porch Light');
    expect(prefixOf('Porch Light')).toBe('');
  });
  it('label overrides by name, then by id', () => {
    expect(labelFor('A - B', ['x'], { 'A - B': 'Named' })).toBe('Named');
    expect(labelFor('A - B', ['x'], { x: 'ById' })).toBe('ById');
    expect(labelFor('A - B', ['x'], {})).toBe('B');
  });
});

describe('quality', () => {
  it('maps both scales', () => {
    expect(['zigbee', 'zigbee', 'zigbee', 'zigbee'].map((p, i) => quality(p as 'zigbee', [200, 100, 20, -1][i], cfg))).toEqual(['good', 'fair', 'poor', 'unknown']);
    expect([3, 2, 1, 0].map((v) => quality('thread', v, cfg))).toEqual(['good', 'fair', 'poor', 'poor']);
    expect(quality('zigbee', 120, { zigbee: { ...cfg.zigbee, good_lqi: 110 } })).toBe('good');
  });
});

describe('registries', () => {
  it('orders floors top first with colour indexes and resolves areas', () => {
    const r = buildRegistries([{ area_id: 'k', name: 'Kitchen', floor_id: 'g' }, { area_id: 'x', name: 'Shed' }],
      [{ floor_id: 'g', name: 'Ground', level: 0 }, { floor_id: 'u', name: 'Upper', level: 1 }]);
    expect(r.floors.map((f) => [f.id, f.colorIndex])).toEqual([['u', 0], ['g', 1]]);
    expect(r.area('k')).toEqual({ area: { id: 'k', name: 'Kitchen' }, floor: r.floors[1] });
    expect(r.area('x').floor).toBeUndefined();
    expect(r.area('nope')).toEqual({});
  });
});

describe('adapter errors', () => {
  it('classifies Home Assistant errors', () => {
    expect(classify({ code: 'unauthorized', message: 'Unauthorized' }).code).toBe('admin_required');
    expect(classify({ status: 403 }).code).toBe('admin_required');
    expect(classify({ code: 'unknown_command', message: 'Unknown command.' }).code).toBe('not_loaded');
    expect(classify(new Error('Timed out')).code).toBe('timeout');
    expect(classify(new Error('boom')).code).toBe('failed');
    expect(classify(new AdapterError('otbr_missing', 'x')).code).toBe('otbr_missing');
  });
  it('times out a call that never answers', async () => {
    await expect(withTimeout(new Promise(() => {}), 10, 'zha/devices')).rejects.toMatchObject({ code: 'timeout' });
    await expect(withTimeout(Promise.resolve(1), 10, 'x')).resolves.toBe(1);
  });
});
