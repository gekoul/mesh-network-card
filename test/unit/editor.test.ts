import { describe, expect, it } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { editorSchema, editorValue, formData } from '../../src/editor';
import en from '../../src/translations/en.json';
import { localizer } from '../../src/localize';

const example = { type: 'custom:mesh-network-card', networks: ['zigbee', 'thread'], default_view: 'circle', default_network: 'both' };

describe('visual editor', () => {
  it('round-trips the README example unchanged', () => {
    expect(editorValue(example, formData(example))).toEqual(example);
  });

  it('round-trips a config with thresholds and hide list', () => {
    const c = { ...example, zigbee: { good_lqi: 170 }, thread: { border_router_area: 'kitchen' }, hide: ['legend'] };
    expect(editorValue(c, formData(c))).toEqual(c);
  });

  it('writes only what changed, nested under its network', () => {
    const form = formData(example);
    form.zigbee = { ...form.zigbee, weak_lqi: 90 };
    form.refresh_interval = 120;
    expect(editorValue(example, form)).toEqual({ ...example, zigbee: { weak_lqi: 90 }, refresh_interval: 120 });
  });

  it('drops a key the user cleared', () => {
    const c = { ...example, hide: ['legend'] };
    expect(editorValue(c, { ...formData(c), hide: [] })).toEqual(example);
  });

  it('every value it emits passes the card validation', () => {
    const form = formData(example);
    form.thread = { ...form.thread, min_lqi: 2 };
    expect(() => normaliseConfig(editorValue(example, form))).not.toThrow();
  });

  it('has a label for every field and option', () => {
    const t = localizer({ language: 'en' } as never);
    const names: string[] = [];
    const walk = (s: any[]) => s.forEach((f) => { if (f.name && !f.type) names.push(f.name); if (f.schema) walk(f.schema); });
    const schema = editorSchema(t, []);
    walk(schema);
    for (const n of names) expect(en, n).toHaveProperty(`ed_${n}`);
    const hide = schema.find((f: any) => f.name === 'hide') as any;
    for (const o of hide.selector.select.options) expect(o.label).not.toMatch(/^h_/);
  });
});
