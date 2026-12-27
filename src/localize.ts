import en from './translations/en.json';
import el from './translations/el.json';
import de from './translations/de.json';
import type { HomeAssistant } from './types';

/** To add a language: copy en.json to <code>.json, translate the values and add it here. */
export const LANGS: Record<string, Record<string, string>> = { en, el, de };
export type Key = keyof typeof en;

export function localizer(hass?: HomeAssistant, forced?: string) {
  const lang = (forced || hass?.locale?.language || hass?.language || 'en').split('-')[0];
  const table = LANGS[lang] || en;
  return (key: Key, vars?: Record<string, string | number>) => {
    // Singular: a <key>_one entry is used when n is 1.
    const one = vars?.n === 1 ? (table[`${key}_one`] ?? (en as Record<string, string>)[`${key}_one`]) : undefined;
    let s = one ?? table[key] ?? (en as Record<string, string>)[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
    return s;
  };
}
export type Localize = ReturnType<typeof localizer>;
