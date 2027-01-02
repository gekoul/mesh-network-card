// Shared view helpers: colours, icons, filters, focus paths, labels.
import type { ActionKind, ActState } from '../actions';
import type { Impact } from '../analysis';
import type { Kind, MeshGraph, MeshNode, Quality } from '../model';
import { quality, scaleOf } from '../quality';
import type { Topology } from '../topology';
import type { CardConfig, HomeAssistant, Network } from '../types';
import type { Key, Localize } from '../localize';
import type { Baseline, Diff } from '../baseline';
import type { Battery } from '../battery';
import type { Change } from '../trends';
import type { Arranger } from './rooms-arrange';
import type { Plan } from './rooms-plan';
import type { GuideCtx } from './guide';

export const ICONS: Record<Kind, string> = {
  coord: 'mdi:router-wireless', plug: 'mdi:power-plug', bulb: 'mdi:lightbulb', repeater: 'mdi:access-point', router: 'mdi:router',
  motion: 'mdi:motion-sensor', door: 'mdi:door', window: 'mdi:window-closed-variant', leak: 'mdi:water-alert', smoke: 'mdi:smoke-detector',
  temp: 'mdi:thermometer', button: 'mdi:gesture-tap-button', vibration: 'mdi:vibrate', end: 'mdi:radiobox-marked',
};

/** Quality colours for text: mixed with the text colour so pale theme colours stay readable.
 *  --mesh-ink is the colour's share: 55% on dark themes, 20% on light ones (set in styles.ts). */
const ink = (c: string) => `color-mix(in srgb, ${c} var(--mesh-ink, 55%), var(--primary-text-color, #888))`;
export const QINK = (q: Quality): string => (q === 'unknown' ? 'var(--secondary-text-color)' : ink(QCOL[q]));

export const QCOL: Record<Quality, string> = {
  good: 'var(--success-color, #1D9E75)',
  fair: 'var(--warning-color, #EF9F27)',
  poor: 'var(--error-color, #E24B4A)',
  unknown: 'var(--disabled-text-color, #888)',
};

/** Everything a view needs to draw one network. */
export interface NetView {
  net: Network;
  g: MeshGraph;
  topo: Topology;
}

export interface ViewState {
  hover: string | null;
  pin: string | null;
  floor: string | null;
  weakOnly: boolean;
  showBackups: boolean;
  /** Web and Columns (1.10): draw the links that are not a route. */
  links: boolean;
  /** Web (1.10): 1 = the whole map fits. */
  zoom: number;
  collapsed: Set<string>;
  /** Search text, folded with fold() (1.2); empty for none. */
  query: string;
  /** Area filter, set from the router advice (1.4) and the room list (1.14). */
  area: string | null;
  /** What-if (1.3): the router assumed failed and what that does. */
  whatIf: { id: string; imp: Impact } | null;
}

export interface ViewCtx extends ViewState {
  t: Localize;
  /** Language for numbers and durations. */
  lang: string;
  cfg: CardConfig;
  phone: boolean;
  floorColor: (floorId: string | undefined) => string;
  onHover: (id: string | null) => void;
  onPin: (id: string | null) => void;
  onToggle: (id: string) => void;
  onKey: (e: KeyboardEvent, id: string, order: string[]) => void;
  onWhatIf: (id: string | null) => void;
  onArea: (id: string | null) => void;
  /** Rooms view (1.14): the floor it shows, '' for devices without one. Null in the other views. */
  room: {
    floor: string;
    onFloor: (id: string) => void;
    /** 1.15: the views of every network, whichever are shown; the floor as arranged by hand; how to arrange it, where that is possible, and the arranging under way. */
    all: NetView[];
    plan?: Plan;
    onArrange?: () => void;
    arranger: Arranger | null;
    /** 1.15: where a picture behind a floor is shown from, those that could not be shown, and what to do with one more. */
    pictureUrl: (id: string) => string;
    broken: Set<string>;
    onBroken: (id: string) => void;
    /** The side panel is shown. */
    panel: boolean;
  } | null;
  /** Starter guide (1.16); null when it is not in use here. */
  guide: GuideCtx | null;
  /** Changes since the last earlier day and unstable devices, per network (1.6). */
  trend: Partial<Record<Network, { day: number | null; items: Change[]; unstable: { id: string; n: number }[] }>>;
  /** Wi-Fi overlap note per network (1.4), for the Network block of the panel (1.8.3). */
  wifiNote: Partial<Record<Network, string>>;
  /** Battery of a device (1.6), memoised per render. */
  bat: (deviceId?: string) => Battery | null;
  /** Before/after baseline (1.6): null data = cannot be stored here, or not an administrator. */
  base: {
    data: Baseline | null;
    compare: boolean;
    diff: Partial<Record<Network, Diff>>;
    busy: boolean;
    ask: { net: Network; kind: 'save' | 'clear' } | null;
    error: string | null;
    onSave: (net: Network, confirmed: boolean) => void;
    onClear: (net: Network, confirmed: boolean) => void;
    onCancel: () => void;
    onToggle: () => void;
  };
  /** Device actions and the update badge (1.4). */
  dev: {
    admin: boolean;
    ents: (deviceId: string | undefined) => string[];
    states: HomeAssistant['states'];
    act: ActState | null;
    onAct: (kind: ActionKind, id: string, confirmed: boolean) => void;
    onCancel: () => void;
  };
}

export interface Mark { cls: 'mk-chg' | 'mk-up' | 'mk-down' | 'mk-moved' | 'mk-bat'; sym: string; title: string }

/** A local day number as "today", "yesterday" or a weekday (1.6). */
export function dayName(day: number, c: Pick<ViewCtx, 't' | 'lang'>, now = Date.now()): string {
  const ms = day * 86_400_000 + 12 * 3600_000 + new Date(now).getTimezoneOffset() * 60_000;
  const today = Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / 86_400_000);
  if (day === today) return c.t('today');
  if (day === today - 1) return c.t('yesterday');
  return new Date(ms).toLocaleDateString(c.lang, { weekday: 'short' });
}

/** Marks on a node (1.6): compare mode replaces the change mark; a low battery is shown in both. */
export function marksOf(v: NetView, id: string, c: ViewCtx): Mark[] {
  const out: Mark[] = [];
  const hide = c.cfg.hide;
  const d = c.base.compare ? c.base.diff[v.net] : undefined;
  if (d) {
    if (d.worse.includes(id)) out.push({ cls: 'mk-down', sym: '▼', title: c.t('cmp_down') });
    else if (d.better.includes(id)) out.push({ cls: 'mk-up', sym: '▲', title: c.t('cmp_up') });
    if (d.moved.includes(id)) out.push({ cls: 'mk-moved', sym: '○', title: c.t('cmp_moved') });
  } else if (!hide.includes('changes')) {
    const tr = c.trend[v.net];
    if (tr?.day != null && tr.items.some((x) => x.id === id)) out.push({ cls: 'mk-chg', sym: '▼', title: c.t('chg_tip', { day: dayName(tr.day, c) }) });
  }
  if (!hide.includes('batteries')) {
    const b = c.bat(v.g.nodes.get(id)?.deviceId);
    if (b?.low) out.push({ cls: 'mk-bat', sym: '', title: b.pct != null ? c.t('bat_tip', { pct: b.pct }) : c.t('bat_low') });
  }
  return out;
}

/** What-if class for a node: the failed router, cut off, moves, or must rejoin. */
export function wiClass(s: ViewState, id: string): string {
  const w = s.whatIf;
  if (!w) return '';
  if (w.id === id) return 'wi-fail';
  if (w.imp.cut.includes(id)) return 'wi-cut';
  if (w.imp.rejoin.includes(id)) return 'wi-rejoin';
  if (w.imp.moves.includes(id)) return 'wi-move';
  return '';
}

export const qOf = (v: NetView, raw: number | undefined, cfg: CardConfig): Quality => quality(v.net, raw, cfg);
export const minLqi = (v: NetView, cfg: CardConfig) => scaleOf(v.net, cfg).min;

/** Weak: a poor uplink, offline, or an end device behind it that is poor or offline (as the legacy cards). */
export function isWeak(v: NetView, id: string, cfg: CardConfig): boolean {
  const n = v.g.nodes.get(id)!;
  if (!n.available) return true;
  if (v.topo.parent.get(id) && qOf(v, v.topo.plqi.get(id), cfg) === 'poor') return true;
  return (v.topo.ends.get(id) ?? []).some((e) => !v.g.nodes.get(e)!.available || qOf(v, v.topo.plqi.get(e), cfg) === 'poor');
}

export function matches(v: NetView, id: string, s: ViewState, cfg: CardConfig): boolean {
  const n = v.g.nodes.get(id)!;
  if (s.floor && n.floor?.id !== s.floor) return false;
  if (s.weakOnly && !isWeak(v, id, cfg)) return false;
  if (s.query && !found(n, s.query)) return false;
  if (s.area && n.area?.id !== s.area) return false;
  return true;
}
export const filtering = (s: Pick<ViewState, 'floor' | 'weakOnly' | 'query' | 'area'>) => !!s.floor || s.weakOnly || !!s.query || !!s.area;

/** Lower case without accents, so "σαλονι" finds "Σαλόνι". */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const hay = new WeakMap<MeshNode, string>();
/** Search (1.2): the text as typed, anywhere in name, label, model, manufacturer, area or floor ("room 12" is not "Group 12 · Room 01"). */
export function found(n: MeshNode, q: string): boolean {
  if (!q) return true;
  let h = hay.get(n);
  if (h === undefined) {
    h = fold([n.label, n.name, n.prefix, n.model, n.manufacturer, n.area?.name, n.floor?.name].filter(Boolean).join(' '));
    hay.set(n, h);
  }
  return h.includes(q.replace(/\s+/g, ' '));
}

/** Router load (1.2): end devices under a router, and its limit. Roots have no limit here. */
export const childLimit = (v: NetView, cfg: CardConfig) => cfg[v.net].max_children;
export const childCount = (v: NetView, id: string) => (v.topo.ends.get(id) ?? []).length;
export function isBusy(v: NetView, id: string, cfg: CardConfig): boolean {
  const n = v.g.nodes.get(id);
  return !!n && n.role === 'router' && childCount(v, id) >= childLimit(v, cfg);
}
export const busyCount = (v: NetView, cfg: CardConfig) => [...v.g.nodes.keys()].filter((id) => isBusy(v, id, cfg)).length;

/** The node and its ancestors up to the root. */
export function pathToRoot(v: NetView, id: string | null): string[] {
  const out: string[] = [];
  for (let c: string | null | undefined = id, i = 0; c && v.g.nodes.has(c) && i < 30; i++) {
    out.push(c);
    c = v.topo.parent.get(c);
  }
  return out;
}

export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Shortens in the middle, keeping the end that tells similar names apart. */
export function truncateMid(s: string, n: number): string {
  if (n <= 0) return '';
  if (s.length <= n) return s;
  const head = Math.max(1, Math.ceil((n - 1) * 0.35));
  return s.slice(0, head) + '…' + s.slice(s.length - (n - 1 - head));
}
/** A raw link value as written for its network: LQI for Zigbee and Thread, dBm for Z-Wave. */
export const rawText = (raw: number | undefined, v?: Pick<NetView, 'net'>, cfg?: CardConfig, unit = true) =>
  raw == null || raw < 0 ? '–' : v?.net === 'zwave' ? `${scaleOf('zwave', cfg ?? ({} as CardConfig)).text(raw)}${unit ? ' dBm' : ''}` : String(raw);

/** Role, uplink, hops and state, without the name: spoken after the visible name of a tree row. */
export function ariaDesc(v: NetView, n: MeshNode, t: Localize, cfg: CardConfig): string {
  return ariaLabel(v, n, t, cfg).slice(n.label.length);
}

export function ariaLabel(v: NetView, n: MeshNode, t: Localize, cfg: CardConfig): string {
  const raw = v.topo.plqi.get(n.id);
  const hops = v.topo.hops.get(n.id);
  const parts = [n.label, t(`role_${n.role}` as Key)];
  if (raw != null && raw >= 0) parts.push(`${t('uplink')} ${rawText(raw, v, cfg)} ${t(`q_${qOf(v, raw, cfg)}` as Key)}`);
  if (hops != null) parts.push(t('hops_n', { n: hops }));
  if (!n.available) parts.push(t('offline'));
  return parts.join(', ');
}

/** Floor palette; a theme may override --mesh-floor-N, the config per floor id. */
export const FLOOR_DEFAULTS = ['#378ADD', '#7F77DD', '#1D9E9E', '#D4537E', '#BA7517', '#639922', '#8E6BBF', '#888780'];
export function floorColorFn(graphs: MeshGraph[], cfg: CardConfig) {
  const idx = new Map<string, number>();
  for (const g of graphs) for (const n of g.nodes.values()) if (n.floor && !idx.has(n.floor.id)) idx.set(n.floor.id, n.floor.colorIndex);
  return (floorId: string | undefined) => {
    if (!floorId) return 'var(--secondary-text-color)';
    if (cfg.floor_colors[floorId]) return cfg.floor_colors[floorId];
    const i = (idx.get(floorId) ?? 7) % 8;
    return `var(--mesh-floor-${i + 1}, ${FLOOR_DEFAULTS[i]})`;
  };
}

/** Sorted floors seen in these graphs, top first. */
export function floorsOf(graphs: MeshGraph[]) {
  const m = new Map<string, { id: string; name: string; colorIndex: number }>();
  for (const g of graphs) for (const n of g.nodes.values()) if (n.floor && !m.has(n.floor.id)) m.set(n.floor.id, n.floor);
  return [...m.values()].sort((a, b) => a.colorIndex - b.colorIndex);
}
