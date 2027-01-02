export type Network = 'zigbee' | 'thread' | 'zwave';
export type ViewMode = 'tree' | 'columns' | 'circle' | 'web' | 'map';
export type HideKey =
  | 'network_switch' | 'view_switch' | 'floor_filter' | 'weak_filter' | 'backups'
  | 'collapse' | 'rescan' | 'legend' | 'summary' | 'info' | 'notes' | 'search'
  | 'changes' | 'unstable' | 'batteries' | 'baseline' | 'border_router_note' | 'full_screen' | 'arrange' | 'guide';

export interface ZigbeeOptions {
  good_lqi: number;
  weak_lqi: number;
  min_lqi: number;
  rescan_delay: number;
  indent: number;
  /** End devices a router can take before it counts as busy (1.2). */
  max_children: number;
  /** Where the Zigbee network comes from (1.4): ZHA, Zigbee2MQTT, or auto (ZHA when loaded, else Zigbee2MQTT). */
  source: 'auto' | 'zha' | 'zigbee2mqtt';
  /** Zigbee2MQTT base topic; null = the first bridge found. */
  z2m_topic: string | null;
}

/** Z-Wave (1.4): signal thresholds in dBm, as Z-Wave JS reports RSSI. */
export interface ZwaveOptions {
  good_rssi: number;
  weak_rssi: number;
  min_rssi: number;
  max_children: number;
  concurrency: number;
}

export interface ThreadOptions {
  min_lqi: number;
  border_router_name: string;
  border_router_area: string | null;
  border_router_extaddr: string | string[] | null;
  concurrency: number;
  max_children: number;
}

/** The card's configuration after defaults are applied (spec §7). */
export interface CardConfig {
  type: string;
  networks: Network[] | null; // null = those detected
  default_network: Network | 'both' | null;
  default_view: ViewMode;
  height: string; // auto | fill | <css length>
  refresh_interval: number;
  remember_state: boolean;
  backups_on_hover: number;
  show_backups: boolean;
  circle_max_labels: number;
  labels: Record<string, string>;
  floor_colors: Record<string, string>;
  hide: HideKey[];
  /** full; compact: a health tile that opens the full card (1.4); auto: a summary when narrow, else full (1.8). */
  layout: 'full' | 'compact' | 'auto';
  /** Compact: open this dashboard path instead of the popup. */
  tap_path: string | null;
  language?: string;
  /** 2.4 GHz Wi-Fi channels in use, for the overlap hint (1.4); sensors named *wifi_channel are added. */
  wifi_channels: number[];
  zigbee: ZigbeeOptions;
  thread: ThreadOptions;
  zwave: ZwaveOptions;
  /** Battery % at or below which a device is marked low (1.6). */
  battery_low: number;
  /** Unstable devices (1.6): counted parent changes in 7 days from which a device is listed. */
  stability: { min_changes: number };
}

/** The parts of Home Assistant's `hass` object the card reads. */
export interface HomeAssistant {
  language?: string;
  locale?: { language?: string };
  user?: { is_admin?: boolean };
  config?: { components?: string[]; language?: string };
  themes?: { darkMode?: boolean };
  states: Record<string, { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string }>;
  callWS<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  /** Pictures behind the floors (1.15). */
  fetchWithAuth?(path: string, init?: RequestInit): Promise<Response>;
  hassUrl?(path?: string): string;
  callApi?<T = unknown>(method: string, path: string, body?: unknown): Promise<T>;
  /** Websocket subscriptions (network samples, 1.1.1). */
  connection?: { subscribeMessage<T = unknown>(cb: (msg: T) => void, msg: Record<string, unknown>): Promise<() => unknown> };
  entities?: Record<string, { entity_id: string; device_id?: string | null }>;
  areas?: Record<string, { area_id: string; name: string; floor_id?: string | null }>;
  floors?: Record<string, { floor_id: string; name: string; level?: number | null }>;
}
