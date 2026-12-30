// A floor arranged by hand (1.15): the rooms' boxes and each device's place in its room. It is kept in Home Assistant's system-wide
// frontend store, as the baseline is (administrators, HA 2025.12+), so every screen shows the same one. One unit is one pixel at
// scale 1; the picture keeps its shape at every size, while dots and names keep theirs.
import type { HomeAssistant } from '../types';
import { colsIn, HEAD, type RoomBox, type RoomIn, type RoomsLayout } from './rooms-layout';
import type { Points } from './web-layout';
import { deletePicture } from './floor-picture';

export const PLANS_KEY = 'mesh-network-card:floors:v1';
export const GRID = 20;
const MIN_W = 80, MIN_H = 60, MOST = 20_000;

/** x, y, width, height */
export type Rect = [number, number, number, number];
export interface PlanRoom { box: Rect; /** Places as parts of the room's width and height, so they follow when it is resized. */ at: Record<string, [number, number]> }
/** The picture behind the rooms: its id in Home Assistant (a blob: address until it is saved), how strongly it shows, whether it is drawn in the theme's colour, and whether its paper is light. */
export interface PlanPic { id: string; box: Rect; show: number; tint: boolean; light: boolean }
export interface Plan { rooms: Record<string, PlanRoom>; pic?: PlanPic }
/** By floor id; '' for the devices without a floor. */
export type Plans = Record<string, Plan>;
export interface Frame { x: number; y: number; w: number; h: number }
export interface Placed { boxes: Map<string, RoomBox>; at: Points; order: Map<string, string[]>; width: number; height: number; /** Pixels per unit, and the unit at the left top. */ s: number; frame: Frame; pic?: Frame }
type Hass = Pick<HomeAssistant, 'callWS'>;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MOST;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const in01 = (v: number) => Math.max(0, Math.min(1, v));

// ---- kept in Home Assistant ----------------------------------------------------------------------------------------
const rect = (v: unknown): v is Rect => Array.isArray(v) && v.length === 4 && v.every(num) && v[2] > 0 && v[3] > 0;
function parsePic(p: unknown): PlanPic | undefined {
  if (!obj(p) || typeof p.id !== 'string' || !/^[0-9a-f]{32}$/i.test(p.id) || !rect(p.box)) return undefined;
  return { id: p.id, box: [...p.box], show: num(p.show) ? Math.max(0.1, Math.min(1, p.show)) : 0.6, tint: p.tint !== false, light: p.light !== false };
}
/** The stored value is untrusted input (another version, or edited by hand): take only well-formed parts. */
export function parsePlans(v: unknown): Plans {
  const out: Plans = {};
  if (!obj(v)) return out;
  for (const [floor, p] of Object.entries(v)) {
    if (!obj(p) || !obj(p.rooms)) continue;
    const rooms: Plan['rooms'] = {};
    for (const [id, r] of Object.entries(p.rooms)) {
      if (!obj(r) || !rect(r.box)) continue;
      const at: PlanRoom['at'] = {};
      if (obj(r.at)) for (const [d, xy] of Object.entries(r.at)) if (Array.isArray(xy) && xy.length === 2 && xy.every(num)) at[d] = [in01(xy[0]), in01(xy[1])];
      rooms[id] = { box: [...r.box], at };
    }
    const pic = parsePic(p.pic);
    if (Object.keys(rooms).length) out[floor] = { rooms, ...(pic && { pic }) };
  }
  return out;
}

const read = async (hass: Hass) => parsePlans((await hass.callWS<{ value: unknown }>({ type: 'frontend/get_system_data', key: PLANS_KEY }))?.value);

/** The arranged floors; null when Home Assistant cannot keep them (older than 2025.12) or the read failed. */
export const readPlans = (hass: Hass): Promise<Plans | null> => read(hass).catch(() => null);

/** Saves one floor, or with null gives it back to the automatic layout. The others are read again first: they may have changed on another screen. */
export async function savePlan(hass: Hass, floor: string, plan: Plan | null): Promise<Plans> {
  const was = await read(hass), value = { ...was };
  if (plan) value[floor] = plan; else delete value[floor];
  await hass.callWS({ type: 'frontend/set_system_data', key: PLANS_KEY, value });
  const ids = (p: Plans) => new Set(Object.values(p).flatMap((x) => (x.pic ? [x.pic.id] : []))), used = ids(value);
  await Promise.all([...ids(was)].filter((id) => !used.has(id)).map((id) => deletePicture(hass, id)));
  return value;
}

// ---- making a plan -------------------------------------------------------------------------------------------------
export function extent(p: Plan): Frame {
  const B = Object.values(p.rooms).map((r) => r.box);
  if (p.pic) B.push(p.pic.box);
  if (!B.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...B.map((b) => b[0])), y = Math.min(...B.map((b) => b[1]));
  return { x, y, w: Math.max(...B.map((b) => b[0] + b[2])) - x, h: Math.max(...B.map((b) => b[1] + b[3])) - y };
}

/** Where a new picture goes: around the middle of the rooms, and large enough to hold them. `ratio` is its width over its height. */
export function fitPicture(f: Frame, ratio: number): Rect {
  const w = Math.max(f.w, f.h * ratio), h = w / ratio;
  return [f.x + (f.w - w) / 2, f.y + (f.h - h) / 2, w, h];
}

const GAP = 8;
const near = (v: number, g: number) => Math.round(v / g) * g;

/** The automatic layout as a plan. On the grid the gaps between the rooms close, so they stand wall to wall. */
export function fromLayout(L: Pick<RoomsLayout, 'boxes' | 'at' | 'kept'>, snap: boolean): Plan {
  const rooms: Plan['rooms'] = {};
  for (const [id, b] of L.boxes) {
    const at: PlanRoom['at'] = {};
    for (const d of L.kept.order[id] ?? []) { const p = L.at.get(d)!; at[d] = [in01((p.x - b.x) / b.w), in01((p.y - b.y) / b.h)]; }
    let box: Rect = [b.x, b.y, b.w, b.h];
    if (snap) { const x = near(b.x, GRID), y = near(b.y, GRID); box = [x, y, Math.max(MIN_W, near(b.x + b.w + GAP, GRID) - x), Math.max(MIN_H, near(b.y + b.h + GAP, GRID) - y)]; }
    rooms[id] = { box, at };
  }
  return { rooms };
}

/** n places in rows, for a room that has none yet. */
function rows(n: number, box: Rect): [number, number][] {
  const cols = Math.min(n, colsIn(box[2], 106)), r = Math.ceil(n / cols), top = HEAD / box[3];
  return Array.from({ length: n }, (_, i) => [((i % cols) + 0.5) / cols, top + ((1 - top) * (Math.floor(i / cols) + 0.4)) / r]);
}

/** The place in a room farthest from the devices that are there. */
function free(box: Rect, taken: [number, number][]): [number, number] {
  const nx = Math.max(1, Math.round(box[2] / 50)), ny = Math.max(1, Math.round((box[3] - HEAD) / 25)), top = HEAD / box[3];
  let best: [number, number] = [0.5, 0.5], most = -1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p: [number, number] = [(i + 0.5) / nx, top + ((1 - top) * (j + 0.5)) / ny];
    const d = Math.min(...taken.map((q) => Math.hypot(((p[0] - q[0]) * box[2]) / 106, ((p[1] - q[1]) * box[3]) / 52)));
    if (d > most + 1e-9) { most = d; best = p; }
  }
  return best;
}

/** The plan with a place for every room and device given: new rooms below the others, new devices where there is space. */
export function complete(plan: Plan, rooms: RoomIn[]): Plan {
  const out: Plan['rooms'] = { ...plan.rooms };
  const e = Object.keys(out).length ? extent(plan) : { x: 0, y: 0, w: 900, h: 0 };
  const wide = Math.max(e.w, 240);
  let x = e.x, y = e.y + e.h, deep = 0;
  for (const r of rooms) {
    let room = out[r.id];
    if (!room) {
      const n = Math.max(1, r.ids.length), cols = Math.min(n, colsIn(wide, 120)), w = Math.ceil((cols * 120) / GRID) * GRID, h = Math.ceil((HEAD + Math.ceil(n / cols) * 60) / GRID) * GRID;
      if (x > e.x && x + w > e.x + wide) { x = e.x; y += deep; deep = 0; }
      room = { box: [x, y, w, h], at: {} };
      x += w; deep = Math.max(deep, h);
    }
    const miss = r.ids.filter((d) => !room.at[d]);
    if (miss.length || room !== out[r.id]) {
      const at = { ...room.at };
      if (!Object.keys(at).length) rows(miss.length, room.box).forEach((p, i) => (at[miss[i]] = p));
      else for (const d of miss) at[d] = free(room.box, Object.values(at));
      room = { box: room.box, at };
    }
    out[r.id] = room;
  }
  return { ...plan, rooms: out };
}

/** Of a completed plan: what was shown, and what was saved before. */
export function only(plan: Plan, shown: RoomIn[], saved?: Plan): Plan {
  const seen = new Map(shown.map((r) => [r.id, new Set(r.ids)]));
  const rooms: Plan['rooms'] = {};
  for (const [id, r] of Object.entries(plan.rooms)) {
    const had = saved?.rooms[id], see = seen.get(id);
    if (had || see) rooms[id] = { box: r.box, at: Object.fromEntries(Object.entries(r.at).filter(([d]) => see?.has(d) || had?.at[d])) };
  }
  return { ...plan, rooms };
}

/** As it is saved: from 0, 0 and rounded, without the rooms that are gone. */
export function tidy(plan: Plan, room: ((id: string) => boolean) | null): Plan {
  const kept = Object.entries(plan.rooms).filter(([id]) => !room || room(id));
  const e = extent({ ...plan, rooms: Object.fromEntries(kept) }), r1 = (v: number) => Math.round(v * 10) / 10, r3 = (v: number) => Math.round(v * 1000) / 1000;
  const box = (b: Rect): Rect => [r1(b[0] - e.x), r1(b[1] - e.y), r1(b[2]), r1(b[3])];
  return { ...(plan.pic && { pic: { ...plan.pic, box: box(plan.pic.box) } }), rooms: Object.fromEntries(kept.map(([id, r]) => [id, {
    box: box(r.box),
    at: Object.fromEntries(Object.entries(r.at).map(([d, p]) => [d, [r3(p[0]), r3(p[1])] as [number, number]])),
  }])) };
}

// ---- drawing -------------------------------------------------------------------------------------------------------
/** The scale at which this much fits. Never so small that the names run together: then it is larger than the card, and scrolls. */
export function scaleFor(f: Frame, W: number, H: number, phone: boolean): number {
  const w = W / f.w;
  return Math.min(1.5, Math.max(phone ? 0.6 : 0.45, Math.min(w, 0.75), Math.min(w, H / f.h)));
}

/** Keeps a dot, its name and the name of the room apart from the walls. */
const within = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/** `shown` are the devices to draw; `all` those of every network, so that a device has the same place whichever networks are shown. */
export function place(plan: Plan, shown: RoomIn[], all: RoomIn[], frame: Frame | undefined, W: number, H: number, phone: boolean): Placed {
  const full = complete(plan, all).rooms, see = new Map(shown.map((r) => [r.id, r.ids])), known = new Set(all.map((r) => r.id));
  const draw = Object.entries(full).filter(([id]) => see.has(id) || (plan.rooms[id] && known.has(id)));
  const f = frame ?? extent({ ...plan, rooms: Object.fromEntries(draw) });
  const s = scaleFor(f, W, H, phone);
  const boxes: Placed['boxes'] = new Map(), at: Points = new Map(), order: Placed['order'] = new Map();
  // Larger rooms first, so that a room standing in another is drawn on top of it.
  for (const [id, r] of draw.sort((a, b) => b[1].box[2] * b[1].box[3] - a[1].box[2] * a[1].box[3] || (a[0] < b[0] ? -1 : 1))) {
    const b = { x: (r.box[0] - f.x) * s, y: (r.box[1] - f.y) * s, w: r.box[2] * s, h: r.box[3] * s, cell: r.box[2] * s };
    boxes.set(id, b);
    const ids = see.get(id) ?? [];
    for (const d of ids) at.set(d, { x: within(b.x + r.at[d][0] * b.w, b.x + 14, b.x + b.w - 14), y: within(b.y + r.at[d][1] * b.h, b.y + HEAD + 6, b.y + b.h - 24) });
    order.set(id, [...ids].sort((p, q) => at.get(p)!.y - at.get(q)!.y || at.get(p)!.x - at.get(q)!.x));
  }
  return { boxes, at, order, width: f.w * s, height: f.h * s, s, frame: f, ...(plan.pic && { pic: { x: (plan.pic.box[0] - f.x) * s, y: (plan.pic.box[1] - f.y) * s, w: plan.pic.box[2] * s, h: plan.pic.box[3] * s } }) };
}

// ---- edits ---------------------------------------------------------------------------------------------------------
const setBox = (p: Plan, id: string, box: Rect): Plan => ({ ...p, rooms: { ...p.rooms, [id]: { ...p.rooms[id], box } } });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function moveRoom(p: Plan, id: string, dx: number, dy: number, snap: boolean, f: Frame): Plan {
  const [x, y, w, h] = p.rooms[id].box, to = (v: number) => (snap ? near(v, GRID) : v);
  return setBox(p, id, [clamp(to(x + dx), f.x, Math.max(f.x, f.x + f.w - w)), clamp(to(y + dy), f.y, Math.max(f.y, f.y + f.h - h)), w, h]);
}

/** `side` is one or two of n, s, e, w: the sides that move. */
export function sizeRoom(p: Plan, id: string, side: string, dx: number, dy: number, snap: boolean, f: Frame): Plan {
  const [x, y, w, h] = p.rooms[id].box, to = (v: number) => (snap ? near(v, GRID) : v);
  let l = x, t = y, r = x + w, b = y + h;
  if (side.includes('w')) l = clamp(to(l + dx), f.x, r - MIN_W);
  if (side.includes('e')) r = clamp(to(r + dx), l + MIN_W, f.x + f.w);
  if (side.includes('n')) t = clamp(to(t + dy), f.y, b - MIN_H);
  if (side.includes('s')) b = clamp(to(b + dy), t + MIN_H, f.y + f.h);
  return setBox(p, id, [l, t, r - l, b - t]);
}

/** x, y: where on the floor. A device stays in its room: that is its area in Home Assistant. */
export function moveDevice(p: Plan, room: string, id: string, x: number, y: number, snap: boolean): Plan {
  const r = p.rooms[room], [bx, by, w, h] = r.box, to = (v: number) => (snap ? near(v, GRID / 2) : v);
  return { ...p, rooms: { ...p.rooms, [room]: { ...r, at: { ...r.at, [id]: [in01((to(x) - bx) / w), in01((to(y) - by) / h)] } } } };
}
