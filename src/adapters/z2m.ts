// Zigbee2MQTT adapter (1.4, spec §4.5). A network map scan is slow and loads the mesh, so it runs only on Scan;
// the last map is kept in localStorage and drawn from there. The map is turned into ZHA's device shape and goes
// through the ZHA normaliser, so both sources draw the same way.
import type { MeshGraph } from '../model';
import type { Registries } from '../registries';
import { firstEvent, parse, z2mBases, type MqttMsg } from '../sample';
import type { CardConfig, HomeAssistant } from '../types';
import { AdapterError, classify } from './errors';
import { normaliseZha, type ZhaDevice } from './zha';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export interface Z2mNode {
  ieeeAddr: string; friendlyName?: string; type?: string; networkAddress?: number;
  manufacturerName?: string; modelID?: string; lastSeen?: number | null; definition?: { model?: string; vendor?: string } | null;
}
export interface Z2mLink {
  source: { ieeeAddr: string; networkAddress?: number };
  target: { ieeeAddr: string; networkAddress?: number };
  lqi?: number; linkquality?: number; depth?: number; relationship?: number;
  routes?: { destinationAddress: number; status?: string; nextHop: number }[];
}
export interface Z2mMap { nodes: Z2mNode[]; links: Z2mLink[] }
export interface Z2mCache { at: string; topic: string; channel?: number; map: Z2mMap }

export interface Z2mDevice { id: string; identifiers?: unknown[]; area_id?: string | null; name?: string | null; name_by_user?: string | null; model?: string | null; manufacturer?: string | null }

const KEY = (topic: string) => `mesh-network-card:z2m:${topic}`;
const REL = ['Parent', 'Child', 'Sibling', 'None', 'PreviousChild'];

/** Only what the card draws: keeps the cache small. */
export function slimMap(raw: unknown): Z2mMap {
  const v = isObj(raw) && isObj(raw.data) && isObj(raw.data.value) ? raw.data.value : isObj(raw) && isObj(raw.value) ? raw.value : isObj(raw) ? raw : {};
  const nodes = (Array.isArray(v.nodes) ? v.nodes : []).filter(isObj).filter((n) => typeof n.ieeeAddr === 'string').map((n) => ({
    ieeeAddr: String(n.ieeeAddr), friendlyName: n.friendlyName as string | undefined, type: n.type as string | undefined,
    networkAddress: n.networkAddress as number | undefined, manufacturerName: n.manufacturerName as string | undefined,
    modelID: n.modelID as string | undefined, lastSeen: (n.lastSeen as number | null | undefined) ?? null,
    definition: isObj(n.definition) ? { model: n.definition.model as string | undefined, vendor: n.definition.vendor as string | undefined } : null,
  }));
  const links = (Array.isArray(v.links) ? v.links : []).filter(isObj).filter((l) => isObj(l.source) && isObj(l.target)).map((l) => ({
    source: { ieeeAddr: String((l.source as Obj).ieeeAddr), networkAddress: (l.source as Obj).networkAddress as number | undefined },
    target: { ieeeAddr: String((l.target as Obj).ieeeAddr), networkAddress: (l.target as Obj).networkAddress as number | undefined },
    lqi: (l.lqi ?? l.linkquality) as number | undefined, depth: l.depth as number | undefined, relationship: l.relationship as number | undefined,
    routes: Array.isArray(l.routes) ? l.routes.filter(isObj).map((r) => ({ destinationAddress: Number(r.destinationAddress), status: r.status as string | undefined, nextHop: Number(r.nextHop) })) : [],
  }));
  return { nodes, links };
}

export function readCache(topic: string, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Z2mCache | null {
  try {
    const c = JSON.parse(storage?.getItem(KEY(topic)) ?? 'null');
    return isObj(c) && isObj(c.map) && Array.isArray((c.map as Obj).nodes) ? (c as unknown as Z2mCache) : null;
  } catch {
    return null;
  }
}
export function writeCache(c: Z2mCache, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try { storage?.setItem(KEY(c.topic), JSON.stringify(c)); } catch { /* storage full or unavailable */ }
}

/** The bridge's base topic: configured, else the first one with a retained bridge/info, else "zigbee2mqtt". */
export async function z2mTopic(hass: HomeAssistant, cfg: Pick<CardConfig, 'zigbee'>, ms = 2000): Promise<{ topic: string; info: unknown }> {
  if (cfg.zigbee.z2m_topic) return { topic: cfg.zigbee.z2m_topic, info: null };
  const bases = await z2mBases(hass, ms).catch(() => ({} as Record<string, unknown>));
  const topic = Object.keys(bases)[0] ?? 'zigbee2mqtt';
  return { topic, info: bases[topic] ?? null };
}

/** Asks the bridge for a raw network map with routes, waits for it (minutes on a big mesh) and caches it. */
export async function scanZ2m(hass: HomeAssistant, cfg: Pick<CardConfig, 'zigbee'>, ms = 300000): Promise<Z2mCache> {
  try {
    const { topic, info } = await z2mTopic(hass, cfg);
    const answer = firstEvent<MqttMsg>(hass, { type: 'mqtt/subscribe', topic: `${topic}/bridge/response/networkmap` }, ms);
    await new Promise((r) => setTimeout(r, 300));
    await hass.callWS({
      type: 'call_service', domain: 'mqtt', service: 'publish',
      service_data: { topic: `${topic}/bridge/request/networkmap`, payload: JSON.stringify({ type: 'raw', routes: true }) },
    });
    const res = parse((await answer).payload) as Obj | null;
    if (isObj(res) && res.status === 'error') throw new AdapterError('failed', String(res.error ?? 'Zigbee2MQTT refused the request'));
    const ch = isObj(info) && isObj(info.network) ? Number(info.network.channel) : NaN;
    const cache: Z2mCache = { at: new Date().toISOString(), topic, channel: Number.isFinite(ch) ? ch : undefined, map: slimMap(res) };
    writeCache(cache);
    return cache;
  } catch (e) {
    throw classify(e);
  }
}

/** The cached map, or an error the card shows as "press Scan". */
export async function fetchZ2m(hass: HomeAssistant, cfg: Pick<CardConfig, 'zigbee'>): Promise<{ cache: Z2mCache; devices: Z2mDevice[] }> {
  const { topic } = cfg.zigbee.z2m_topic ? { topic: cfg.zigbee.z2m_topic } : await z2mTopic(hass, cfg, 1500);
  const cache = readCache(topic);
  if (!cache) throw new AdapterError('needs_scan', 'needs_scan');
  const devices = await hass.callWS<Z2mDevice[]>({ type: 'config/device_registry/list' }).catch(() => [] as Z2mDevice[]);
  return { cache, devices: devices ?? [] };
}

/** IEEE address of a Zigbee2MQTT device in HA's registry: identifier ("mqtt", "zigbee2mqtt_0x…"); the bridge carries the coordinator's. */
export function z2mIeee(d: Pick<Z2mDevice, 'identifiers'>): string | null {
  for (const i of d.identifiers ?? []) {
    if (!Array.isArray(i) || i[0] !== 'mqtt' || typeof i[1] !== 'string') continue;
    const m = /^zigbee2mqtt_(?:bridge_)?(0x[0-9a-f]{16})$/i.exec(i[1]);
    if (m) return m[1].toLowerCase();
  }
  return null;
}

type States = Record<string, { state?: string; attributes: Record<string, unknown> }>;

/** Zigbee2MQTT's map in ZHA's device shape. */
export function z2mToZha(map: Z2mMap, devices: Z2mDevice[], entities: { entity_id: string; device_id?: string | null }[] = [], states: States = {}): ZhaDevice[] {
  const byIeee = new Map<string, Z2mDevice>();
  for (const d of devices) { const x = z2mIeee(d); if (x && !byIeee.has(x)) byIeee.set(x, d); }
  const out = new Map<string, ZhaDevice>();
  for (const n of map.nodes) {
    const ieee = n.ieeeAddr.toLowerCase();
    const d = byIeee.get(ieee);
    const ents = entities.filter((e) => d && e.device_id === d.id).map((e) => ({ entity_id: e.entity_id }));
    const withState = ents.filter((e) => states[e.entity_id]);
    const available = !(withState.length && withState.every((e) => states[e.entity_id].state === 'unavailable'));
    out.set(ieee, {
      ieee, nwk: n.networkAddress, device_type: n.type === 'EndDevice' ? 'EndDevice' : n.type, available,
      area_id: d?.area_id ?? null, user_given_name: d?.name_by_user || n.friendlyName || null, name: d?.name ?? n.friendlyName,
      model: n.definition?.model ?? n.modelID ?? d?.model ?? undefined, manufacturer: n.definition?.vendor ?? n.manufacturerName ?? d?.manufacturer ?? undefined,
      device_reg_id: d?.id, last_seen: typeof n.lastSeen === 'number' ? new Date(n.lastSeen).toISOString() : null,
      entities: ents, neighbors: [], routes: [],
    });
  }
  const seenRoute = new Set<string>();
  for (const l of map.links) {
    const t = out.get(l.target.ieeeAddr.toLowerCase());
    if (!t) continue;
    t.neighbors!.push({ ieee: l.source.ieeeAddr.toLowerCase(), lqi: Number(l.lqi ?? 0), relationship: REL[l.relationship ?? 3] ?? 'None', depth: l.depth });
    for (const r of l.routes ?? []) {
      const k = `${t.ieee}|${r.destinationAddress}`;
      if (seenRoute.has(k)) continue;
      seenRoute.add(k);
      t.routes!.push({ dest_nwk: r.destinationAddress, next_hop: r.nextHop, route_status: r.status === 'ACTIVE' ? 'Active' : r.status ?? '' });
    }
  }
  return [...out.values()];
}

export function normaliseZ2m(cache: Z2mCache, devices: Z2mDevice[], reg: Registries, cfg: Pick<CardConfig, 'zigbee' | 'labels'>,
  entities: { entity_id: string; device_id?: string | null }[] = [], states: States = {}): MeshGraph {
  const g = normaliseZha(z2mToZha(cache.map, devices, entities, states), reg, cfg, states as HomeAssistant['states']);
  g.network = { ...g.network, channel: cache.channel, source: 'zigbee2mqtt' };
  for (const n of g.nodes.values()) n.source = 'zigbee2mqtt';
  g.fetchedAt = new Date(cache.at);
  g.warnings = g.warnings.map((w) => (w === 'No ZHA coordinator found' ? 'No Zigbee2MQTT coordinator in the network map' : w));
  return g;
}
