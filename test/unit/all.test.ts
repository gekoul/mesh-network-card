import { describe, expect, it } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { editorSchema, formData } from '../../src/editor';

// 1.5.1: "all" shows every network at once; "both", the earlier name, still works.
describe('default_network: all', () => {
  it('accepts all and keeps both as the same', () => {
    expect(normaliseConfig({ type: 'x', default_network: 'all' }).config.default_network).toBe('both');
    expect(normaliseConfig({ type: 'x', default_network: 'both' }).config.default_network).toBe('both');
    expect(() => normaliseConfig({ type: 'x', default_network: 'every' })).toThrow(/zigbee, thread, zwave or all/);
  });

  it('the editor writes all, labelled All with three networks and Both with two', () => {
    const t = ((k: string) => ({ all: 'All', both: 'Both' })[k] ?? k) as never;
    const schema = (nets: string[]) => JSON.stringify(editorSchema(t, nets));
    expect(schema(['zigbee', 'thread', 'zwave'])).toContain('{"value":"all","label":"All"}');
    expect(schema(['zigbee', 'thread'])).toContain('{"value":"all","label":"Both"}');
    expect(schema(['zigbee'])).not.toContain('"value":"all"');
    expect(formData({ type: 'x', default_network: 'both' }).default_network).toBe('all');
  });
});
