// Link-quality history (1.4): a daily average per link, kept in the browser for the last 7 days, for the sparkline in the
// info panel. No recorder and nothing sent anywhere. Store: { [protocol]: { [linkKey]: [day, average, samples][] } },
// day = whole local days since 1970-01-01 (the browser's time zone, since 1.6).
import type { MeshGraph, Protocol } from './model';
import { linkKey } from './model';

export const HISTORY_KEY = 'mesh-network-card:history:v1';
export const DAYS = 7;
const MAX_BYTES = 1_500_000;

type Point = [number, number, number];
type Store = Partial<Record<Protocol, Record<string, Point[]>>>;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Local day number: midnight is the browser's midnight (1.6; before, UTC). */
export const dayOf = (ms: number, tzOffsetMin = new Date(ms).getTimezoneOffset()) => Math.floor((ms - tzOffsetMin * 60_000) / 86_400_000);

function read(storage?: Storage): Store {
  try {
    const s = JSON.parse(storage?.getItem(HISTORY_KEY) ?? '{}');
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  } catch {
    return {};
  }
}

let cache: { storage?: Storage; store: Store } | null = null;
function load(storage?: Storage): Store {
  if (cache && cache.storage === storage) return cache.store;
  cache = { storage, store: read(storage) };
  return cache.store;
}

/** Adds this load's link values to today's averages and drops days older than DAYS. */
export function recordHistory(g: MeshGraph, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): void {
  if (!storage) return;
  const store = load(storage);
  const today = dayOf(now);
  const old = today - DAYS + 1;
  const m = (store[g.protocol] ??= {});
  for (const l of g.links) {
    if (l.raw < 0) continue;
    const k = linkKey(l.a, l.b);
    const pts = (m[k] ?? []).filter((p) => p[0] >= old);
    const last = pts[pts.length - 1];
    if (last && last[0] === today) { last[1] = Math.round(((last[1] * last[2] + l.raw) / (last[2] + 1)) * 10) / 10; last[2]++; }
    else pts.push([today, l.raw, 1]);
    m[k] = pts;
  }
  for (const [k, pts] of Object.entries(m)) {
    const kept = pts.filter((p) => p[0] >= old);
    if (kept.length) m[k] = kept; else delete m[k];
  }
  try {
    let json = JSON.stringify(store);
    // Too big (a very large mesh): keep the newest half of every link until it fits.
    while (json.length > MAX_BYTES) {
      for (const p of Object.values(store)) for (const [k, pts] of Object.entries(p ?? {})) p![k] = pts.slice(Math.ceil(pts.length / 2));
      json = JSON.stringify(store);
      if (Object.values(store).every((p) => Object.values(p ?? {}).every((x) => x.length <= 1))) break;
    }
    storage.setItem(HISTORY_KEY, json);
  } catch { /* storage full or unavailable */ }
}

/** The link's daily averages for the last DAYS days, oldest first; null for a day with no reading. */
export function linkHistory(protocol: Protocol, a: string, b: string, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): (number | null)[] {
  const pts = load(storage)[protocol]?.[linkKey(a, b)] ?? [];
  const today = dayOf(now);
  return Array.from({ length: DAYS }, (_, i) => pts.find((p) => p[0] === today - DAYS + 1 + i)?.[1] ?? null);
}

/** The link's average on one day; undefined when there is no reading that day (1.6). */
export function linkAvgOn(protocol: Protocol, a: string, b: string, day: number, storage: Storage | undefined = globalThis.localStorage): number | undefined {
  return load(storage)[protocol]?.[linkKey(a, b)]?.find((p) => p[0] === day)?.[1];
}

/** Latest day before today with any link reading for this protocol; null when there is none (1.6). */
export function lastHistoryDay(protocol: Protocol, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): number | null {
  const today = dayOf(now);
  let best: number | null = null;
  for (const pts of Object.values(load(storage)[protocol] ?? {})) for (const [d] of pts) if (d < today && (best === null || d > best)) best = d;
  return best;
}

/** For tests: forget the in-memory copy. */
export const resetHistoryCache = () => { cache = null; };
