// Anonymised network samples (since 1.1.1): for Z-Wave and Zigbee2MQTT, drawn since 1.4 but built against test networks, an
// administrator can download what Home Assistant reports about their mesh and attach it to a GitHub issue when the map looks
// wrong. The samples become test data for fixing it. Only whitelisted fields are kept; names, areas, addresses and the home id
// are dropped or replaced by stable pseudonyms (D1, A1, F1, Z1). Nothing is sent anywhere by the card.
import type { HomeAssistant } from './types';

export type SampleKind = 'zwave' | 'zigbee2mqtt';
export const SAMPLE_FORMAT = 'mesh-network-card/sample';
export const ISSUE_URL = 'https://github.com/gekoul/mesh-network-card/issues/new?template=network-sample.yml';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const pick = (o: unknown, keys: string[]): Obj => {
  const out: Obj = {};
  if (isObj(o)) for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
};

/** Stable pseudonyms per prefix: the same raw value always gets the same name inside one sample. */
export class Pseudonyms {
  private maps = new Map<string, Map<string, string>>();
  get(prefix: string, raw: unknown): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    let m = this.maps.get(prefix);
    if (!m) this.maps.set(prefix, (m = new Map()));
    const key = String(raw);
    let v = m.get(key);
    if (!v) m.set(key, (v = `${prefix}${m.size + 1}`));
    return v;
  }
}

export interface Device { id: string; identifiers?: unknown[]; config_entries?: string[]; area_id?: string | null; manufacturer?: string | null; model?: string | null; sw_version?: string | null }
export interface SampleContext { devices: Device[]; areas: HomeAssistant['areas']; floors: HomeAssistant['floors'] }

/** Placement without names: area and floor pseudonyms, and the floor level (used to order floors). */
function place(dev: Device | undefined, ctx: SampleContext, ps: Pseudonyms): Obj {
  const area = dev?.area_id ? ctx.areas?.[dev.area_id] : undefined;
  const floor = area?.floor_id ? ctx.floors?.[area.floor_id] : undefined;
  return { area: ps.get('A', area?.area_id), floor: ps.get('F', floor?.floor_id), floor_level: floor?.level ?? null };
}

// ---------- Z-Wave ----------

const ZW_CONTROLLER = ['sdk_version', 'type', 'is_primary', 'is_suc', 'node_type', 'firmware_version', 'supports_long_range',
  'is_rebuilding_routes', 'rf_region', 'status', 'own_node_id', 'suc_node_id'];
const ZW_NODE = ['node_id', 'is_routing', 'status', 'is_secure', 'ready', 'zwave_plus_version', 'highest_security_class', 'is_controller_node'];
const ZW_STATS = ['commands_tx', 'commands_rx', 'commands_dropped_tx', 'commands_dropped_rx', 'timeout_response', 'rtt', 'rssi'];
const ZW_ROUTE = ['protocol_data_rate', 'rssi', 'repeater_rssi'];
const ZW_CTRL_STATS = ['messages_tx', 'messages_rx', 'messages_dropped_tx', 'messages_dropped_rx', 'nak', 'can',
  'timeout_ack', 'timeout_response', 'timeout_callback'];

/** Node id of a Z-Wave JS device: identifier ("zwave_js", "<home id>-<node id>"); endpoint and provisioning ids are skipped. */
export function zwaveNodeId(dev: Device): number | null {
  for (const i of dev.identifiers ?? []) {
    if (!Array.isArray(i) || i[0] !== 'zwave_js' || typeof i[1] !== 'string') continue;
    const m = /^\d+-(\d+)$/.exec(i[1]);
    if (m) return Number(m[1]);
  }
  return null;
}

export interface ZwaveRaw {
  entry_id: string;
  status: unknown;
  controllerStats: unknown;
  /** Node statistics by node id, as the first "statistics updated" event sent them; null when none arrived. */
  nodeStats: Record<number, unknown>;
}

export function anonymiseZwave(raws: ZwaveRaw[], ctx: SampleContext, ps = new Pseudonyms()): Obj[] {
  return raws.map((raw) => {
    const devByNode = new Map<number, Device>();
    const nodeByDev = new Map<string, number>();
    for (const d of ctx.devices) {
      if (d.config_entries && !d.config_entries.includes(raw.entry_id)) continue;
      const n = zwaveNodeId(d);
      if (n !== null && !devByNode.has(n)) { devByNode.set(n, d); nodeByDev.set(d.id, n); }
    }
    // Routes name devices by registry id: back to node ids, or a pseudonym if the device is unknown.
    const ids = (v: unknown) => (Array.isArray(v) ? v.map((d) => nodeByDev.get(String(d)) ?? ps.get('D', d)) : v ?? null);
    const route = (r: unknown) => (isObj(r) ? { ...pick(r, ZW_ROUTE), repeaters: ids(r.repeaters), route_failed_between: ids(r.route_failed_between) } : null);
    const status = isObj(raw.status) ? raw.status : {};
    const nodes = Array.isArray((status.controller as Obj | undefined)?.nodes) ? ((status.controller as Obj).nodes as unknown[]) : [];
    return {
      client: pick(status.client, ['driver_version', 'server_version']),
      controller: pick(status.controller, ZW_CONTROLLER),
      controller_statistics: pick(raw.controllerStats, ZW_CTRL_STATS),
      nodes: nodes.filter(isObj).map((n) => {
        const id = Number(n.node_id);
        const dev = devByNode.get(id);
        const st = raw.nodeStats[id];
        return {
          ...pick(n, ZW_NODE),
          // Z-Wave Long Range node ids start at 256; Home Assistant has no per-node protocol field.
          long_range: id >= 256,
          device: { manufacturer: dev?.manufacturer ?? null, model: dev?.model ?? null, firmware: dev?.sw_version ?? null, ...place(dev, ctx, ps) },
          statistics: isObj(st) ? { ...pick(st, ZW_STATS), lwr: route(st.lwr), nlwr: route(st.nlwr) } : null,
        };
      }),
    };
  });
}

// ---------- Zigbee2MQTT ----------

const Z2M_NODE = ['type', 'networkAddress', 'manufacturerName', 'modelID', 'failed'];
const Z2M_LINK = ['linkquality', 'lqi', 'depth', 'relationship'];

/** The raw network map (type "raw", routes on), names and IEEE addresses replaced. lastSeen becomes an age in seconds. */
export function anonymiseZ2m(map: unknown, info: unknown, now = Date.now(), ps = new Pseudonyms()): Obj {
  const value = isObj(map) && isObj(map.data) && isObj(map.data.value) ? map.data.value : isObj(map) && isObj(map.value) ? map.value : {};
  const ieee = (v: unknown) => ps.get('Z', v);
  const end = (e: unknown) => (isObj(e) ? { ieeeAddr: ieee(e.ieeeAddr), networkAddress: e.networkAddress ?? null } : null);
  const nodes = Array.isArray(value.nodes) ? value.nodes.filter(isObj) : [];
  const links = Array.isArray(value.links) ? value.links.filter(isObj) : [];
  const i = isObj(info) ? info : {};
  return {
    bridge: { version: i.version ?? null, coordinator: pick(i.coordinator, ['type']), coordinator_meta: pick(isObj(i.coordinator) ? i.coordinator.meta : null, ['revision', 'maintrel', 'majorrel', 'minorrel', 'product', 'transportrev']) },
    nodes: nodes.map((n) => ({
      ieeeAddr: ieee(n.ieeeAddr),
      ...pick(n, Z2M_NODE),
      definition: pick(n.definition, ['model', 'vendor']),
      last_seen_s: typeof n.lastSeen === 'number' ? Math.max(0, Math.round((now - n.lastSeen) / 1000)) : null,
    })),
    links: links.map((l) => ({
      source: end(l.source),
      target: end(l.target),
      ...pick(l, Z2M_LINK),
      routes: Array.isArray(l.routes) ? l.routes.filter(isObj).map((r) => pick(r, ['destinationAddress', 'status', 'nextHop'])) : [],
    })),
  };
}

// ---------- Collecting ----------

type Unsub = () => unknown;

/** The first event of a subscription that passes `ok`, then unsubscribes. Rejects after `ms`. */
export function firstEvent<T>(hass: HomeAssistant, msg: Obj, ms: number, ok: (e: T) => boolean = () => true): Promise<T> {
  const conn = hass.connection;
  if (!conn) return Promise.reject(new Error('no websocket connection'));
  return new Promise<T>((resolve, reject) => {
    let unsub: Unsub | undefined;
    let done = false;
    const finish = (f: () => void) => { if (done) return; done = true; clearTimeout(timer); f(); Promise.resolve(unsub?.()).catch(() => undefined); };
    const timer = setTimeout(() => finish(() => reject(new Error(`timeout: ${String(msg.type)}`))), ms);
    conn.subscribeMessage<T>((e) => { if (ok(e)) finish(() => resolve(e)); }, msg).then(
      (u) => { unsub = u; if (done) Promise.resolve(u()).catch(() => undefined); },
      (err) => finish(() => reject(err instanceof Error ? err : new Error(String((err as Obj)?.message ?? err)))),
    );
  });
}

async function pool<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await f(items[i++]); }));
}

async function context(hass: HomeAssistant): Promise<SampleContext> {
  const devices = await hass.callWS<Device[]>({ type: 'config/device_registry/list' });
  return { devices: devices ?? [], areas: hass.areas, floors: hass.floors };
}

const header = (hass: HomeAssistant, kind: SampleKind, version: string) => ({
  format: SAMPLE_FORMAT, format_version: 1, kind, card_version: version,
  ha_version: (hass.config as Obj | undefined)?.version ?? null,
  created: new Date().toISOString().slice(0, 10),
});

export type Progress = (done: number, total: number) => void;

export async function collectZwave(hass: HomeAssistant, version: string, progress: Progress = () => undefined, nodeMs = 8000): Promise<Obj> {
  const entries = (await hass.callWS<{ entry_id: string; state: string }[]>({ type: 'config_entries/get', domain: 'zwave_js' })) ?? [];
  const loaded = entries.filter((e) => e.state === 'loaded');
  if (!loaded.length) throw new Error('Z-Wave JS is not loaded');
  const ctx = await context(hass);
  const raws: ZwaveRaw[] = [];
  for (const e of loaded) {
    const status = await hass.callWS<Obj>({ type: 'zwave_js/network_status', entry_id: e.entry_id });
    const controllerStats = await firstEvent<Obj>(hass, { type: 'zwave_js/subscribe_controller_statistics', entry_id: e.entry_id }, nodeMs).catch(() => null);
    const nodes = ((status?.controller as Obj | undefined)?.nodes as Obj[] | undefined) ?? [];
    const devOf = new Map<number, string>();
    for (const d of ctx.devices) {
      if (d.config_entries && !d.config_entries.includes(e.entry_id)) continue;
      const n = zwaveNodeId(d);
      if (n !== null && !devOf.has(n)) devOf.set(n, d.id);
    }
    const todo = nodes.filter((n) => !n.is_controller_node && devOf.has(Number(n.node_id)));
    const nodeStats: Record<number, unknown> = {};
    const errors: Error[] = [];
    let done = 0;
    progress(0, todo.length);
    await pool(todo, 4, async (n) => {
      const id = Number(n.node_id);
      nodeStats[id] = await firstEvent<Obj>(hass, { type: 'zwave_js/subscribe_node_statistics', device_id: devOf.get(id) }, nodeMs)
        .catch((err: Error) => { errors.push(err); return null; });
      progress(++done, todo.length);
    });
    // A node that does not answer is kept without statistics; when none answers the sample is worthless, so say why.
    if (todo.length && errors.length === todo.length) throw errors[0];
    raws.push({ entry_id: e.entry_id, status, controllerStats, nodeStats });
  }
  return { ...header(hass, 'zwave', version), networks: anonymiseZwave(raws, ctx) };
}

export interface MqttMsg { topic?: string; payload?: string }
export const parse = (s: unknown) => { try { return typeof s === 'string' ? JSON.parse(s) : s; } catch { return null; } };

/** Base topics of the Zigbee2MQTT bridges, from their retained bridge/info message (first level only). */
export async function z2mBases(hass: HomeAssistant, ms: number): Promise<Record<string, unknown>> {
  const found: Record<string, unknown> = {};
  const conn = hass.connection;
  if (!conn) throw new Error('no websocket connection');
  const unsub = await conn.subscribeMessage<MqttMsg>((m) => {
    const t = m.topic ?? '';
    if (t.endsWith('/bridge/info')) found[t.slice(0, -'/bridge/info'.length)] = parse(m.payload);
  }, { type: 'mqtt/subscribe', topic: '+/bridge/info' });
  await new Promise((r) => setTimeout(r, ms));
  await Promise.resolve(unsub()).catch(() => undefined);
  return found;
}

/** Asks the first Zigbee2MQTT bridge for its raw network map with routes. Z2M scans the mesh for it, which can take minutes. */
export async function collectZ2m(hass: HomeAssistant, version: string, progress: Progress = () => undefined, mapMs = 240000, infoMs = 3000): Promise<Obj> {
  const bases = await z2mBases(hass, infoMs);
  const base = Object.keys(bases)[0] ?? 'zigbee2mqtt';
  progress(0, 1);
  const answer = firstEvent<MqttMsg>(hass, { type: 'mqtt/subscribe', topic: `${base}/bridge/response/networkmap` }, mapMs);
  await new Promise((r) => setTimeout(r, 300));
  await hass.callWS({
    type: 'call_service', domain: 'mqtt', service: 'publish',
    service_data: { topic: `${base}/bridge/request/networkmap`, payload: JSON.stringify({ type: 'raw', routes: true }) },
  });
  const map = parse((await answer).payload) as Obj | null;
  if (isObj(map) && map.status === 'error') throw new Error(String(map.error ?? 'Zigbee2MQTT refused the request'));
  progress(1, 1);
  return { ...header(hass, 'zigbee2mqtt', version), networks: [anonymiseZ2m(map, bases[base])] };
}

export function sampleFileName(kind: SampleKind, date = new Date()) {
  return `mesh-sample-${kind}-${date.toISOString().slice(0, 10)}.json`;
}

/** Saves the sample as a file in the browser. */
export function downloadJson(obj: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
