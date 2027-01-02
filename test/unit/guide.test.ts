import { describe, expect, it } from 'vitest';
import { GUIDE_KEY, guideSteps, isSmall, parseGuide, progress, readGuide, saveGuide, type GuideSaved, type StepId } from '../../src/guide';
import type { MeshGraph, MeshLink, MeshNode, MeshRoute } from '../../src/model';
import { computeTopology } from '../../src/topology';
import type { NetView } from '../../src/views/common';
import { cfg } from '../helpers';

const FLOOR = { L0: { id: 'L0', name: 'Level 0', level: 0, colorIndex: 1 }, L1: { id: 'L1', name: 'Level 1', level: 1, colorIndex: 0 } };
type N = { id: string; role?: 'root' | 'router' | 'end'; on?: 'L0' | 'L1'; to?: string; raw?: number; up?: boolean; area?: string };

/** A small Zigbee network: each device with its parent and the link to it; `more` are links that are not a route. */
function net(list: N[], more: [string, string, number][] = [], channel: number | undefined = 15): NetView {
  const nodes = new Map<string, MeshNode>(), links: MeshLink[] = [], routes: MeshRoute[] = [], childOf: MeshGraph['childOf'] = new Map();
  for (const n of list) {
    const area = n.area ?? `room ${n.id}`;
    nodes.set(n.id, { id: n.id, protocol: 'zigbee', role: n.role ?? 'end', name: n.id, label: n.id, available: n.up ?? true, kind: 'end', hasNeighbourTable: true,
      ...(n.on && { floor: FLOOR[n.on], area: { id: area, name: area } }) } as MeshNode);
    if (!n.to) continue;
    links.push({ a: n.id, b: n.to, raw: n.raw ?? 200, quality: 'good', views: [] });
    if (n.role === 'router') routes.push({ from: n.id, nextHop: n.to, source: 'route-table' });
    else childOf.set(n.id, [{ parent: n.to, raw: n.raw ?? 200 }]);
  }
  for (const [a, b, raw] of more) links.push({ a, b, raw, quality: 'good', views: [] });
  const g: MeshGraph = { protocol: 'zigbee', rootIds: list.filter((n) => n.role === 'root').map((n) => n.id), nodes, links, routes, childOf, unknownNeighbours: 0, network: { channel }, fetchedAt: new Date(0), warnings: [] };
  return { net: 'zigbee', g, topo: computeTopology(g, cfg) };
}
const C: N = { id: 'C', role: 'root', on: 'L0' };
const run = (v: NetView, o: { saved?: Partial<GuideSaved>; wifi?: number[]; base?: 'none' | 'saved' | null } = {}) =>
  guideSteps(v, cfg, { saved: { on: true, ticked: [], skipped: [], ...o.saved }, wifi: (o.wifi ?? []).map((ch) => ({ ch })), baseline: o.base === undefined ? 'none' : o.base });
const at = (v: NetView, id: StepId, o = {}) => run(v, o).find((s) => s.id === id)!;

describe('starter guide: the steps (1.16)', () => {
  it('first day: only the coordinator is done, and nothing is called a problem', () => {
    const s = run(net([C]));
    expect(s.map((x) => x.id)).toEqual(['coord', 'place', 'channel', 'mains', 'floors', 'second', 'battery', 'poor', 'baseline']);
    expect(s.filter((x) => x.state === 'done').map((x) => x.id)).toEqual(['coord']);
    expect(s.filter((x) => x.state === 'problem')).toEqual([]);
    expect(progress(s).next?.id).toBe('place');
  });
  it('a coordinator that is offline is a problem', () => expect(at(net([{ ...C, up: false }]), 'coord').state).toBe('problem'));

  it('only two steps are the reader’s own to tick', () => expect(run(net([C])).filter((s) => s.yours).map((s) => s.id)).toEqual(['place', 'battery']));
  it('a tick counts for those two only: the card does not take its own checks from the store', () => {
    const s = run(net([C]), { saved: { ticked: ['place', 'battery', 'mains'] } });
    expect(s.filter((x) => x.state === 'done').map((x) => x.id)).toEqual(['coord', 'place', 'battery']);
  });

  describe('channel', () => {
    it('without known Wi-Fi channels it asks for them', () => expect(at(net([C]), 'channel')).toMatchObject({ state: 'todo', text: { key: 'gd_channel_ask' } }));
    it('clear of them: done', () => expect(at(net([C]), 'channel', { wifi: [1, 6] })).toMatchObject({ state: 'done', note: { key: 'gd_ch', params: { ch: 15 } } }));
    it('overlapping: a problem', () => expect(at(net([C]), 'channel', { wifi: [3] })).toMatchObject({ state: 'problem', text: { key: 'gd_channel_bad', params: { ch: 15, wifi: '3' } } }));
    it('an unknown Zigbee channel is not called clear', () => expect(at(net([C], [], null as never), 'channel', { wifi: [1] }).state).toBe('na'));
  });

  describe('mains-powered devices first', () => {
    it('one working router is enough: no number is asked for', () => expect(at(net([C, { id: 'R', role: 'router', on: 'L0', to: 'C' }]), 'mains')).toMatchObject({ state: 'done', note: { params: { n: 1 } } }));
    it('battery devices alone do not count, nor does an offline router', () => {
      expect(at(net([C, { id: 'E', on: 'L0', to: 'C' }]), 'mains').state).toBe('todo');
      expect(at(net([C, { id: 'R', role: 'router', on: 'L0', to: 'C', up: false }]), 'mains').state).toBe('todo');
    });
  });

  describe('floors', () => {
    const up = (raw: number, router = false): N[] => [C, { id: 'R', role: 'router', on: 'L0', to: 'C' }, { id: 'A', on: 'L1', to: 'R', raw, area: 'Hall' }, { id: 'B', on: 'L1', to: 'R', raw: 200, area: 'Study' },
      ...(router ? [{ id: 'R1', role: 'router' as const, on: 'L1' as const, to: 'R' }] : [])];
    it('a floor without a router is fine while its links are good', () => expect(at(net(up(200)), 'floors').state).toBe('done'));
    it('a poor link there makes it a problem, with the room', () =>
      expect(at(net(up(20)), 'floors')).toMatchObject({ state: 'problem', text: { params: { floor: 'Level 1', n: 1, area: 'Hall' } }, show: { kind: 'area', id: 'Hall', floor: 'L1' } }));
    it('a poor link on a floor that has a router is not this step’s business', () => expect(at(net(up(20, true)), 'floors').state).toBe('done'));
    it('the coordinator’s own floor has a routing device', () => expect(at(net([C, { id: 'A', on: 'L0', to: 'C', raw: 20 }, { id: 'B', on: 'L1', to: 'C' }]), 'floors').state).toBe('done'));
    it('a home with one floor, or none set: not counted', () => expect(at(net([C, { id: 'R', role: 'router', on: 'L0', to: 'C' }]), 'floors').state).toBe('na'));
  });

  describe('a second route', () => {
    const chain: N[] = [C, { id: 'R1', role: 'router', on: 'L0', to: 'C' }, { id: 'R2', role: 'router', on: 'L0', to: 'R1' }, { id: 'E', on: 'L0', to: 'R2' }];
    it('a router others depend on alone is a problem, and is named', () =>
      expect(at(net(chain), 'second')).toMatchObject({ state: 'problem', text: { params: { name: 'R1', n: 2 } }, show: { kind: 'router', id: 'R1' } }));
    it('another usable link solves it', () => expect(at(net(chain, [['R2', 'C', 120]]), 'second').state).toBe('done'));
    it('without routers it waits', () => expect(at(net([C]), 'second').state).toBe('todo'));
  });

  describe('poor links', () => {
    it('counts them', () => expect(at(net([C, { id: 'A', on: 'L0', to: 'C', raw: 20 }]), 'poor')).toMatchObject({ state: 'problem', note: { params: { n: 1 } }, show: { kind: 'weak' } }));
    it('no devices yet: waits', () => expect(at(net([C]), 'poor').state).toBe('todo'));
    it('none: done', () => expect(at(net([C, { id: 'A', on: 'L0', to: 'C' }]), 'poor').state).toBe('done'));
  });

  it('baseline: saved, not yet, or hidden', () => {
    expect([at(net([C]), 'baseline', { base: 'saved' }).state, at(net([C]), 'baseline').state, at(net([C]), 'baseline', { base: null }).state]).toEqual(['done', 'todo', 'na']);
  });

  it('skipped steps leave the count, a done one stays done', () => {
    const s = run(net([C]), { saved: { skipped: ['place', 'coord'] } });
    expect(s.slice(0, 2).map((x) => x.state)).toEqual(['done', 'skipped']);
    expect(progress(s)).toMatchObject({ done: 1, total: 7 }); // nine, less one skipped and the floors
  });
  it('the next step is the first open one, in order: what disturbs the network comes before its poor links', () => {
    const v = net([C, { id: 'A', role: 'router', on: 'L0', to: 'C', raw: 20 }]);
    expect(progress(run(v)).next?.id).toBe('place');
    expect(progress(run(v, { saved: { ticked: ['place', 'battery'] }, wifi: [1] })).next?.id).toBe('poor');
  });
  it('all in place: nothing next', () => {
    const s = run(net([C, { id: 'R', role: 'router', on: 'L0', to: 'C' }]), { saved: { ticked: ['place', 'battery'] }, wifi: [1], base: 'saved' });
    expect(progress(s)).toMatchObject({ done: 8, total: 8, next: undefined });
  });
});

describe('starter guide: when it opens by itself', () => {
  const many = (n: number) => net([C, ...Array.from({ length: n }, (_, i) => ({ id: `E${i}`, on: 'L0' as const, to: 'C' }))]);
  it('fewer than ten devices', () => expect([isSmall(many(0)), isSmall(many(9)), isSmall(many(10))]).toEqual([true, true, false]));
});

describe('starter guide: kept in Home Assistant', () => {
  const hass = (store: Record<string, unknown> = {}, fail = false) => ({ store, callWS: async (m: any) => {
    if (fail) throw new Error('unknown command');
    if (m.type === 'frontend/get_system_data') return { value: store[m.key] ?? null };
    store[m.key] = m.value; return null;
  } }) as any;
  it('nothing saved, and cannot be kept', async () => {
    expect(await readGuide(hass())).toEqual({});
    expect(await readGuide(hass({}, true))).toBeNull();
  });
  it('comes back as saved', async () => {
    const h = hass(), s: GuideSaved = { on: true, ticked: ['place'], skipped: ['floors'] };
    await saveGuide(h, s);
    expect(await readGuide(h)).toEqual({ saved: s });
    expect(Object.keys(h.store)).toEqual([GUIDE_KEY]);
  });
  it('a broken or newer value does not break the card', () => {
    expect(parseGuide([1])).toBeUndefined();
    expect(parseGuide({ zigbee: 5 })).toBeUndefined();
    expect(parseGuide({ zigbee: { on: 'x', ticked: ['place', 'nope', 3, 'place'], skipped: {} } })).toEqual({ on: false, ticked: ['place'], skipped: [] });
  });
});
