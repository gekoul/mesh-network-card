// Starter guide (1.16, idea 12): nine steps to a healthy Zigbee mesh. The card checks seven of them from what it sees; two are the
// reader's to tick. No step asks for a number of routers: neither the Zigbee specification nor Home Assistant's, Zigbee2MQTT's or
// Control4's documents give one, so the guide goes by links and routes. Pure functions, and what is kept in Home Assistant.
import { singlePoints } from './analysis';
import { channelHint, type WifiChannel } from './channels';
import type { Key } from './localize';
import type { CardConfig, HomeAssistant } from './types';
import { qOf, type NetView } from './views/common';

export const GUIDE_KEY = 'mesh-network-card:guide:v1';
const GROUPS = { start: ['coord', 'place', 'channel'], backbone: ['mains', 'floors', 'second'], rest: ['battery', 'poor', 'baseline'] } as const;
export type GroupId = keyof typeof GROUPS;
export type StepId = (typeof GROUPS)[GroupId][number];
/** What the card cannot see. */
const YOURS: StepId[] = ['place', 'battery'];
const IDS = Object.values(GROUPS).flat() as StepId[];

export interface Msg { key: Key; params?: Record<string, string | number> }
/** What "Show on the map" shows. */
export type Show = { kind: 'router'; id: string } | { kind: 'area'; id: string; floor: string } | { kind: 'weak' };
/** problem: the devices there show something to put right; na: does not apply here, and is not counted. */
export type StepState = 'done' | 'todo' | 'problem' | 'skipped' | 'na';
export interface Step { id: StepId; group: GroupId; yours: boolean; state: StepState; text: Msg; /** A fact beside the title. */ note?: Msg; show?: Show }
export interface GuideSaved { on: boolean; ticked: StepId[]; skipped: StepId[] }
export interface GuideInput { saved?: GuideSaved; wifi: WifiChannel[]; /** null: the card cannot keep one here, or its block is hidden. */ baseline: 'none' | 'saved' | null }

type Found = Pick<Step, 'state'> & Partial<Pick<Step, 'text' | 'note' | 'show'>>;

export function guideSteps(v: NetView, cfg: CardConfig, inp: GuideInput): Step[] {
  const all = [...v.g.nodes.values()], devices = all.filter((n) => n.role !== 'root');
  const roots = all.filter((n) => n.role === 'root'), routers = devices.filter((n) => n.role === 'router' && n.available);
  const poor = devices.filter((n) => n.available && v.topo.parent.get(n.id) && qOf(v, v.topo.plqi.get(n.id), cfg) === 'poor');
  const yours = (id: StepId): Found => ({ state: inp.saved?.ticked.includes(id) ? 'done' : 'todo' });

  const check: Record<StepId, () => Found> = {
    coord: () => (roots.some((n) => n.available) ? { state: 'done' } : { state: 'problem', text: { key: 'gd_coord_bad' } }),
    place: () => yours('place'),
    channel: () => {
      const ch = v.g.network?.channel;
      if (ch == null) return { state: 'na' };
      const note: Msg = { key: 'gd_ch', params: { ch } };
      if (!inp.wifi.length) return { state: 'todo', note, text: { key: 'gd_channel_ask' } };
      const h = channelHint(ch, inp.wifi);
      if (!h) return { state: 'done', note };
      return { state: 'problem', note, text: { key: 'gd_channel_bad', params: { ch, wifi: h.overlap.map((x) => (x.from ? `${x.ch} (${x.from})` : x.ch)).join(', ') } } };
    },
    mains: () => (routers.length ? { state: 'done', note: { key: 's_routers', params: { n: routers.length } } } : { state: 'todo' }),
    floors: () => {
      const floors = new Map(all.filter((n) => n.floor).map((n) => [n.floor!.id, n.floor!]));
      if (floors.size < 2) return { state: 'na' };
      let worst: { floor: string; n: number } | undefined;
      for (const floor of floors.keys()) {
        if ([...roots, ...routers].some((n) => n.available && n.floor?.id === floor)) continue;
        const n = poor.filter((x) => x.floor?.id === floor).length;
        if (n && n > (worst?.n ?? 0)) worst = { floor, n };
      }
      if (!worst) return { state: 'done' };
      const rooms = new Map<string, { name: string; n: number }>();
      for (const x of poor) if (x.floor?.id === worst.floor && x.area) rooms.set(x.area.id, { name: x.area.name, n: (rooms.get(x.area.id)?.n ?? 0) + 1 });
      const [id, room] = [...rooms].sort((a, b) => b[1].n - a[1].n || a[1].name.localeCompare(b[1].name))[0];
      return { state: 'problem', text: { key: 'gd_floors_bad', params: { floor: floors.get(worst.floor)!.name, n: worst.n, area: room.name } }, show: { kind: 'area', id, floor: worst.floor } };
    },
    second: () => {
      if (!routers.length) return { state: 'todo' };
      const top = [...singlePoints(v, cfg)].sort((a, b) => b[1].cut.length - a[1].cut.length)[0];
      if (!top) return { state: 'done' };
      return { state: 'problem', text: { key: 'gd_second_bad', params: { name: v.g.nodes.get(top[0])!.label, n: top[1].cut.length } }, show: { kind: 'router', id: top[0] } };
    },
    battery: () => yours('battery'),
    poor: () => (poor.length ? { state: 'problem', note: { key: 'weak_count', params: { n: poor.length } }, text: { key: 'gd_poor_bad' }, show: { kind: 'weak' } } : { state: devices.length ? 'done' : 'todo' }),
    baseline: () => ({ state: inp.baseline === null ? 'na' : inp.baseline === 'saved' ? 'done' : 'todo' }),
  };
  return (Object.keys(GROUPS) as GroupId[]).flatMap((group) => GROUPS[group].map((id): Step => {
    const f = check[id](), skipped = (f.state === 'todo' || f.state === 'problem') && inp.saved?.skipped.includes(id);
    return { id, group, yours: YOURS.includes(id), text: { key: `gd_${id}_why` as Key }, ...f, ...(skipped && { state: 'skipped' as const }) };
  }));
}

/** Steps done of those that count, and the one to look at: the first open one, as interference and the channel come before poor links. */
export function progress(steps: Step[]) {
  const count = steps.filter((s) => s.state !== 'skipped' && s.state !== 'na');
  return { done: count.filter((s) => s.state === 'done').length, total: count.length, next: count.find((s) => s.state !== 'done') };
}

/** On a network this small the guide opens by itself, until it is closed once. */
const SMALL = 10;
export const isSmall = (v: NetView) => v.g.nodes.size - v.g.rootIds.length < SMALL;

// ---- kept in Home Assistant, as the baseline is (administrators, HA 2025.12+) ---------------------------------------
type Hass = Pick<HomeAssistant, 'callWS'>;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The stored value is untrusted input (another version, or edited by hand). */
export function parseGuide(v: unknown): GuideSaved | undefined {
  const z = obj(v) ? v.zigbee : undefined;
  if (!obj(z)) return undefined;
  const ids = (x: unknown) => (Array.isArray(x) ? IDS.filter((id) => x.includes(id)) : []);
  return { on: z.on === true, ticked: ids(z.ticked), skipped: ids(z.skipped) };
}

/** {} when the guide was never used; null when Home Assistant cannot keep it, or the read failed. */
export async function readGuide(hass: Hass): Promise<{ saved?: GuideSaved } | null> {
  try {
    const saved = parseGuide((await hass.callWS<{ value: unknown }>({ type: 'frontend/get_system_data', key: GUIDE_KEY }))?.value);
    return saved ? { saved } : {};
  } catch {
    return null;
  }
}
export const saveGuide = (hass: Hass, s: GuideSaved) => hass.callWS({ type: 'frontend/set_system_data', key: GUIDE_KEY, value: { zigbee: s } });
