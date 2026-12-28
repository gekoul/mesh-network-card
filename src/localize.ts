import en from './translations/en.json';
import type { HomeAssistant } from './types';

declare const __VERSION__: string;

/**
 * The languages of the card, by their own names. English is part of the card; each other language is a pack: the build writes
 * src/translations/<code>.json to dist/mesh-network-card-<code>.json, and a browser fetches only the one it needs (1.12).
 * To add a language: copy en.json to <code>.json, translate the values and add it here.
 */
export const LANGUAGES: Record<string, string> = {
  en: 'English', cs: 'Čeština', de: 'Deutsch', el: 'Ελληνικά', es: 'Español', fr: 'Français', it: 'Italiano', nl: 'Nederlands', pl: 'Polski', pt: 'Português', sv: 'Svenska',
};
export type Key = keyof typeof en;
type Table = Record<string, string>;

/** "pt-BR" → "pt", when the card has it. */
export function knownLanguage(code: unknown): string | undefined {
  const c = typeof code === 'string' ? code.toLowerCase().split(/[-_]/)[0] : '';
  return Object.keys(LANGUAGES).includes(c) ? c : undefined;
}

const profileOf = (hass?: HomeAssistant) => hass?.locale?.language || hass?.language;

/** The language to show: the card's option, the user's profile, Home Assistant's own language, English. */
export function languageOf(hass?: HomeAssistant, forced?: string): string {
  return knownLanguage(forced) ?? knownLanguage(profileOf(hass)) ?? knownLanguage(hass?.config?.language) ?? 'en';
}

// Shared by all cards on the page.
const packs = new Map<string, Table>([['en', en]]);
const loading = new Map<string, Promise<void>>();
const RETRY = 60_000;
const TIMEOUT = 15_000;

/** Next to the card's own file; the version keeps a cached pack of an older card out. */
export function packUrl(code: string, base = import.meta.url, version = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev'): string {
  return new URL(`mesh-network-card-${code}.json?v=${version}`, base).href;
}

/** True when there is nothing to wait for: the pack is here, or it could not be loaded and the card shows English. */
const failed = new Map<string, number>();
export const ready = (code: string) => packs.has(code) || failed.has(code);

/** Loads a language once. Never rejects: without its pack the card shows English. */
export function loadLanguage(code: string, get: (url: string, init?: RequestInit) => Promise<Response> = fetch): Promise<void> {
  if (packs.has(code) || Date.now() - (failed.get(code) ?? -Infinity) < RETRY) return Promise.resolve();
  let p = loading.get(code);
  if (!p) {
    p = (async () => {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TIMEOUT);
      try {
        const r = await get(packUrl(code), { signal: stop.signal });
        if (!r.ok) {
          failed.set(code, Infinity); // the file is not there: asking again does not help
          throw new Error(`HTTP ${r.status}`);
        }
        const raw = (await r.json()) as unknown;
        const table: Table = {};
        if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) {
          if (typeof v === 'string' && k.replace(/_few$/, '') in en) table[k] = v;
        }
        packs.set(code, table);
        failed.delete(code);
      } catch (e) {
        if (!failed.has(code)) failed.set(code, Date.now());
        console.warn(`mesh-network-card: language "${code}" could not be loaded (${(e as Error)?.message ?? e}); showing English. The file mesh-network-card-${code}.json belongs next to mesh-network-card.js.`);
      } finally {
        clearTimeout(timer);
        loading.delete(code);
      }
    })();
    loading.set(code, p);
  }
  return p;
}

/** For tests. */
export function resetLanguages() {
  for (const k of [...packs.keys()]) if (k !== 'en') packs.delete(k);
  loading.clear();
  failed.clear();
}

/** The locale for dates and durations: that of the texts shown, with the profile's region when the language is the same. */
export function localeOf(hass?: HomeAssistant, forced?: string): string {
  const want = languageOf(hass, forced), code = packs.has(want) ? want : 'en';
  const same = [forced, profileOf(hass)].filter((l): l is string => !!l && knownLanguage(l) === code).map((l) => l.replace(/_/g, '-'));
  return same.find((l) => l.includes('-')) ?? code;
}

// Building a PluralRules is slow: one per language.
const rules = new Map<string, Intl.PluralRules>();
function isFew(code: string, n: number): boolean {
  let r = rules.get(code);
  if (!r) rules.set(code, (r = new Intl.PluralRules(code)));
  return r.select(n) === 'few';
}

export function localizer(hass?: HomeAssistant, forced?: string) {
  const code = languageOf(hass, forced), table: Table = packs.get(code) ?? en;
  return (key: Key, vars?: Record<string, string | number>) => {
    // Singular: a <key>_one entry is used when n is 1. Polish and Czech also have <key>_few, for 2 to 4 (1.13).
    const n = vars?.n;
    const form = n === 1 ? (table[`${key}_one`] ?? (en as Table)[`${key}_one`])
      : typeof n === 'number' && table[`${key}_few`] && isFew(code, n) ? table[`${key}_few`] : undefined;
    let s = form ?? table[key] ?? (en as Table)[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, () => String(v));
    return s;
  };
}
export type Localize = ReturnType<typeof localizer>;
