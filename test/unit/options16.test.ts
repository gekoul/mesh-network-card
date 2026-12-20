import { describe, expect, it } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { editorSchema } from '../../src/editor';
import { localizer } from '../../src/localize';

const base = { type: 'custom:mesh-network-card' };
const flat = (s: any[]): any[] => s.flatMap((x) => (x.schema ? flat(x.schema) : [x]));

describe('1.6 options', () => {
  it('defaults for 1.6 options', () => {
    const { config, warnings } = normaliseConfig({ ...base, hide: ['baseline', 'changes', 'unstable', 'batteries', 'border_router_note'] });
    expect(config.battery_low).toBe(20);
    expect(config.stability.min_changes).toBe(3);
    expect(config.hide).toEqual(['baseline', 'changes', 'unstable', 'batteries', 'border_router_note']);
    expect(warnings).toEqual([]);
  });

  it('keeps 20 and warns for a battery_low that is not a percentage', () => {
    const { config, warnings } = normaliseConfig({ ...base, battery_low: 'x' });
    expect(config.battery_low).toBe(20);
    expect(warnings.join()).toMatch(/battery_low/);
  });

  it('merges stability over its default and warns on unknown keys there', () => {
    const { config, warnings } = normaliseConfig({ ...base, stability: { min_changes: 5, nope: 1 } });
    expect(config.stability.min_changes).toBe(5);
    expect(warnings).toContain('unknown option "stability.nope"');
  });

  it('editor shows battery_low', () => {
    const f = flat(editorSchema(localizer({ language: 'en' } as never), ['zigbee'])).find((x) => x.name === 'battery_low');
    expect(f?.selector?.number).toMatchObject({ min: 0, max: 100, unit_of_measurement: '%' });
  });
});
