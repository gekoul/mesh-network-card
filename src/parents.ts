// Parent store (1.6): which parent each device had, day by day, as seen when the card loaded. Kept in the browser for the
// last 7 days, beside the link history. Only real parents count: an end device's parent (any network) and a Z-Wave node's
// (the first repeater of its last working route, or the controller). Zigbee and Thread routers' parents are route-table next
// hops or inferred, and shift as routes adapt, so they are left out (agreed 2026-12-20). Inferred parents never count.
// Store: { [protocol]: { [deviceId]: [day, parent | null][] } }, one entry per change.
import { DAYS, dayOf } from './history';
import type { Protocol } from './model';
import type { NetView } from './views/common';

export const PARENTS_KEY = 'mesh-network-card:parents:v1';
const MAX_BYTES = 1_500_000;

type Entry = [number, string | null];
type Store = Partial<Record<Protocol, Record<string, Entry[]>>>;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

let cache: { storage?: Storage; store: Store } | null = null;
function load(storage?: Storage): Store {
  if (cache && cache.storage === storage) return cache.store;
  let store: Store = {};
  try {
    const s = JSON.parse(storage?.getItem(PARENTS_KEY) ?? '{}');
    if (s && typeof s === 'object' && !Array.isArray(s)) store = s;
  } catch { /* unreadable: start again */ }
  cache = { storage, store };
  return store;
}

/** The parent that counts for change tracking; undefined when this node's parent does not count. */
/**
 * The parent that counts for changes, or undefined when this node's parent does not count: roots, Zigbee and Thread routers
 * (their next hops shift as routes adapt), inferred parents, and no parent seen this time (parent off, table not read).
 */
export function countedParent(v: NetView, id: string): string | undefined {
  const n = v.g.nodes.get(id);
  if (!n || n.role === 'root' || v.topo.inferred.has(id)) return undefined;
  if (n.role !== 'end' && v.net !== 'zwave') return undefined;
  return v.topo.parent.get(id) ?? undefined;
}

const inWindow = (e: Entry[], today: number) => e.filter((x) => x[0] > today - DAYS);

/** Adds this load's counted parents where they differ from the last one stored, and drops entries older than 7 days. */
export function recordParents(v: NetView, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): void {
  if (!storage) return;
  const store = load(storage);
  const today = dayOf(now);
  const m = (store[v.net] ??= {});
  for (const id of v.g.nodes.keys()) {
    const p = countedParent(v, id);
    if (p === undefined) continue;
    const e = inWindow(m[id] ?? [], today);
    const last = e[e.length - 1];
    if (!last || last[1] !== p) e.push([today, p]);
    m[id] = e;
  }
  for (const [id, e] of Object.entries(m)) {
    const kept = inWindow(e, today);
    if (kept.length) m[id] = kept; else delete m[id];
  }
  try {
    let json = JSON.stringify(store);
    while (json.length > MAX_BYTES) {
      for (const p of Object.values(store)) for (const [k, e] of Object.entries(p ?? {})) p![k] = e.slice(Math.ceil(e.length / 2));
      json = JSON.stringify(store);
      if (Object.values(store).every((p) => Object.values(p ?? {}).every((x) => x.length <= 1))) break;
    }
    storage.setItem(PARENTS_KEY, json);
  } catch { /* storage full or unavailable */ }
}

/** The device's parents in the last 7 days, oldest first: one entry per change seen. */
export function parentTimeline(protocol: Protocol, id: string, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): { day: number; parent: string | null }[] {
  return inWindow(load(storage)[protocol]?.[id] ?? [], dayOf(now)).map(([day, parent]) => ({ day, parent }));
}

/** The last parent seen on or before `day`; undefined when none is known. */
export function parentOn(protocol: Protocol, id: string, day: number, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): string | null | undefined {
  let out: string | null | undefined;
  for (const p of parentTimeline(protocol, id, now, storage)) if (p.day <= day) out = p.parent;
  return out;
}

/** Parent changes seen in the last 7 days (the first entry is the starting parent, not a change). */
export function changesIn7d(protocol: Protocol, id: string, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): number {
  return Math.max(0, parentTimeline(protocol, id, now, storage).length - 1);
}

/** Latest day before today with a stored entry for this protocol; null when there is none. */
export function lastParentDay(protocol: Protocol, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): number | null {
  const today = dayOf(now);
  let best: number | null = null;
  for (const e of Object.values(load(storage)[protocol] ?? {})) for (const [d] of e) if (d < today && (best === null || d > best)) best = d;
  return best;
}

/** For tests: forget the in-memory copy. */
export const resetParentsCache = () => { cache = null; };
