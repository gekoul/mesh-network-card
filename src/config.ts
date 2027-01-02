import { knownLanguage, LANGUAGES } from './localize';
import type { CardConfig, HideKey, Network, ViewMode } from './types';

export const NETWORKS: Network[] = ['zigbee', 'thread', 'zwave'];
export const VIEWS: ViewMode[] = ['tree', 'columns', 'circle', 'web', 'map'];
export const HIDE_KEYS: HideKey[] = [
  'network_switch', 'view_switch', 'floor_filter', 'weak_filter', 'backups', 'collapse', 'rescan', 'legend', 'summary', 'info', 'notes', 'search',
  'changes', 'unstable', 'batteries', 'baseline', 'border_router_note', 'full_screen', 'arrange', 'guide',
];

export const DEFAULTS: Omit<CardConfig, 'type'> = {
  networks: null,
  default_network: null,
  default_view: 'tree',
  height: 'fill',
  refresh_interval: 300,
  remember_state: true,
  backups_on_hover: 3,
  show_backups: false,
  circle_max_labels: 80,
  labels: {},
  floor_colors: {},
  hide: [],
  layout: 'full',
  tap_path: null,
  wifi_channels: [],
  zigbee: { good_lqi: 150, weak_lqi: 80, min_lqi: 40, rescan_delay: 120, indent: 36, max_children: 16, source: 'auto', z2m_topic: null },
  thread: { min_lqi: 1, border_router_name: 'Border router', border_router_area: null, border_router_extaddr: null, concurrency: 6, max_children: 10 },
  zwave: { good_rssi: -75, weak_rssi: -88, min_rssi: -95, max_children: 16, concurrency: 4 },
  battery_low: 20,
  stability: { min_changes: 3 },
};

const TOP_KEYS = new Set(['type', 'language', ...Object.keys(DEFAULTS)]);

export interface Normalised {
  config: CardConfig;
  /** Unknown keys and clamped values: logged as console warnings, never an error. */
  warnings: string[];
}

/** A CSS colour and nothing else: it goes into a style attribute. */
const COLOUR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch|lab|lch)\([\d\s.,%/+-]+\)|var\(--[\w-]+\)|[a-z]{3,20})$/i;

function cleanColours(raw: unknown, warnings: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && COLOUR.test(v.trim())) out[k] = v.trim();
    else warnings.push(`floor_colors.${k} is not a colour; ignored`);
  }
  return out;
}

/** Applies defaults and validates. Throws on values the card cannot work with; unknown keys only warn. */
export function normaliseConfig(raw: unknown): Normalised {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid configuration');
  const c = raw as Record<string, any>;
  const warnings: string[] = [];
  for (const k of Object.keys(c)) if (!TOP_KEYS.has(k)) warnings.push(`unknown option "${k}"`);
  for (const sub of ['zigbee', 'thread', 'zwave', 'stability'] as const) {
    if (c[sub] !== undefined && (typeof c[sub] !== 'object' || Array.isArray(c[sub]) || c[sub] === null)) throw new Error(`"${sub}" must be a mapping`);
    for (const k of Object.keys(c[sub] ?? {})) if (!(k in DEFAULTS[sub])) warnings.push(`unknown option "${sub}.${k}"`);
  }

  let networks: Network[] | null = DEFAULTS.networks;
  if (c.networks !== undefined) {
    const list = Array.isArray(c.networks) ? c.networks : [c.networks];
    const bad = list.filter((n: unknown) => !NETWORKS.includes(n as Network));
    if (bad.length) throw new Error(`Unknown network ${bad.map((b: unknown) => `"${b}"`).join(', ')}; use ${NETWORKS.join(', ')}`);
    if (!list.length) throw new Error('"networks" is empty');
    networks = [...new Set(list as Network[])];
  }

  // 1.5.1: "all" is the name with three networks; "both" stays accepted and means the same.
  const dn = c.default_network === 'all' ? 'both' : c.default_network ?? null;
  if (dn !== null && dn !== 'both' && !NETWORKS.includes(dn)) throw new Error(`default_network must be ${NETWORKS.join(', ')} or all`);
  if (dn && dn !== 'both' && networks && !networks.includes(dn)) throw new Error(`default_network "${dn}" is not in networks`);

  const dv = c.default_view ?? DEFAULTS.default_view;
  if (!VIEWS.includes(dv)) throw new Error(`default_view must be ${VIEWS.join(' or ')}`);

  let refresh = Number(c.refresh_interval ?? DEFAULTS.refresh_interval);
  if (!Number.isFinite(refresh)) throw new Error('refresh_interval must be a number of seconds');
  if (refresh < 60) { warnings.push('refresh_interval below 60 s; using 60'); refresh = 60; }

  const hide = (Array.isArray(c.hide) ? c.hide : c.hide ? [c.hide] : []) as string[];
  for (const h of hide) if (!HIDE_KEYS.includes(h as HideKey)) warnings.push(`unknown hide entry "${h}"`);

  const layout = c.layout ?? DEFAULTS.layout;
  if (layout !== 'full' && layout !== 'compact' && layout !== 'auto') throw new Error('layout must be auto, full or compact');
  const tap = c.tap_path == null || c.tap_path === '' ? null : String(c.tap_path);
  if (tap !== null && !tap.startsWith('/')) throw new Error('tap_path must start with /');

  const src = c.zigbee?.source ?? 'auto';
  if (!['auto', 'zha', 'zigbee2mqtt'].includes(src)) throw new Error('zigbee.source must be auto, zha or zigbee2mqtt');
  const wifi = (Array.isArray(c.wifi_channels) ? c.wifi_channels : c.wifi_channels != null ? [c.wifi_channels] : []).map(Number);
  for (const w of wifi) if (!Number.isInteger(w) || w < 1 || w > 14) warnings.push(`wifi_channels: ${w} is not a 2.4 GHz channel; ignored`);

  let batteryLow = DEFAULTS.battery_low;
  if (c.battery_low !== undefined) {
    const b = Number(c.battery_low);
    if (Number.isFinite(b) && b >= 0 && b <= 100) batteryLow = b;
    else warnings.push(`battery_low must be a percentage (0-100); using ${DEFAULTS.battery_low}`);
  }
  const minChanges = Number(c.stability?.min_changes ?? DEFAULTS.stability.min_changes);

  // An unknown language is passed over: the card then follows the profile.
  const language = c.language == null || c.language === '' || c.language === 'auto' ? undefined : knownLanguage(c.language) ? String(c.language) : undefined;
  if (c.language != null && c.language !== '' && c.language !== 'auto' && !language) warnings.push(`language "${c.language}" is not available; use ${Object.keys(LANGUAGES).join(', ')}`);

  const config: CardConfig = {
    ...DEFAULTS,
    ...c,
    type: String(c.type ?? 'custom:mesh-network-card'),
    language,
    networks,
    default_network: dn,
    default_view: dv,
    height: String(c.height ?? DEFAULTS.height),
    refresh_interval: refresh,
    labels: { ...(c.labels ?? {}) },
    floor_colors: cleanColours(c.floor_colors, warnings),
    hide: hide.filter((h) => HIDE_KEYS.includes(h as HideKey)) as HideKey[],
    layout,
    tap_path: tap,
    zigbee: { ...DEFAULTS.zigbee, ...(c.zigbee ?? {}) },
    thread: { ...DEFAULTS.thread, ...(c.thread ?? {}) },
    zwave: { ...DEFAULTS.zwave, ...(c.zwave ?? {}) },
    battery_low: batteryLow,
    stability: { min_changes: Number.isFinite(minChanges) && minChanges >= 1 ? minChanges : DEFAULTS.stability.min_changes },
    wifi_channels: [...new Set(wifi.filter((w) => Number.isInteger(w) && w >= 1 && w <= 14))],
  };
  return { config, warnings };
}
