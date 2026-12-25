// Where devices sit in the Web view (1.10). Worked out once, then kept in the browser, so a new scan does not rearrange the map.
// Store: { [protocol]: { [nodeId]: [x, y] } }, x and y from 0 to 1 across the map. Nothing is sent anywhere.
import type { Protocol } from '../model';
import { scaleOf } from '../quality';
import { DEFAULTS } from '../config';
import type { NetView } from './common';
import { connected, edgesOf, treeOf } from './graph';

export const PLACES_KEY = 'mesh-network-card:places:v1';
export type Places = Record<string, [number, number]>;
type Store = Partial<Record<Protocol, Places>>;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

const round = (n: number) => Math.round(n * 1e4) / 1e4;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Devices that hear each other well pull together, all push apart. Starts from a fixed spiral, so the result is always the same. */
export function arrange(v: NetView, aspect: number): Places {
  const on = connected(v), T = treeOf(v);
  const ids = [...T.order.filter((id) => on.has(id)), ...T.loose.filter((id) => on.has(id))];
  const n = ids.length;
  if (!n) return {};
  if (n === 1) return { [ids[0]]: [0.5, 0.5] };
  const at = new Map(ids.map((id, i) => [id, i]));
  const x = new Float64Array(n), y = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n);
  for (let i = 0; i < n; i++) { const a = i * 2.39996, r = 12 * Math.sqrt(i + 1); x[i] = Math.cos(a) * r * 1.4; y[i] = Math.sin(a) * r; }
  const max = scaleOf(v.net, DEFAULTS).max;
  const E = edgesOf(v).map((e) => {
    const q = e.raw < 0 ? 0.3 : Math.min(1, e.raw / max);
    return { a: at.get(e.a)!, b: at.get(e.b)!, len: e.route ? 46 + 50 * (1 - q) : 110 + 110 * (1 - q), k: e.route ? 0.55 : 0.03 * q };
  });
  // Large networks take fewer rounds: the work per round grows with the square of the number of devices.
  const rounds = Math.round(Math.min(500, Math.max(60, 1.6e7 / (n * n))));
  for (let t = 0; t < rounds; t++) {
    const al = 0.25 * (1 - t / rounds) + 0.01;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = (x[i] - x[j]) / 1.5, dy = y[i] - y[j], d2 = dx * dx + dy * dy + 1;
        const f = Math.min((2600 / d2) * al, 32 / Math.sqrt(d2)) / Math.sqrt(d2);
        vx[i] += dx * f; vx[j] -= dx * f; vy[i] += dy * f; vy[j] -= dy * f;
      }
    for (const e of E) {
      const dx = x[e.b] - x[e.a], dy = y[e.b] - y[e.a], d = Math.hypot(dx, dy) || 1, k = (e.k * al * (d - e.len)) / d;
      vx[e.a] += dx * k; vx[e.b] -= dx * k; vy[e.a] += dy * k; vy[e.b] -= dy * k;
    }
    for (let i = 0; i < n; i++) {
      vx[i] -= (x[i] * 0.024 * al) / aspect; vy[i] -= y[i] * 0.02 * al * aspect;
      x[i] += vx[i]; y[i] += vy[i]; vx[i] *= 0.6; vy[i] *= 0.6;
    }
  }
  const x0 = Math.min(...x), w = Math.max(...x) - x0 || 1, y0 = Math.min(...y), h = Math.max(...y) - y0 || 1;
  return Object.fromEntries(ids.map((id, i) => [id, [round((x[i] - x0) / w), round((y[i] - y0) / h)]]));
}

let cache: { storage?: Storage; store: Store } | null = null;
function load(storage?: Storage): Store {
  if (cache && cache.storage === storage) return cache.store;
  let store: Store = {};
  try {
    const s = JSON.parse(storage?.getItem(PLACES_KEY) ?? '{}');
    if (s && typeof s === 'object' && !Array.isArray(s)) store = s;
  } catch { /* unreadable: start again */ }
  cache = { storage, store };
  return store;
}
function save(storage: Storage | undefined, store: Store) {
  try { storage?.setItem(PLACES_KEY, JSON.stringify(store)); } catch { /* storage full or unavailable: kept for this visit */ }
}

const good = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= 0 && n <= 1);

/** The kept places; a device seen for the first time goes next to the ones it hears. Places of missing devices are kept too. */
export function placesFor(v: NetView, aspect: number, storage: Storage | undefined = globalThis.localStorage): Places {
  const store = load(storage);
  const raw = store[v.net];
  const known: Places = raw && typeof raw === 'object' ? raw : {};
  const ids = [...connected(v)];
  const fresh = ids.filter((id) => !good(known[id]));
  if (fresh.length) {
    // Mostly unknown: a first visit, or another network.
    if (fresh.length > ids.length / 2) store[v.net] = { ...known, ...arrange(v, aspect) };
    else {
      const next = { ...known };
      const E = edgesOf(v);
      fresh.forEach((id, i) => {
        let sx = 0, sy = 0, sw = 0;
        for (const e of E) {
          const o = e.a === id ? e.b : e.b === id ? e.a : null;
          if (!o || !good(next[o])) continue;
          const w = e.route ? 6 : 1;
          sx += next[o][0] * w; sy += next[o][1] * w; sw += w;
        }
        const a = i * 2.39996;
        next[id] = [round(clamp((sw ? sx / sw : 0.5) + 0.05 * Math.cos(a))), round(clamp((sw ? sy / sw : 0.5) + 0.05 * Math.sin(a)))];
      });
      store[v.net] = next;
    }
    save(storage, store);
  }
  const all = store[v.net]!;
  return Object.fromEntries(ids.map((id) => [id, all[id]]));
}

/** Forgets the places of these networks (all without a list); the next drawing works them out again. */
export function clearPlaces(nets: Protocol[] | undefined, storage: Storage | undefined = globalThis.localStorage): void {
  const store = nets ? { ...load(storage) } : {};
  for (const n of nets ?? []) delete store[n];
  save(storage, store);
  cache = null;
}
