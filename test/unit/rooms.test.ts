// 1.14: what the Rooms view says about floors and rooms.
import { describe, expect, it } from 'vitest';
import type { FloorRef } from '../../src/model';
import { floorOfArea, floorOfDevice, floorTabs, roomsOf, shortFloors, uplinksOf } from '../../src/views/rooms';
import { cfg } from '../helpers';
import { mini } from './mini';

const t = ((k: string) => k) as never;
const UP: FloorRef = { id: 'up', name: 'Level 1', level: 1, colorIndex: 0 }, DOWN: FloorRef = { id: 'down', name: 'Level 0', level: 0, colorIndex: 1 };
function house() {
  const v = mini('zigbee', [
    { id: 'C', role: 'root' }, { id: 'A', role: 'router', parent: 'C', raw: 200 }, { id: 'B', role: 'router', parent: 'A', raw: 40 },
    { id: 'E', role: 'end', parent: 'B', raw: 180 }, { id: 'X', role: 'end', parent: 'B', raw: 30, available: false }, { id: 'N', role: 'end', parent: 'A', raw: 100 },
  ]);
  const put = (id: string, floor?: FloorRef, area?: string) => Object.assign(v.g.nodes.get(id)!, { floor, area: area && { id: area, name: area } });
  put('C', DOWN, 'hall'); put('A', DOWN, 'kitchen'); put('B', UP, 'bed'); put('E', UP, 'bath'); put('X', UP, 'bed'); put('N');
  return v;
}

describe('rooms view data', () => {
  it('floors top first, then the devices without a floor', () => {
    expect(floorTabs([house()], t).map((f) => f.id)).toEqual(['up', 'down', '']);
    expect(floorTabs([mini('zigbee', [{ id: 'C', role: 'root' }])], t).map((f) => f.id)).toEqual(['']);
  });
  it('rooms by name with weak and offline counted apart, and a box for devices without an area', () => {
    const v = house();
    expect(roomsOf([v], 'up', { cfg, t }).map((r) => [r.name, r.devices.map((d) => d.id), r.weak, r.offline])).toEqual([['bath', ['E'], 0, 0], ['bed', ['B', 'X'], 1, 1]]);
    expect(roomsOf([v], '', { cfg, t }).map((r) => [r.id, r.name])).toEqual([['', 'no_area']]);
    v.g.nodes.get('E')!.area = undefined;
    expect(roomsOf([v], 'up', { cfg, t }).map((r) => r.id)).toEqual(['bed', '']);
  });
  it('uplinks within the floor and to the others', () => {
    const u = uplinksOf([house()], 'up');
    expect([u.within, [...u.away]]).toEqual([2, [['down', 1]]]);
  });
  it('finds the floor of a device and of an area', () => {
    expect([floorOfDevice([house()], 'E'), floorOfDevice([house()], 'N'), floorOfDevice([house()], '?')]).toEqual(['up', '', undefined]);
    expect([floorOfArea([house()], 'kitchen'), floorOfArea([house()], '?')]).toEqual(['down', undefined]);
  });
  it('short floor names, never two the same', () => {
    const s = (...names: string[]) => [...shortFloors(names.map((name, i) => ({ id: String(i), name }))).values()];
    expect(s('Level 1', 'Level 0', 'Level -1')).toEqual(['L1', 'L0', 'L−1']);
    expect(s('Attic', 'Ground floor', 'Basement')).toEqual(['Attic', 'Ground', 'Baseme…']);
    expect(s('Όροφος 1', 'Ισόγειο')).toEqual(['Ο1', 'Ισόγειο']);
    expect([...shortFloors([{ id: '', name: 'No floor' }]).values()]).toEqual(['?']);
    const two = s('Floor one', 'Floor two');
    expect(new Set(two).size).toBe(2);
  });
});
