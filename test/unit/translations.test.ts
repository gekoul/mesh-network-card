// @ts-expect-error the project has no Node types
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { editorSchema, editorValue, formData } from '../../src/editor';
import en from '../../src/translations/en.json';
import { LANGUAGES, languageOf, loadLanguage, localeOf, localizer, packUrl, ready, resetLanguages } from '../../src/localize';

const DIR = 'src/translations/';
const placeholders = (s: string) => (s.match(/\{\w+\}/g) || []).sort();
const table = (code: string): Record<string, string> => JSON.parse(readFileSync(`${DIR}${code}.json`, 'utf8'));
const hass = (language?: string, system?: string) => ({ language, locale: { language }, config: { language: system } }) as never;
const serve = (body: unknown, ok = true, status = 200) => vi.fn(async () => ({ ok, status, json: async () => body }) as unknown as Response);

describe('translations', () => {
  it('every file is in the language list, and the other way round', () => {
    expect(readdirSync(DIR).map((f: string) => f.replace('.json', '')).sort()).toEqual(Object.keys(LANGUAGES).sort());
  });

  for (const code of Object.keys(LANGUAGES)) {
    it(`${code} has every key with the same placeholders as English`, () => {
      const t = table(code);
      expect(Object.keys(t).filter((k) => !k.endsWith('_few')).sort()).toEqual(Object.keys(en).sort());
      // Extra forms for 2 to 4, only where the language has them and only of an existing text.
      const few = Object.keys(t).filter((k) => k.endsWith('_few'));
      expect(few.sort()).toEqual(new Intl.PluralRules(code).resolvedOptions().pluralCategories.includes('few') ? Object.keys(en).filter((k) => k.endsWith('_one') && k !== 'c_weak_one' && k !== 'about_min_one').map((k) => k.replace('_one', '_few')).sort() : []);
      for (const k of few) expect(placeholders(t[k]), k).toEqual(placeholders((en as Record<string, string>)[k.replace('_few', '')]));
      for (const [k, v] of Object.entries(en)) {
        expect(placeholders(t[k]), k).toEqual(placeholders(v));
        expect(t[k].trim(), k).not.toBe('');
      }
    });
  }

  it('falls back to English for an unknown language and fills placeholders', () => {
    const t = localizer({ language: 'xx' } as never);
    expect(t('s_routers', { n: 12 })).toBe('12 routers');
  });
  it('a device name with $ signs is shown as it is', () => {
    expect(localizer()('wi_title', { name: "A$&B$'" })).toBe("If A$&B$' fails");
  });
});

describe('which language (1.12)', () => {
  it('the card option, then the profile, then the system, then English', () => {
    expect(languageOf(hass('fr', 'de'), 'el')).toBe('el');
    expect(languageOf(hass('fr', 'de'))).toBe('fr');
    expect(languageOf(hass('fi', 'de'))).toBe('de');
    expect(languageOf(hass('fi', 'fi'))).toBe('en');
    expect(languageOf(undefined)).toBe('en');
  });
  it('an option that is not a known language is passed over', () => expect(languageOf(hass('fr'), 'xx')).toBe('fr'));
  it('regional codes use the language', () => {
    expect(languageOf(hass('pt-BR'))).toBe('pt');
    expect(languageOf(hass('de'), 'fr-CA')).toBe('fr');
  });
  it('an English profile stays English on a German system', () => expect(languageOf(hass('en-GB', 'de'))).toBe('en'));
  it('names from Object.prototype are not languages', () => expect(languageOf(hass('constructor', 'toString'))).toBe('en'));
});

describe('language packs (1.12)', () => {
  beforeEach(() => { resetLanguages(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it('English needs no file', async () => {
    const f = serve({});
    await loadLanguage('en', f);
    expect(f).not.toHaveBeenCalled();
    expect(ready('en')).toBe(true);
  });

  it('is fetched once, next to the card, with the version in the address', async () => {
    const f = serve(table('de'));
    expect(ready('de')).toBe(false);
    await Promise.all([loadLanguage('de', f), loadLanguage('de', f)]);
    await loadLanguage('de', f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(packUrl('de', 'https://ha/hacsfiles/mesh-network-card/mesh-network-card.js?hacstag=1', '1.12.0')).toBe('https://ha/hacsfiles/mesh-network-card/mesh-network-card-de.json?v=1.12.0');
    expect(ready('de')).toBe(true);
    expect(localizer(hass('de'))('circle')).toBe('Kreis');
  });

  it('until it is there, texts and dates are both English', async () => {
    expect(localizer(hass('de'))('circle')).toBe('Circle');
    expect(localeOf(hass('de-AT'))).toBe('en');
    await loadLanguage('de', serve(table('de')));
    expect(localeOf(hass('de-AT'))).toBe('de-AT');
  });

  it('dates follow the language of the card, not the profile', async () => {
    await loadLanguage('de', serve(table('de')));
    expect(localeOf(hass('el'), 'de')).toBe('de');
    expect(localeOf(hass('en-GB'), 'en')).toBe('en-GB');
  });

  it('a missing file: English, one warning, no more requests', async () => {
    const f = serve(null, false, 404);
    await loadLanguage('de', f);
    await loadLanguage('de', f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(ready('de')).toBe(true);
    expect(localizer(hass('de'))('circle')).toBe('Circle');
  });

  it('a network fault is tried again after a minute', async () => {
    vi.useFakeTimers();
    try {
      const bad = vi.fn(async () => { throw new TypeError('offline'); });
      await loadLanguage('de', bad);
      await loadLanguage('de', bad);
      expect(bad).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(61_000);
      await loadLanguage('de', serve(table('de')));
      expect(localizer(hass('de'))('circle')).toBe('Kreis');
    } finally { vi.useRealTimers(); }
  });

  it('a pack from another version: missing or broken texts are shown in English', async () => {
    await loadLanguage('de', serve({ circle: 'Kreis', tree: 5 }));
    const t = localizer(hass('de'));
    expect([t('circle'), t('tree'), t('web')]).toEqual(['Kreis', 'Tree', 'Web']);
  });
  it('a file that is not a pack does not break the card', async () => {
    await loadLanguage('de', serve([1, 2]));
    expect(localizer(hass('de'))('circle')).toBe('Circle');
  });
});

describe('counting in Polish and Czech (1.13)', () => {
  beforeEach(() => resetLanguages());
  it.each([
    ['pl', [0, '0 routerów'], [1, '1 router'], [2, '2 routery'], [4, '4 routery'], [5, '5 routerów'], [12, '12 routerów'], [21, '21 routerów'], [22, '22 routery'], [112, '112 routerów']],
    ['cs', [0, '0 routerů'], [1, '1 router'], [2, '2 routery'], [4, '4 routery'], [5, '5 routerů'], [12, '12 routerů'], [22, '22 routerů']],
  ] as [string, ...[number, string][]][])('%s', async (code, ...cases) => {
    await loadLanguage(code, serve(table(code)));
    const t = localizer(hass(code));
    expect(cases.map(([n]) => t('s_routers', { n }))).toEqual(cases.map(([, s]) => s));
  });
  it('other languages are as before', async () => {
    await loadLanguage('fr', serve(table('fr')));
    expect([0, 1, 2, 5].map((n) => localizer(hass('fr'))('s_ends', { n }))).toEqual(['0 appareils finaux', '1 appareil final', '2 appareils finaux', '5 appareils finaux']);
  });
});

describe('Language in the editor (1.12)', () => {
  const field = () => (editorSchema(localizer(), []) as any[]).find((f) => f.name === 'language');
  it('lists every language under its own name, Automatic first', () => {
    const o = field().selector.select.options;
    expect(o[0]).toEqual({ value: 'auto', label: 'Automatic (your Home Assistant profile)' });
    expect(o.slice(1).map((x: any) => x.label)).toEqual(Object.values(LANGUAGES));
  });
  it('automatic is not written; a language is; going back removes it', () => {
    const c = { type: 'x' };
    expect(editorValue(c, formData(c))).toEqual(c);
    expect(editorValue(c, { ...formData(c), language: 'fr' })).toEqual({ type: 'x', language: 'fr' });
    expect(editorValue({ type: 'x', language: 'fr' }, { ...formData({ type: 'x', language: 'fr' }), language: 'auto' })).toEqual(c);
  });
  it('keeps a regional code the user wrote', () => {
    const c = { type: 'x', language: 'pt-BR' };
    expect(formData(c).language).toBe('pt');
    expect(editorValue(c, formData(c))).toEqual(c);
  });
  it('an unknown language warns and does not throw', () => {
    expect(normaliseConfig({ type: 'x', language: 'xx' }).warnings.join()).toContain('language');
    expect(normaliseConfig({ type: 'x', language: 'auto' })).toMatchObject({ warnings: [], config: { language: undefined } });
    expect(normaliseConfig({ type: 'x', language: 'pt-BR' }).warnings).toEqual([]);
    expect(normaliseConfig({ type: 'x', language: 5 }).config.language).toBeUndefined();
  });
});
