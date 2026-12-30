// 1.14: where rooms and devices go in the Rooms view.
import { describe, expect, it } from 'vitest';
import { clearRooms, layoutRooms, roomsFor, type RoomIn, type RoomsLayout } from '../../src/views/rooms-layout';
import { memStorage } from './mini';

const CELL = { cw: 106, ch: 52 };
const rng = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
/** A floor of `r` rooms and `n` devices; most uplinks stay near. */
function floor(seed: number, r: number, n: number) {
  const f = rng(seed);
  const rooms: RoomIn[] = Array.from({ length: r }, (_, i) => ({ id: `r${i}`, ids: [] }));
  const links: [string, string][] = [];
  for (let i = 0; i < n; i++) {
    rooms[i < r ? i : Math.floor(f() ** 2 * r)].ids.push(`d${i}`);
    if (i && f() < 0.8) links.push([`d${i}`, `d${Math.floor(f() ** 2 * i)}`]);
  }
  return { rooms, links };
}
const apart = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
function sound(rooms: RoomIn[], L: RoomsLayout, W: number, cell = CELL) {
  const B = rooms.map((r) => ({ r, b: L.boxes.get(r.id)! }));
  for (const { r, b } of B) {
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(W + 0.01);
    expect(b.y + b.h).toBeLessThanOrEqual(L.height + 0.01);
    for (const id of r.ids) { // in its room, with the name below it
      const p = L.at.get(id)!;
      expect(p.x).toBeGreaterThan(b.x + 10); expect(p.x).toBeLessThan(b.x + b.w - 10);
      expect(p.y).toBeGreaterThan(b.y + 24); expect(p.y).toBeLessThan(b.y + b.h - 18);
    }
  }
  B.forEach((p, i) => B.slice(i + 1).forEach((q) => expect(apart(p.b, q.b)).toBe(true)));
  const P = [...L.at.values()];
  P.forEach((p, i) => P.slice(i + 1).forEach((q) => expect(Math.abs(p.x - q.x) >= cell.cw - 6 || Math.abs(p.y - q.y) >= 24).toBe(true)));
}

describe('layoutRooms', () => {
  it('keeps every device in its room, and rooms and names apart, whatever the size', () => {
    for (const [seed, r, n, W, H] of [[1, 7, 24, 924, 640], [2, 10, 30, 924, 640], [3, 10, 30, 358, 560], [4, 1, 1, 924, 640], [5, 30, 300, 924, 640], [6, 3, 60, 358, 500], [7, 12, 12, 320, 420], [8, 5, 9, 1800, 900]]) {
      const { rooms, links } = floor(seed, r, n), cell = W < 600 ? { cw: 100, ch: 50 } : CELL;
      sound(rooms, layoutRooms(rooms, links, W, H, cell), W, cell);
    }
  });

  it('fits the height when there is room, and grows past it when there is not', () => {
    const a = floor(1, 7, 24), b = floor(5, 30, 300);
    expect(layoutRooms(a.rooms, a.links, 924, 640, CELL).height).toBeLessThanOrEqual(640);
    expect(layoutRooms(b.rooms, b.links, 924, 640, CELL).height).toBeGreaterThan(640);
  });

  it('is the same every time', () => {
    const { rooms, links } = floor(2, 10, 30);
    expect(layoutRooms(rooms, links, 924, 640, CELL)).toEqual(layoutRooms(rooms, links, 924, 640, CELL));
  });

  it('puts linked rooms and devices closer than a plain list would', () => {
    const { rooms, links } = floor(2, 10, 30);
    const long = (L: RoomsLayout) => links.reduce((s, [a, b]) => s + Math.hypot(L.at.get(a)!.x - L.at.get(b)!.x, L.at.get(a)!.y - L.at.get(b)!.y), 0);
    expect(long(layoutRooms(rooms, links, 924, 640, CELL))).toBeLessThan(0.8 * long(layoutRooms(rooms, [], 924, 640, CELL)));
  });

  it('makes rooms, not strips: none is much taller than wide when the floor fits', () => {
    for (const seed of [1, 2, 9, 10, 11]) for (const [r, n] of [[7, 24], [10, 30], [6, 12]]) {
      const { rooms, links } = floor(seed, r, n), L = layoutRooms(rooms, links, 896, 640, CELL);
      for (const b of L.boxes.values()) expect(b.h / b.w, `${seed} ${r}`).toBeLessThan(2.6);
      const wide = rooms.filter((r) => r.ids.length === 1 && L.boxes.get(r.id)!.w > 700).length;
      expect(wide).toBe(0);
    }
  });

  it('leaves room for the floor marker to the right of every device', () => {
    const { rooms, links } = floor(2, 10, 30), L = layoutRooms(rooms, links, 896, 640, CELL);
    for (const r of rooms) for (const id of r.ids) { const b = L.boxes.get(r.id)!; expect(b.x + b.w - L.at.get(id)!.x).toBeGreaterThanOrEqual(63.9); }
  });

  it('has nothing to draw without rooms', () => {
    expect(layoutRooms([], [], 924, 640, CELL).at.size).toBe(0);
  });
});

describe('kept rooms', () => {
  const { rooms, links } = floor(1, 7, 24);
  const at = (L: RoomsLayout) => Object.fromEntries(L.at);

  it('a changed uplink does not move anything, also after the page is loaded again', () => {
    const s = memStorage();
    const first = roomsFor('zigbee|f1', rooms, links, 924, 640, CELL, undefined, s);
    clearCache();
    expect(at(roomsFor('zigbee|f1', rooms, links.slice(5), 924, 640, CELL, undefined, s))).toEqual(at(first));
    function clearCache() { roomsFor('x', [], [], 924, 640, CELL, undefined, memStorage()); }
  });

  it('a new device joins its room; the other rooms keep their order', () => {
    const s = memStorage();
    const first = roomsFor('zigbee|f1', rooms, links, 924, 640, CELL, undefined, s);
    const more = rooms.map((r, i) => (i === 3 ? { ...r, ids: [...r.ids, 'new'] } : r));
    const next = roomsFor('zigbee|f1', more, links, 924, 640, CELL, undefined, s);
    sound(more, next, 924);
    expect(next.kept.rows).toEqual(first.kept.rows);
  });

  it('a new room or a removed one starts again, and a broken store is ignored', () => {
    const s = memStorage();
    roomsFor('zigbee|f1', rooms, links, 924, 640, CELL, undefined, s);
    sound(rooms.slice(1), roomsFor('zigbee|f1', rooms.slice(1), links, 924, 640, CELL, undefined, s), 924);
    for (const bad of ['{', '[]', '{"zigbee|f1|10|5":{"rows":7}}', '{"zigbee|f1|10|5":{"rows":[["r0","r0"]],"order":null}}']) {
      const b = { ...memStorage(), getItem: () => bad };
      sound(rooms, roomsFor('zigbee|f1', rooms, links, 924, 640, CELL, undefined, b), 924);
    }
  });

  it('Rearrange forgets them', () => {
    const s = memStorage();
    roomsFor('zigbee|f1', rooms, links, 924, 640, CELL, undefined, s);
    expect([...s.raw.values()].join()).toContain('r1');
    clearRooms(s);
    expect([...s.raw.values()].join()).not.toContain('r1');
  });
});
