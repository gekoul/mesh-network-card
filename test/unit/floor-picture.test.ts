import { describe, expect, it } from 'vitest';
import { canKeep, onLightPaper, pictureUrl, uploadPicture } from '../../src/views/floor-picture';
import { extent, fitPicture, moveDevice, moveRoom, only, parsePlans, place, PLANS_KEY, savePlan, sizeRoom, tidy, type Plan } from '../../src/views/rooms-plan';

const ID = 'a'.repeat(32), ID2 = 'b'.repeat(32), F = { x: 0, y: 0, w: 1000, h: 1000 };
const pic = { id: ID, box: [-50, -20, 600, 400] as [number, number, number, number], show: 0.6, tint: true, light: true };
const plan = (): Plan => ({ rooms: { a: { box: [0, 0, 300, 200], at: { d: [0.5, 0.5] } } }, pic });
const px = (...c: number[][]) => c.flat();

describe('the picture behind a floor', () => {
  it('takes only well-formed ones from the store, and never an address', () => {
    const parse = (p: unknown) => parsePlans({ f: { ...plan(), pic: p } }).f.pic;
    expect(parse(pic)).toEqual(pic);
    for (const id of ['https://evil.example/x.png', '../secret', 'blob:x', 5, '', null]) expect(parse({ ...pic, id })).toBeUndefined();
    expect(parse({ ...pic, box: [0, 0, 0, 5] })).toBeUndefined();
    expect(parse({ ...pic, show: 9, tint: 'x', light: 0 })).toEqual({ ...pic, show: 1, tint: true, light: true });
    expect(parse({ ...pic, show: 'x', tint: false, light: false })).toEqual({ ...pic, tint: false, light: false });
  });
  it('is part of the floor, and stays through every edit', () => {
    expect(extent(plan())).toEqual({ x: -50, y: -20, w: 600, h: 400 });
    for (const p of [moveRoom(plan(), 'a', 20, 0, true, F), sizeRoom(plan(), 'a', 'e', 20, 0, true, F), moveDevice(plan(), 'a', 'd', 1, 1, true), only(plan(), [{ id: 'a', ids: ['d'] }], plan())]) expect(p.pic).toBe(pic);
    const t = tidy(plan(), null);
    expect(t.pic!.box).toEqual([0, 0, 600, 400]); expect(t.rooms.a.box).toEqual([50, 20, 300, 200]);
  });
  it('is drawn at the scale of the rooms', () => {
    const L = place(plan(), [{ id: 'a', ids: ['d'] }], [{ id: 'a', ids: ['d'] }], undefined, 600, 400, false);
    expect(L.pic).toEqual({ x: 0, y: 0, w: 600, h: 400 }); expect(L.boxes.get('a')).toMatchObject({ x: 50, y: 20 });
  });
  it('starts large enough to hold the rooms, around their middle', () => {
    expect(fitPicture({ x: 0, y: 0, w: 400, h: 200 }, 1)).toEqual([0, -100, 400, 400]);
    expect(fitPicture({ x: 0, y: 0, w: 200, h: 200 }, 2)).toEqual([-100, 0, 400, 200]);
  });
  it('is deleted from Home Assistant once no floor uses it', async () => {
    const calls: any[] = [], store: any = { [PLANS_KEY]: { f: plan(), g: { ...plan(), pic: { ...pic, id: ID2 } }, h: { ...plan(), pic: { ...pic, id: ID2 } } } };
    const hass: any = { callWS: async (m: any) => { calls.push(m); if (m.type.endsWith('get_system_data')) return { value: store[m.key] }; if (m.type.endsWith('set_system_data')) store[m.key] = m.value; if (m.type === 'image/delete') throw new Error('gone'); return null; } };
    const gone = () => calls.filter((m) => m.type === 'image/delete').map((m) => m.image_id);
    await savePlan(hass, 'f', plan()); expect(gone()).toEqual([]);
    await savePlan(hass, 'g', null); expect(gone()).toEqual([]);
    await savePlan(hass, 'h', { rooms: plan().rooms }); expect(gone()).toEqual([ID2]);
    await savePlan(hass, 'f', null); expect(gone()).toEqual([ID2, ID]);
  });
  it('keeps the old picture when saving fails', async () => {
    const calls: string[] = [];
    await expect(savePlan({ callWS: async (m: any) => { calls.push(m.type); if (m.type.endsWith('get_system_data')) return { value: { f: plan() } }; throw new Error('full'); } } as any, 'f', null)).rejects.toThrow('full');
    expect(calls).not.toContain('image/delete');
  });
  it('tells dark lines on light paper from light lines on dark', () => {
    const W = [255, 255, 255, 255], B = [0, 0, 0, 255], none = [0, 0, 0, 0];
    expect(onLightPaper(px(W, W, W, B))).toBe(true); expect(onLightPaper(px(B, B, B, W))).toBe(false);
    expect(onLightPaper(px(none, none, none, B))).toBe(true); expect(onLightPaper(px(none, none, none, W))).toBe(false);
    expect(onLightPaper(px(none))).toBe(true);
  });
  it('needs the picture store of Home Assistant', () => {
    const f = async () => new Response();
    expect(canKeep({ config: { components: ['image_upload'] }, fetchWithAuth: f } as any)).toBe(true);
    expect(canKeep({ config: { components: ['image_upload'] } } as any)).toBe(false); expect(canKeep({ config: {}, fetchWithAuth: f } as any)).toBe(false);
  });
  it('has an address in Home Assistant, or in the browser until it is saved', () => {
    expect(pictureUrl(undefined, ID)).toBe(`/api/image/serve/${ID}/original`); expect(pictureUrl(undefined, 'blob:http://x/1')).toBe('blob:http://x/1');
    expect(pictureUrl({ hassUrl: (p?: string) => 'https://ha' + p } as any, ID)).toBe(`https://ha/api/image/serve/${ID}/original`);
  });
  it('says so when Home Assistant refuses it', async () => {
    const hass = (r: Response) => ({ fetchWithAuth: async () => r }) as any, b = new Blob(['x'], { type: 'image/png' });
    await expect(uploadPicture(hass(new Response('', { status: 413 })), b)).rejects.toThrow('413');
    expect(await uploadPicture(hass(new Response(JSON.stringify({ id: ID }))), b)).toBe(ID);
  });
});
