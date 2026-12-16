// Z-Wave adapter (1.4), through Z-Wave JS. fetchZwave does the I/O; normaliseZwave is pure.
// Z-Wave JS keeps no neighbour tables: each node's statistics give its last working route (LWR) and the one before it
// (NLWR), as repeaters from the controller outwards, with the RSSI each hop's acknowledgement arrived with.
import type { MeshGraph, MeshLink, MeshNode, MeshRoute } from '../model';
import { linkKey } from '../model';
import { labelFor, prefixOf } from '../naming';
import { quality, zwRaw } from '../quality';
import type { Registries } from '../registries';
import { firstEvent, zwaveNodeId, type Device } from '../sample';
import type { CardConfig, HomeAssistant } from '../types';
import { AdapterError, classify, withTimeout } from './errors';
import { zigbeeKind } from './zha';

export interface ZwaveRoute {
  protocol_data_rate?: number | null;
  rssi?: number | null;
  repeater_rssi?: (number | null)[] | null;
  /** Device registry ids of the repeaters, controller side first. */
  repeaters?: string[] | null;
  route_failed_between?: string[] | null;
}
export interface ZwaveStats { rssi?: number | null; lwr?: ZwaveRoute | null; nlwr?: ZwaveRoute | null }
export interface ZwaveNodeStatus { node_id: number; is_routing?: boolean | null; status?: number | string | null; is_controller_node?: boolean; ready?: boolean }
export interface ZwaveDevice extends Device { name?: string | null; name_by_user?: string | null }

export interface ZwaveRaw {
  entryId: string;
  ownNodeId: number | null;
  nodes: ZwaveNodeStatus[];
  /** Statistics by node id; null when the node sent none in time. */
  stats: Record<number, ZwaveStats | null>;
  devices: ZwaveDevice[];
  entities?: { entity_id: string; device_id?: string | null }[];
  states?: Record<string, { state?: string; attributes: Record<string, unknown> }>;
}

/** Z-Wave JS ProtocolDataRate → kbit/s. */
const RATE: Record<number, number> = { 1: 9.6, 2: 40, 3: 100, 4: 100 };
/** NodeStatus: 0 unknown, 1 asleep, 2 awake, 3 dead, 4 alive (strings on some versions). */
const dead = (s: unknown) => s === 3 || s === 'dead' || s === 'Dead';
const zid = (n: number) => `zwave:${n}`;

export async function fetchZwave(hass: HomeAssistant, cfg: Pick<CardConfig, 'zwave'>, timeoutMs = 30000, nodeMs = 8000): Promise<ZwaveRaw> {
  try {
    const entries = await withTimeout(hass.callWS<{ entry_id: string; state: string }[]>({ type: 'config_entries/get', domain: 'zwave_js' }), timeoutMs, 'config_entries/get');
    const entry = (entries ?? []).find((e) => e.state === 'loaded');
    if (!entry) throw new AdapterError('not_loaded', 'Z-Wave JS not loaded');
    const [status, devs] = await Promise.all([
      withTimeout(hass.callWS<{ controller?: { own_node_id?: number; nodes?: ZwaveNodeStatus[] } }>({ type: 'zwave_js/network_status', entry_id: entry.entry_id }), timeoutMs, 'zwave_js/network_status'),
      withTimeout(hass.callWS<ZwaveDevice[]>({ type: 'config/device_registry/list' }), timeoutMs, 'config/device_registry/list'),
    ]);
    const devices = (devs ?? []).filter((d) => (!d.config_entries || d.config_entries.includes(entry.entry_id)) && zwaveNodeId(d) !== null);
    const devOf = new Map<number, string>();
    for (const d of devices) { const n = zwaveNodeId(d)!; if (!devOf.has(n)) devOf.set(n, d.id); }
    const nodes = status?.controller?.nodes ?? [];
    const todo = nodes.filter((n) => !n.is_controller_node && devOf.has(Number(n.node_id)));
    const stats: Record<number, ZwaveStats | null> = {};
    let i = 0;
    const worker = async () => {
      while (i < todo.length) {
        const n = todo[i++];
        stats[n.node_id] = await firstEvent<ZwaveStats>(hass, { type: 'zwave_js/subscribe_node_statistics', device_id: devOf.get(Number(n.node_id)) }, nodeMs).catch(() => null);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(cfg.zwave.concurrency, todo.length)) }, worker));
    return {
      entryId: entry.entry_id, ownNodeId: status?.controller?.own_node_id ?? null, nodes, stats, devices,
      entities: hass.entities ? Object.values(hass.entities) : [], states: hass.states,
    };
  } catch (e) {
    throw classify(e);
  }
}

/** Starts Z-Wave JS's network-wide route rebuild. */
export async function rebuildZwaveRoutes(hass: HomeAssistant, entryId: string): Promise<void> {
  try {
    await hass.callWS({ type: 'zwave_js/begin_rebuilding_routes', entry_id: entryId });
  } catch (e) {
    throw classify(e);
  }
}

export function normaliseZwave(raw: ZwaveRaw, reg: Registries, cfg: Pick<CardConfig, 'zigbee' | 'zwave' | 'labels'>): MeshGraph {
  const warnings: string[] = [];
  const nodes = new Map<string, MeshNode>();
  const devByNode = new Map<number, ZwaveDevice>();
  const nodeByDev = new Map<string, number>();
  for (const d of raw.devices) {
    const n = zwaveNodeId(d);
    if (n !== null && !devByNode.has(n)) { devByNode.set(n, d); nodeByDev.set(d.id, n); }
  }
  const entsOf = (devId?: string) => (raw.entities ?? []).filter((e) => devId && e.device_id === devId).map((e) => ({ entity_id: e.entity_id }));
  const ctrlNode = raw.ownNodeId ?? raw.nodes.find((n) => n.is_controller_node)?.node_id ?? null;
  const root = ctrlNode != null ? zid(ctrlNode) : null;

  for (const s of raw.nodes) {
    const nid = Number(s.node_id);
    const d = devByNode.get(nid);
    const isRoot = nid === ctrlNode;
    if (!d && !isRoot) continue;
    const id = zid(nid);
    const name = isRoot ? 'Controller' : d?.name_by_user || d?.name || `Node ${nid}`;
    const lr = nid >= 256;
    const routing = !!s.is_routing && !lr;
    const st = raw.stats[nid];
    const { area, floor } = reg.area(d?.area_id);
    const ents = entsOf(d?.id);
    nodes.set(id, {
      id, protocol: 'zwave', role: isRoot ? 'root' : routing ? 'router' : 'end',
      roleDetail: isRoot ? 'controller' : `${routing ? 'routing' : 'non-routing'}${lr ? ' · long range' : ''}`,
      name, label: labelFor(name, [d?.id, String(nid)], cfg.labels), prefix: isRoot ? d?.name_by_user || d?.name || undefined : prefixOf(name) || undefined,
      deviceId: d?.id, area, floor, available: !dead(s.status),
      kind: isRoot ? 'coord' : zigbeeKind({ device_type: routing ? 'Router' : 'EndDevice', user_given_name: name, entities: ents }, raw.states ?? {}),
      model: d?.model ?? undefined, manufacturer: d?.manufacturer ?? undefined,
      hw: { rssi: zwRaw(st?.rssi) != null ? Number(st!.rssi) : undefined },
      hasNeighbourTable: !!(st?.lwr || st?.nlwr),
      zwave: { nodeId: nid, longRange: lr },
    });
  }
  if (!root || !nodes.has(root)) warnings.push('No Z-Wave controller found');

  // Links and uplinks from the routes.
  let unknown = 0;
  const E = new Map<string, MeshLink>();
  const parentOf = new Map<string, { parent: string; raw: number }[]>();
  const addLink = (a: string, b: string, rssi: number | null | undefined) => {
    const r = zwRaw(rssi);
    const k = linkKey(a, b);
    let l = E.get(k);
    if (!l) E.set(k, (l = { a: a < b ? a : b, b: a < b ? b : a, raw: -1, quality: 'unknown', views: [] }));
    if (r != null) {
      l.raw = Math.max(l.raw, r);
      l.views.push({ from: a, to: b, lqi: r, rssi: Number(rssi) });
    }
    return l.raw;
  };
  for (const n of nodes.values()) {
    if (n.role === 'root' || !root) continue;
    const st = raw.stats[n.zwave!.nodeId];
    const take = (route: ZwaveRoute | null | undefined, main: boolean): boolean => {
      if (!route) return false;
      const reps = (route.repeaters ?? []).map((d) => nodeByDev.get(d));
      if (reps.some((r) => r === undefined || !nodes.has(zid(r)))) { unknown++; return false; }
      const hops = [root, ...reps.map((r) => zid(r!)), n.id];
      const rr = route.repeater_rssi ?? [];
      let last = -1;
      for (let i = 0; i + 1 < hops.length; i++) last = addLink(hops[i], hops[i + 1], i === 0 ? route.rssi : rr[i - 1]);
      const ids = hops.slice(1, -1);
      if (main) {
        n.zwave!.lwr = ids;
        if (route.protocol_data_rate != null) n.zwave!.dataRate = RATE[route.protocol_data_rate];
        const fb = (route.route_failed_between ?? []).map((d) => nodeByDev.get(d));
        if (fb.length === 2 && fb.every((x) => x !== undefined)) n.zwave!.failedBetween = [zid(fb[0]!), zid(fb[1]!)];
      } else n.zwave!.nlwr = ids;
      parentOf.set(n.id, [...(parentOf.get(n.id) ?? []), { parent: hops[hops.length - 2], raw: last }]);
      return true;
    };
    take(st?.lwr, true);
    take(st?.nlwr, false);
  }
  const links = [...E.values()];
  for (const l of links) l.quality = quality('zwave', l.raw, cfg);

  // Routers: the last working route is the uplink; the route before it only when there is no LWR.
  // End devices: the same parent as their own route; topology picks the best candidate, so keep just one.
  const routes: MeshRoute[] = [];
  const childOf = new Map<string, { parent: string; raw: number }[]>();
  for (const [id, ps] of parentOf) {
    const n = nodes.get(id)!;
    if (n.role === 'router') routes.push({ from: id, nextHop: ps[0].parent, source: 'route-table' });
    else childOf.set(id, [ps[0]]);
  }
  const noRoute = [...nodes.values()].filter((n) => n.role !== 'root' && !parentOf.has(n.id)).length;
  if (noRoute) warnings.push(`${noRoute} Z-Wave node${noRoute === 1 ? ' has' : 's have'} no route statistics yet`);

  return {
    protocol: 'zwave',
    rootIds: root && nodes.has(root) ? [root] : [],
    nodes, links, routes, childOf,
    unknownNeighbours: unknown,
    fetchedAt: new Date(),
    warnings,
  };
}
