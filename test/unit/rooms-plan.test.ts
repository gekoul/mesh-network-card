// 1.15: a floor arranged by hand: what is kept in Home Assistant, how it is drawn at any size, and the edits.
import { describe, expect, it } from 'vitest';
import { layoutRooms, type RoomIn } from '../../src/views/rooms-layout';
import { complete, extent, fromLayout, moveDevice, moveRoom, only, parsePlans, place, PLANS_KEY, readPlans, savePlan, sizeRoom, tidy, type Plan } from '../../src/views/rooms-plan';

const R = (id: string, ...ids: string[]): RoomIn => ({ id, ids });
const plan = (): Plan => ({ rooms: {
  a: { box: [0, 0, 400, 300], at: { d1: [0.25, 0.5], d2: [0.75, 0.5] } },
  b: { box: [400, 0, 200, 300], at: { d3: [0.5, 0.5] } },
} });
const FRAME = { x: -40, y: -40, w: 680, h: 380 };
const hassWith = (value: unknown, o: { read?: boolean; write?: boolean } = {}) => {
  const store: Record<string, unknown> = { [PLANS_KEY]: value };
  return { store, callWS: async (m: any) => {
    if (m.type === 'frontend/get_system_data') { if (o.read === false) throw new Error('no'); return { value: store[m.key] ?? null }; }
    if (o.write === false) throw new Error('full');
    store[m.key] = m.value; return null;
  } } as any;
};

describe('what is kept in Home Assistant', () => {
  it('takes only well-formed floors, rooms and places', () => {
    expect(parsePlans(null)).toEqual({});
    expect(parsePlans([1])).toEqual({});
    expect(parsePlans({ f: 3, g: { rooms: [] }, h: { rooms: { a: { box: [0, 0, 'x', 5] }, b: { box: [0, 0, 0, 9], at: {} }, c: { box: [1, 2, 300, 200], at: { d: [0.5, 9], e: ['a', 1], f: null } }, d: { box: [0, 0, 1e9, 10] } } } }))
      .toEqual({ h: { rooms: { c: { box: [1, 2, 300, 200], at: { d: [0.5, 1] } } } } });
  });
  it('is null where Home Assistant cannot keep it', async () => {
    expect(await readPlans(hassWith(null, { read: false }))).toBeNull();
    expect(await readPlans(hassWith(null))).toEqual({});
  });
  it('saving one floor leaves the others as they are now, not as they were when the card loaded', async () => {
    const h = hassWith({ other: plan() });
    expect(Object.keys(await savePlan(h, 'mine', plan())).sort()).toEqual(['mine', 'other']);
    expect(Object.keys(await savePlan(h, 'mine', null))).toEqual(['other']);
    expect(Object.keys(h.store[PLANS_KEY] as object)).toEqual(['other']);
  });
  it('does not write when the other floors cannot be read, and reports a failed write', async () => {
    const h = hassWith({ other: plan() }, { read: false });
    await expect(savePlan(h, 'mine', plan())).rejects.toThrow();
    expect(Object.keys(h.store[PLANS_KEY] as object)).toEqual(['other']);
    await expect(savePlan(hassWith(null, { write: false }), 'mine', plan())).rejects.toThrow('full');
  });
});

describe('starting from the automatic layout', () => {
  const rooms = [R('a', 'd1', 'd2', 'd3', 'd4'), R('b', 'd5', 'd6'), R('c', 'd7'), R('d', 'd8', 'd9')];
  const L = layoutRooms(rooms, [['d1', 'd5'], ['d7', 'd8']], 924, 640, { cw: 106, ch: 52 });
  it('nothing moves without the grid', () => {
    const p = place(fromLayout(L, false), rooms, rooms, { x: 0, y: 0, w: 924, h: L.height }, 924, L.height, false);
    for (const [id, b] of L.boxes) { const q = p.boxes.get(id)!; expect(q.x).toBeCloseTo(b.x, 0); expect(q.y).toBeCloseTo(b.y, 0); }
    for (const [id, a] of L.at) { expect(p.at.get(id)!.x).toBeCloseTo(a.x, 0); expect(p.at.get(id)!.y).toBeCloseTo(a.y, 0); }
  });
  it('on the grid the rooms stand wall to wall and do not overlap', () => {
    const B = Object.values(fromLayout(L, true).rooms).map((r) => r.box);
    for (const b of B) for (const n of b) expect(n % 20).toBe(0);
    B.forEach((p, i) => B.slice(i + 1).forEach((q) => expect(p[0] + p[2] <= q[0] || q[0] + q[2] <= p[0] || p[1] + p[3] <= q[1] || q[1] + q[3] <= p[1]).toBe(true)));
    // Rooms of one row touch.
    for (const row of L.kept.rows) row.slice(1).forEach((id, i) => { const p = fromLayout(L, true).rooms; expect(p[id].box[0]).toBe(p[row[i]].box[0] + p[row[i]].box[2]); });
  });
});

describe('devices and rooms that are not in the saved layout', () => {
  it('a new device goes to a free place in its room; the others stay', () => {
    const p = complete(plan(), [R('a', 'd1', 'd2', 'new'), R('b', 'd3')]);
    expect(p.rooms.a.at.d1).toEqual([0.25, 0.5]);
    const [x, y] = p.rooms.a.at.new;
    for (const [ox, oy] of [[0.25, 0.5], [0.75, 0.5]]) expect(Math.hypot((x - ox) * 400, (y - oy) * 300)).toBeGreaterThan(60);
    expect(complete(plan(), [R('a', 'd1', 'd2', 'new'), R('b', 'd3')])).toEqual(p);
  });
  it('a new room goes below the others, with its devices apart', () => {
    const p = complete(plan(), [R('a', 'd1', 'd2'), R('b', 'd3'), R('c', 'n1', 'n2', 'n3'), R('e', 'n4')]);
    expect(p.rooms.c.box[1]).toBeGreaterThanOrEqual(300);
    const [c, e] = [p.rooms.c.box, p.rooms.e.box];
    expect(c[0] + c[2] <= e[0] || c[1] + c[3] <= e[1]).toBe(true);
    expect(new Set(['n1', 'n2', 'n3'].map((d) => p.rooms.c.at[d].join())).size).toBe(3);
  });
  it('a device that moved to another room gets a place there', () => {
    const p = complete(plan(), [R('a', 'd1'), R('b', 'd3', 'd2')]);
    expect(p.rooms.b.at.d2).toBeDefined();
  });
  it('drawing: empty saved rooms stay, unsaved rooms without devices of the networks shown do not appear', () => {
    const p = place(plan(), [R('a', 'd1')], [R('a', 'd1', 'd2'), R('b', 'd3'), R('t', 't1')], undefined, 924, 640, false);
    expect([...p.boxes.keys()].sort()).toEqual(['a', 'b']);
    expect([...p.at.keys()]).toEqual(['d1']);
  });
  it('a saved room whose area is gone is not drawn', () => {
    expect([...place(plan(), [R('a', 'd1')], [R('a', 'd1')], undefined, 924, 640, false).boxes.keys()]).toEqual(['a']);
  });
});

describe('drawing at any size', () => {
  const rooms = [R('a', 'd1', 'd2'), R('b', 'd3')];
  it('keeps the shape: the same picture, larger or smaller', () => {
    for (const [W, H] of [[924, 640], [1600, 900], [500, 700]]) {
      const p = place(plan(), rooms, rooms, undefined, W, H, false), a = p.boxes.get('a')!, b = p.boxes.get('b')!;
      expect(p.width).toBeLessThanOrEqual(W + 0.5);
      expect(a.w / b.w).toBeCloseTo(2, 2); expect(a.w / a.h).toBeCloseTo(400 / 300, 2);
      expect((p.at.get('d1')!.x - a.x) / a.w).toBeCloseTo(0.25, 2);
    }
  });
  it('is not squeezed on a phone: it gets wider than the screen instead', () => {
    const p = place({ rooms: { a: { box: [0, 0, 1000, 600], at: { d1: [0.5, 0.5] } } } }, [R('a', 'd1')], [R('a', 'd1')], undefined, 370, 600, true);
    expect(p.width).toBeGreaterThan(550);
  });
  it('a device in the corner of its room keeps its dot and name inside', () => {
    const p = place({ rooms: { a: { box: [0, 0, 400, 300], at: { d1: [0, 0], d2: [1, 1] } } } }, [R('a', 'd1', 'd2')], [R('a', 'd1', 'd2')], undefined, 400, 300, false), b = p.boxes.get('a')!;
    expect(p.at.get('d1')!.y - b.y).toBeGreaterThan(25);
    expect(b.y + b.h - p.at.get('d2')!.y).toBeGreaterThan(18);
    expect(p.at.get('d1')!.x).toBeGreaterThan(b.x + 8); expect(p.at.get('d2')!.x).toBeLessThan(b.x + b.w - 8);
  });
});

describe('edits', () => {
  it('move a room: its devices go with it, it lands on the grid and stays on the sheet', () => {
    const p = moveRoom(plan(), 'b', 33, 11, true, FRAME);
    expect(p.rooms.b.box).toEqual([440, 20, 200, 300]);
    expect(p.rooms.b.at).toEqual(plan().rooms.b.at);
    expect(moveRoom(plan(), 'b', 33, 11, false, FRAME).rooms.b.box).toEqual([433, 11, 200, 300]);
    expect(moveRoom(plan(), 'a', -999, 999, true, FRAME).rooms.a.box).toEqual([-40, 40, 400, 300]);
  });
  it('resize from any side: the opposite side stays, and a room never gets too small', () => {
    expect(sizeRoom(plan(), 'a', 'e', -101, 50, true, FRAME).rooms.a.box).toEqual([0, 0, 300, 300]);
    expect(sizeRoom(plan(), 'a', 'nw', 40, 60, true, FRAME).rooms.a.box).toEqual([40, 60, 360, 240]);
    const small = sizeRoom(plan(), 'a', 'nw', 999, 999, true, FRAME).rooms.a.box;
    expect(small[0] + small[2]).toBe(400); expect(small[1] + small[3]).toBe(300);
    expect(small[2]).toBeGreaterThanOrEqual(80); expect(small[3]).toBeGreaterThanOrEqual(60);
    expect(sizeRoom(plan(), 'b', 'se', 999, 999, true, FRAME).rooms.b.box).toEqual([400, 0, 240, 340]);
  });
  it('move a device: only within its room', () => {
    expect(moveDevice(plan(), 'a', 'd1', 204, 97, true).rooms.a.at.d1).toEqual([0.5, 100 / 300]);
    expect(moveDevice(plan(), 'a', 'd1', 900, -50, false).rooms.a.at.d1).toEqual([1, 0]);
  });
  it('edits leave the plan they started from alone', () => {
    const p = plan(), was = JSON.stringify(p);
    moveRoom(p, 'a', 20, 20, true, FRAME); sizeRoom(p, 'a', 'se', 20, 20, true, FRAME); moveDevice(p, 'a', 'd1', 1, 1, true); complete(p, [R('a', 'x'), R('z', 'y')]);
    expect(JSON.stringify(p)).toBe(was);
  });
});

describe('what is saved', () => {
  it('starts at 0, 0 and is rounded', () => {
    const p = tidy(moveRoom(moveRoom(plan(), 'a', -20, -40, true, FRAME), 'b', -20.04, -40, false, FRAME), null);
    expect(extent(p)).toMatchObject({ x: 0, y: 0 });
    expect(p.rooms.b.box[0]).toBe(400);
  });
  it('leaves out rooms that are gone, and starts from what is left', () => {
    expect(tidy(plan(), (id) => id === 'b').rooms).toEqual({ b: { box: [0, 0, 200, 300], at: { d3: [0.5, 0.5] } } });
    expect(Object.keys(tidy(plan(), null).rooms)).toEqual(['a', 'b']);
  });
  it('only what was shown or already saved, not the places the card picked for other networks', () => {
    const p = complete(plan(), [R('a', 'd1', 'd2', 't1', 'z1'), R('b', 'd3'), R('t', 't2')]);
    const q = only(p, [R('a', 'd1', 'z1')], plan());
    expect(Object.keys(q.rooms).sort()).toEqual(['a', 'b']);
    expect(Object.keys(q.rooms.a.at).sort()).toEqual(['d1', 'd2', 'z1']);
  });
});
