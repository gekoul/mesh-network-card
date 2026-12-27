import { describe, expect, it } from 'vitest';
import { DEFAULTS, normaliseConfig } from '../../src/config';

describe('normaliseConfig', () => {
  it('applies the defaults', () => {
    const { config, warnings } = normaliseConfig({ type: 'custom:mesh-network-card' });
    expect(warnings).toEqual([]);
    expect(config.networks).toBeNull();
    expect(config.default_view).toBe('tree');
    expect(config.zigbee).toEqual(DEFAULTS.zigbee);
    expect(config.thread).toEqual(DEFAULTS.thread);
  });

  it('merges per-network options over the defaults', () => {
    const { config } = normaliseConfig({ zigbee: { weak_lqi: 90 }, thread: { border_router_area: 'attic' } });
    expect(config.zigbee.weak_lqi).toBe(90);
    expect(config.zigbee.good_lqi).toBe(150);
    expect(config.thread.border_router_area).toBe('attic');
  });

  it('warns on unknown keys and never throws for them', () => {
    const { warnings } = normaliseConfig({ colour: 'red', zigbee: { foo: 1 }, hide: ['legend', 'nope'] });
    expect(warnings).toEqual(['unknown option "colour"', 'unknown option "zigbee.foo"', 'unknown hide entry "nope"']);
  });

  it('clamps refresh_interval to 60 s', () => {
    const { config, warnings } = normaliseConfig({ refresh_interval: 10 });
    expect(config.refresh_interval).toBe(60);
    expect(warnings).toHaveLength(1);
  });

  it('rejects values the card cannot use', () => {
    expect(() => normaliseConfig(null)).toThrow();
    expect(() => normaliseConfig({ networks: ['wifi'] })).toThrow(/Unknown network/);
    expect(() => normaliseConfig({ networks: [] })).toThrow(/empty/);
    expect(() => normaliseConfig({ default_view: 'grid' })).toThrow(/default_view/);
    expect(() => normaliseConfig({ networks: ['zigbee'], default_network: 'thread' })).toThrow(/not in networks/);
    expect(() => normaliseConfig({ zigbee: 5 })).toThrow(/mapping/);
  });

  it('accepts a single network as a string and removes duplicates', () => {
    expect(normaliseConfig({ networks: 'thread' }).config.networks).toEqual(['thread']);
    expect(normaliseConfig({ networks: ['zigbee', 'zigbee'] }).config.networks).toEqual(['zigbee']);
  });

  it("keeps floor colours that are CSS colours and drops anything else (they go into a style attribute)", () => {
    const { config, warnings } = normaliseConfig({
      floor_colors: { a: "#4a90d9", b: "rgb(10, 20, 30)", c: "var(--accent-color)", d: "teal", e: "red; background:url(https://x)", f: 12 },
    });
    expect(config.floor_colors).toEqual({ a: "#4a90d9", b: "rgb(10, 20, 30)", c: "var(--accent-color)", d: "teal" });
    expect(warnings.filter((w) => w.startsWith("floor_colors"))).toHaveLength(2);
  });
});
