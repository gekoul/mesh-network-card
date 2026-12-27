// Where devices sit in the Web view (1.10). Worked out once, then kept in the browser, so a new scan does not rearrange the map.
// Store: { [protocol]: { [nodeId]: [x, y] } }, x and y from 0 to 1 across the map. Nothing is sent anywhere.
import type { Protocol } from '../model';
import { scaleOf } from '../quality';
import { DEFAULTS } from '../config';
import type { NetView } from './common';
import { connected, edgesOf, treeOf } from './graph';
import { clearLines, radial, relax, reroute, type Drawing } from './planar';

export const PLACES_KEY = 'mesh-network-card:places:v2'; // v1: places from before 1.10.1, with crossing lines
export type Places = Record<string, [number, number]>;
type Store = Partial<Record<Protocol, Places>>;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

const round = (n: number) => Math.round(n * 1e5) / 1e5;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** The connected devices as numbers, and the lines between them. */
function drawing(v: NetView) {
  const on = connected(v), T = treeOf(v);
  const ids = [...T.order, ...T.loose].filter((id) => on.has(id));
  const at = new Map(ids.map((id, i) => [id, i]));
  const max = scaleOf(v.net, DEFAULTS).max;
  const E = edgesOf(v).map((e) => ({ a: at.get(e.a)!, b: at.get(e.b)!, route: e.route, q: e.raw < 0 ? 0.3 : Math.min(1, e.raw / max) }));
  return { ids, at, E, routes: E.filter((e) => e.route).map((e): [number, number] => [e.a, e.b]) };
}
const PX = 9000; // room for one device and its name, in square pixels

/**
 * The route lines never cross: they start as a drawing without crossings, and no move may make one (see planar.ts).
 * Within that, devices that hear each other well pull together and all push apart. The result is always the same.
 */
export function arrange(v: NetView, aspect: number): Places {
  const { ids, E, routes } = drawing(v), n = ids.length;
  if (!n) return {};
  if (n === 1) return { [ids[0]]: [0.5, 0.5] };
  // One tree: a route that goes round in a circle is left out, and separate trees hang on an extra point in the middle.
  const near: number[][] = Array.from({ length: n + 1 }, () => []);
  const group = Array.from({ length: n + 1 }, (_, i) => i);
  const top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i])));
  const join = (a: number, b: number) => { if (top(a) !== top(b)) { group[top(a)] = top(b); near[a].push(b); near[b].push(a); } };
  for (const [a, b] of routes) join(b, a);
  for (let i = 0; i < n; i++) join(i, n);
  if (near[n].length === 1) { near[near[n][0]] = near[near[n][0]].filter((i) => i !== n); near[n] = []; }
  // In the middle: the device with no branch larger than half of the network.
  const start = near[n].length ? n : 0, up = new Map([[start, -1]]), order = [start];
  for (let k = 0; k < order.length; k++) for (const j of near[order[k]]) if (!up.has(j)) { up.set(j, order[k]); order.push(j); }
  const size = new Array<number>(n + 1).fill(1);
  for (let k = order.length - 1; k > 0; k--) size[up.get(order[k])!] += size[order[k]];
  let middle = start;
  for (let big; (big = near[middle].find((j) => up.get(j) === middle && size[j] > order.length / 2)) !== undefined;) middle = big;

  const h = Math.sqrt((Math.max(n, 6) * PX) / aspect), w = h * aspect;
  const R = radial(n + 1, middle, (i) => near[i]);
  const far = Math.max(1, ...R.x.map(Math.abs), ...R.y.map(Math.abs));
  const D: Drawing = { x: R.x.slice(0, n).map((p) => w / 2 + (p / far) * w * 0.48), y: R.y.slice(0, n).map((p) => h / 2 + (p / far) * h * 0.48), routes };
  const { x, y } = D;
  const rounds = Math.round(Math.min(260, Math.max(24, 9e5 / (n * n))));
  relax(D, rounds, { x0: -9 * w, y0: -9 * h, x1: 9 * w, y1: 9 * h }, (fx, fy, t) => {
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = (x[i] - x[j]) / 1.6, dy = y[i] - y[j], d2 = dx * dx + dy * dy + 1;
        if (d2 > 90000) continue;
        const f = 1500 / d2;
        fx[i] += dx * f * 0.25; fx[j] -= dx * f * 0.25; fy[i] += dy * f * 0.25; fy[j] -= dy * f * 0.25;
      }
    for (const e of E) {
      const dx = x[e.b] - x[e.a], dy = y[e.b] - y[e.a], d = Math.hypot(dx, dy) || 1;
      const k = e.route ? (0.12 * (d - 55 - 40 * (1 - e.q))) / d : (0.012 * e.q * Math.max(0, d - 110)) / d;
      fx[e.a] += dx * k; fx[e.b] -= dx * k; fy[e.a] += dy * k; fy[e.b] -= dy * k;
    }
    clearLines(D, 24, fx, fy);
    // Held together softly, not by walls: devices against a wall make long lines and an empty middle.
    for (let i = 0; i < n; i++) { fx[i] -= ((x[i] - w / 2) * 0.03 * 1.6) / aspect; fy[i] -= ((y[i] - h / 2) * 0.03 * aspect) / 1.6; }
    const cap = 4 + 26 * (1 - t / rounds);
    for (let i = 0; i < n; i++) { const d = Math.hypot(fx[i], fy[i]); if (d > cap) { fx[i] *= cap / d; fy[i] *= cap / d; } }
    return true;
  });
  const x0 = Math.min(...x), wide = Math.max(...x) - x0 || 1, y0 = Math.min(...y), high = Math.max(...y) - y0 || 1;
  return Object.fromEntries(ids.map((id, i) => [id, [round((x[i] - x0) / wide), round((y[i] - y0) / high)]]));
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

const checked = new WeakMap<NetView['topo'], Places>();

/**
 * The kept places. A device seen for the first time goes next to its parent, and one whose changed route would cross another moves
 * there with its branch; the rest stay. Places of missing devices are kept too.
 */
export function placesFor(v: NetView, aspect: number, storage: Storage | undefined = globalThis.localStorage): Places {
  const store = load(storage);
  const had = checked.get(v.topo);
  if (had && had === store[v.net]) return pickOf(v, had);
  const raw = store[v.net];
  const known: Places = raw && typeof raw === 'object' ? raw : {};
  const { ids, at, E, routes } = drawing(v);
  const fresh = ids.filter((id) => !good(known[id]));
  let next: Places | null = null;
  if (fresh.length <= ids.length / 2) {
    const w = Math.sqrt(Math.max(ids.length, 6) * PX * aspect), h = w / aspect;
    const spot = (id: string): [number, number] => {
      if (good(known[id])) return known[id];
      const by = E.map((e) => (e.a === at.get(id) ? ids[e.b] : e.b === at.get(id) ? ids[e.a] : '')).filter((o) => o && good(known[o])).map((o) => known[o]);
      return [0, 1].map((k) => clamp(by.length ? by.reduce((s, p) => s + p[k], 0) / by.length + 0.03 : 0.5)) as [number, number];
    };
    const P = ids.map(spot);
    const D: Drawing = { x: Float64Array.from(P, (p) => p[0] * w), y: Float64Array.from(P, (p) => p[1] * h), routes };
    if (reroute(D, { w, h }, new Set(fresh.map((id) => at.get(id)!)))) {
      next = { ...known };
      ids.forEach((id, i) => { if (!good(known[id]) || D.x[i] !== P[i][0] * w || D.y[i] !== P[i][1] * h) next![id] = [round(clamp(D.x[i] / w)), round(clamp(D.y[i] / h))]; });
    }
  }
  next ??= { ...known, ...arrange(v, aspect) };
  if (ids.some((id) => next![id] !== known[id])) { store[v.net] = next; save(storage, store); }
  else next = store[v.net] = known;
  checked.set(v.topo, next);
  return pickOf(v, next);
}
const pickOf = (v: NetView, all: Places): Places => Object.fromEntries([...connected(v)].map((id) => [id, all[id]]));

/** Forgets the places of these networks (all without a list); the next drawing works them out again. */
export function clearPlaces(nets: Protocol[] | undefined, storage: Storage | undefined = globalThis.localStorage): void {
  const store = nets ? { ...load(storage) } : {};
  for (const n of nets ?? []) delete store[n];
  save(storage, store);
  cache = null;
}
