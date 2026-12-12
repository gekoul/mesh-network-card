import { describe, expect, it } from 'vitest';
import en from '../../src/translations/en.json';
import { LANGS, localizer } from '../../src/localize';

const placeholders = (s: string) => (s.match(/\{\w+\}/g) || []).sort();

describe('translations', () => {
  for (const [code, table] of Object.entries(LANGS)) {
    it(`${code} has every key with the same placeholders as English`, () => {
      expect(Object.keys(table).sort()).toEqual(Object.keys(en).sort());
      for (const [k, v] of Object.entries(en)) expect(placeholders(table[k]), k).toEqual(placeholders(v));
    });
  }

  it('falls back to English for an unknown language and fills placeholders', () => {
    const t = localizer({ language: 'xx' } as never);
    expect(t('networks', { list: 'Zigbee' })).toBe('Networks: Zigbee');
  });
});
