// Rooms view geometry (1.14): rows of rooms, linked rooms close together, and a place in its room for every device. Pure but for the
// browser store that keeps the arrangement, so that a new scan does not move the rooms. Nothing is sent anywhere.
import type { Points } from './web-layout';

export interface RoomIn { id: string; ids: string[] }
export interface RoomBox { x: number; y: number; w: number; h: number; /** Width of one device's place. */ cell: number }
/** What is kept: the rooms in rows, and the order of the devices in each. */
export interface Kept { rows: string[][]; order: Record<string, string[]> }
export interface RoomsLayout { boxes: Map<string, RoomBox>; at: Points; height: number; kept: Kept }
export interface Cell { /** Least room for a device and its name. */ cw: number; ch: number }
type Link = [string, string];

export const HEAD = 26;
const GAP = 8, FOOT = 8;
/** No room is stretched further than this per row of devices, or a floor with two devices would be two huge boxes. */
const TALLEST = 240;
/** A floor marker goes to the right of a dot: from there it takes this much. */
export const MARK = 64;
/** So a dot is a little left of the middle of its place, unless there is room enough. */
export const shiftOf = (cell: number) => Math.max(0, Math.min(11, MARK - cell / 2));

const random = () => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
export const colsIn = (W: number, cw: number) => Math.max(1, Math.floor((W + GAP) / (cw + GAP)));

/** One row: every room gets a column, the rest go where they save the most height. */
function share(sizes: number[], cols: number): { cols: number[]; deep: number } {
  const c = sizes.map(() => 1);
  for (let left = cols - sizes.length; left > 0; left--) {
    let at = 0;
    for (let i = 1; i < c.length; i++) if (sizes[i] / c[i] > sizes[at] / c[at]) at = i;
    c[at]++;
  }
  return { cols: c, deep: Math.max(...sizes.map((n, i) => Math.ceil(n / c[i]))) };
}

function boxes(rows: string[][], size: Map<string, number>, W: number, H: number, { cw, ch }: Cell) {
  const all = colsIn(W, cw);
  const R = rows.map((ids) => ({ ids, ...share(ids.map((id) => Math.max(1, size.get(id)!)), all) }));
  const deep = R.reduce((n, r) => n + r.deep, 0);
  const free = Math.max(0, H - (rows.length - 1) * GAP - rows.length * (HEAD + FOOT) - deep * ch);
  const out = new Map<string, RoomBox>();
  let y = 0;
  for (const r of R) {
    const h = HEAD + FOOT + r.deep * Math.min(TALLEST, ch + free / deep);
    const unit = (W - (r.ids.length - 1) * GAP) / r.cols.reduce((a, b) => a + b, 0);
    let x = 0;
    r.ids.forEach((id, i) => { const w = unit * r.cols[i]; out.set(id, { x, y, w, h, cell: unit }); x += w + GAP; });
    y += h + GAP;
  }
  return { out, height: y - GAP, need: rows.length * (HEAD + FOOT + GAP) - GAP + deep * ch };
}

/** Which rooms go in which row: many small changes, kept when the linked rooms come closer together. Always the same result. */
function arrangeRooms(rooms: RoomIn[], links: Link[], W: number, H: number, cell: Cell): string[][] {
  const all = colsIn(W, cell.cw), size = new Map(rooms.map((r) => [r.id, r.ids.length]));
  const roomOf = new Map(rooms.flatMap((r) => r.ids.map((d): [string, string] => [d, r.id])));
  const between = new Map<string, [string, string, number]>();
  for (const [a, b] of links) {
    const p = roomOf.get(a), q = roomOf.get(b);
    if (!p || !q || p === q) continue;
    const k = p < q ? `${p}\n${q}` : `${q}\n${p}`, e = between.get(k);
    if (e) e[2]++; else between.set(k, [p, q, 1]);
  }
  const pairs = [...between.values()];
  // A sequence of rooms and where its rows end.
  const n = rooms.length;
  const rowsOf = (seq: string[], ends: boolean[]) => {
    const out: string[][] = [[]];
    seq.forEach((id, i) => { out[out.length - 1].push(id); if (i < n - 1 && (ends[i] || out[out.length - 1].length >= all)) out.push([]); });
    return out;
  };
  const cost = (rows: string[][]) => {
    const { out, need } = boxes(rows, size, W, H, cell);
    let c = Math.max(0, need - H) * 40 + need * 0.05;
    for (const [a, b, k] of pairs) { const p = out.get(a)!, q = out.get(b)!; c += k * Math.hypot(p.x + p.w / 2 - q.x - q.w / 2, p.y + p.h / 2 - q.y - q.h / 2); }
    // Neither strips nor corridors, and no large room for a few devices.
    for (const [id, b] of out) { const d = Math.max(1, size.get(id)!), many = Math.floor(b.w / b.cell); const r = b.w / b.h, off = Math.log(r < 0.9 ? 0.9 / r : r > 2.4 ? r / 2.4 : 1); c += (r < 0.9 ? 320 : 110) * off * off + 25 * Math.max(0, many - d) ** 2; }
    return c;
  };
  let seq = [...rooms].sort((a, b) => b.ids.length - a.ids.length || (a.id < b.id ? -1 : 1)).map((r) => r.id);
  const each = Math.max(1, Math.round(Math.sqrt(n)));
  let ends = seq.map((_, i) => (i + 1) % each === 0);
  let best = cost(rowsOf(seq, ends));
  if (n < 2) return rowsOf(seq, ends);
  const rnd = random(), pick = () => Math.floor(rnd() * n);
  let top = { seq, ends, c: best };
  const rounds = Math.min(6000, Math.round(5e5 / (n + pairs.length)));
  for (let t = 0; t < rounds; t++) {
    const s = [...seq], e = [...ends], how = rnd();
    if (how < 0.4) { const i = pick(), j = pick(); [s[i], s[j]] = [s[j], s[i]]; }
    else if (how < 0.7) { const [x] = s.splice(pick(), 1); s.splice(pick(), 0, x); }
    else { const i = pick(); e[i] = !e[i]; if (rnd() < 0.5) { const j = pick(); e[j] = !e[j]; } }
    const c = cost(rowsOf(s, e));
    if (c < best || rnd() < Math.exp((best - c) / (60 * (1 - t / rounds) + 0.01))) { seq = s; ends = e; best = c; if (c < top.c) top = { seq: s, ends: e, c }; }
  }
  return rowsOf(top.seq, top.ends);
}

type XY = { x: number; y: number };
const turn = (p: XY, q: XY, r: XY) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
const crosses = (a: XY, b: XY, c: XY, d: XY) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
function fromLine(p: XY, a: XY, b: XY) {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** The places in one room, a row at a time; a last row with fewer devices is spread out. Neighbours are a little up and down, so that a line between two devices does not run through the ones in between. */
function slots(b: RoomBox, n: number): XY[] {
  const cols = Math.min(n, Math.max(1, Math.round(b.w / b.cell))), rows = Math.ceil(n / cols), h = (b.h - HEAD - FOOT) / rows;
  const zig = Math.min(20, Math.max(0, (h - 46) / 2)), odd = Math.round(b.x / b.cell);
  return Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / cols), here = r === rows - 1 ? n - r * cols : cols;
    return { x: b.x + (b.w * ((i % cols) + 0.5)) / here - shiftOf(b.w / here), y: b.y + HEAD + h * r + Math.max(12 + zig, h * 0.42) + ((odd + i) % 2 ? zig : -zig) };
  });
}

/** Which device takes which place in its room: short lines that neither cross nor run through another device. */
function arrangeDevices(rooms: RoomIn[], links: Link[], out: Map<string, RoomBox>, marked: Set<string>): Record<string, string[]> {
  const order = new Map(rooms.map((r) => [r.id, [...r.ids]]));
  const S = new Map(rooms.map((r) => [r.id, slots(out.get(r.id)!, r.ids.length)]));
  const P = new Map<string, XY>();
  for (const [id, ids] of order) ids.forEach((d, i) => P.set(d, S.get(id)![i]));
  const E = links.filter(([a, b]) => a !== b && P.has(a) && P.has(b));
  const mine = new Map<string, number[]>();
  E.forEach(([a, b], i) => { for (const d of [a, b]) mine.set(d, [...(mine.get(d) ?? []), i]); });
  const ids = [...P.keys()], big = rooms.filter((r) => r.ids.length > 1);
  const total = big.reduce((s, r) => s + r.ids.length, 0);
  if (!E.length || !big.length) return Object.fromEntries(order);
  /** A line p–q past device d, or through its marker. */
  const past = (d: string, p: XY, q: XY) => {
    const o = P.get(d)!, f = fromLine(o, p, q);
    return (f < 13 ? 260 : f < 20 ? 60 : 0) + (marked.has(d) && fromLine({ x: o.x + 36, y: o.y }, p, q) < 11 ? 90 : 0);
  };
  /** What the lines of these two devices, and the lines past them, cost. */
  const cost = (a: string, b: string) => {
    let c = 0;
    const own = new Set([...(mine.get(a) ?? []), ...(mine.get(b) ?? [])]);
    for (const i of own) {
      const [u, w] = E[i], p = P.get(u)!, q = P.get(w)!;
      c += Math.hypot(p.x - q.x, p.y - q.y);
      for (let j = 0; j < E.length; j++) {
        if (j === i || (own.has(j) && j < i)) continue;
        if (crosses(p, q, P.get(E[j][0])!, P.get(E[j][1])!)) c += 160;
      }
      for (const d of ids) if (d !== u && d !== w) c += past(d, p, q);
    }
    for (let j = 0; j < E.length; j++) if (!own.has(j)) {
      const p = P.get(E[j][0])!, q = P.get(E[j][1])!;
      c += past(a, p, q) + past(b, p, q);
    }
    return c;
  };
  const rnd = random();
  const rounds = Math.min(5000, Math.round(1.6e6 / (E.length + ids.length) / Math.max(2, (8 * E.length) / ids.length)));
  for (let t = 0; t < rounds; t++) {
    let k = Math.floor(rnd() * total), r = big[0];
    for (r of big) { if (k < r.ids.length) break; k -= r.ids.length; }
    const o = order.get(r.id)!, s = S.get(r.id)!;
    const i = k, j = Math.floor(rnd() * o.length);
    if (i === j) continue;
    const a = o[i], b = o[j], was = cost(a, b);
    P.set(a, s[j]); P.set(b, s[i]);
    if (cost(a, b) <= was) { o[i] = b; o[j] = a; } else { P.set(a, s[i]); P.set(b, s[j]); }
  }
  return Object.fromEntries(order);
}

/** The arrangement as it was, with devices that came or went; null when the rooms are not the same or no longer fit. */
function reuse(kept: Kept | undefined, rooms: RoomIn[], cols: number): Kept | null {
  if (!Array.isArray(kept?.rows) || !kept.rows.every((r) => Array.isArray(r) && r.length > 0 && r.length <= cols) || !kept.order || typeof kept.order !== 'object') return null;
  const flat = kept.rows.flat();
  if (flat.length !== rooms.length || new Set(flat).size !== flat.length || rooms.some((r) => !flat.includes(r.id) || !Array.isArray(kept.order[r.id]))) return null;
  return { rows: kept.rows, order: Object.fromEntries(rooms.map((r) => {
    const here = new Set(r.ids), had = [...new Set(kept.order[r.id])].filter((d) => here.has(d)), old = new Set(had);
    return [r.id, [...had, ...r.ids.filter((d) => !old.has(d))]];
  })) };
}

/** Links are pairs of devices on this floor; `marked` are the devices with a floor marker. */
export function layoutRooms(rooms: RoomIn[], links: Link[], W: number, H: number, cell: Cell, had?: Kept, marked: Set<string> = new Set()): RoomsLayout {
  if (!rooms.length) return { boxes: new Map(), at: new Map(), height: 0, kept: { rows: [], order: {} } };
  const old = reuse(had, rooms, colsIn(W, cell.cw));
  const rows = old?.rows ?? arrangeRooms(rooms, links, W, H, cell);
  const { out, height } = boxes(rows, new Map(rooms.map((r) => [r.id, r.ids.length])), W, H, cell);
  const order = old?.order ?? arrangeDevices(rooms, links, out, marked);
  const at: Points = new Map();
  for (const r of rooms) { const s = slots(out.get(r.id)!, r.ids.length); order[r.id].forEach((d, i) => at.set(d, s[i])); }
  return { boxes: out, at, height, kept: { rows, order } };
}

// ---- kept in the browser -------------------------------------------------------------------------------------------
export const ROOMS_KEY = 'mesh-network-card:rooms:v1';
/** One floor on a phone, on a dashboard and full screen are three arrangements. */
const MOST = 40;
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
type Store = Record<string, Kept>;
let cache: { storage?: Storage; store: Store } | null = null;

function load(storage?: Storage): Store {
  if (cache && cache.storage === storage) return cache.store;
  let store: Store = {};
  try {
    const s = JSON.parse(storage?.getItem(ROOMS_KEY) ?? '{}');
    if (s && typeof s === 'object' && !Array.isArray(s)) store = s;
  } catch { /* unreadable: start again */ }
  cache = { storage, store };
  return store;
}
function save(storage: Storage | undefined, store: Store) {
  try { storage?.setItem(ROOMS_KEY, JSON.stringify(store)); } catch { /* storage full or unavailable: kept for this visit */ }
}

/** The layout of one floor (`key`: networks and floor), as it was last time for a map of about this size. */
export function roomsFor(key: string, rooms: RoomIn[], links: Link[], W: number, H: number, cell: Cell, marked?: Set<string>, storage: Storage | undefined = globalThis.localStorage): RoomsLayout {
  const store = load(storage), k = `${key}|${colsIn(W, cell.cw)}|${Math.round(H / 120)}`;
  const L = layoutRooms(rooms, links, W, H, cell, store[k], marked);
  if (rooms.length && JSON.stringify(store[k]) !== JSON.stringify(L.kept)) {
    delete store[k];
    store[k] = L.kept;
    for (const old of Object.keys(store).slice(0, -MOST)) delete store[old];
    save(storage, store);
  }
  return L;
}

/** Forgets every arrangement; the next drawing works them out again. */
export function clearRooms(storage: Storage | undefined = globalThis.localStorage): void {
  save(storage, {});
  cache = null;
}
