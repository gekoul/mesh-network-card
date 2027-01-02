// Loads one network end to end: registries, adapter fetch, normalise, topology.
import { AdapterError, classify, type AdapterErrorCode } from './adapters/errors';
import { fetchThread, normaliseThread } from './adapters/thread';
import { fetchZ2m, normaliseZ2m } from './adapters/z2m';
import { fetchZha, normaliseZha, rescanZha } from './adapters/zha';
import { fetchZwave, normaliseZwave } from './adapters/zwave';
import type { MeshGraph } from './model';
import { buildRegistries, type AreaEntry, type FloorEntry, type Registries } from './registries';
import { computeTopology, type Topology } from './topology';
import type { CardConfig, HomeAssistant, Network } from './types';

export interface NetState {
  status: 'loading' | 'ok' | 'error';
  graph?: MeshGraph;
  topo?: Topology;
  error?: { code: AdapterErrorCode; message: string };
  fetchedAt?: Date;
  /** Z-Wave: the config entry, for "rebuild routes". */
  entryId?: string;
}

export async function fetchRegistries(hass: HomeAssistant): Promise<Registries> {
  const [areas, floors] = await Promise.all([
    hass.areas ? Promise.resolve(Object.values(hass.areas) as AreaEntry[]) : hass.callWS<AreaEntry[]>({ type: 'config/area_registry/list' }).catch(() => []),
    hass.floors ? Promise.resolve(Object.values(hass.floors) as FloorEntry[]) : hass.callWS<FloorEntry[]>({ type: 'config/floor_registry/list' }).catch(() => []),
  ]);
  return buildRegistries(areas ?? [], floors ?? []);
}

/** Where Zigbee comes from: as configured; auto = ZHA when loaded (or when HA does not say), else Zigbee2MQTT. */
export function zigbeeSource(hass: Pick<HomeAssistant, 'config'> | undefined, cfg: Pick<CardConfig, 'zigbee'>): 'zha' | 'zigbee2mqtt' {
  if (cfg.zigbee.source !== 'auto') return cfg.zigbee.source;
  const c = hass?.config?.components;
  return !c || c.includes('zha') ? 'zha' : 'zigbee2mqtt';
}

/** `alone`: a Zigbee coordinator without devices is a network to show (the starter guide begins there, 1.16). */
export async function loadNetwork(hass: HomeAssistant, net: Network, cfg: CardConfig, reg: Registries, alone = false): Promise<NetState> {
  if (hass.user && hass.user.is_admin === false)
    return { status: 'error', error: { code: 'admin_required', message: 'admin_required' } };
  try {
    let graph: MeshGraph;
    let entryId: string | undefined;
    if (net === 'zigbee' && zigbeeSource(hass, cfg) === 'zha') {
      const [devs, ns] = await Promise.all([
        fetchZha(hass),
        hass.callWS<{ settings?: { network_info?: { channel?: number } } }>({ type: 'zha/network/settings' }).catch(() => null),
      ]);
      graph = normaliseZha(devs, reg, cfg, hass.states);
      const ch = ns?.settings?.network_info?.channel;
      graph.network = { ...graph.network, source: 'zha', channel: typeof ch === 'number' ? ch : undefined };
    } else if (net === 'zigbee') {
      const { cache, devices } = await fetchZ2m(hass, cfg);
      graph = normaliseZ2m(cache, devices, reg, cfg, hass.entities ? Object.values(hass.entities) : [], hass.states);
    } else if (net === 'zwave') {
      const raw = await fetchZwave(hass, cfg);
      entryId = raw.entryId;
      graph = normaliseZwave(raw, reg, cfg);
    } else graph = normaliseThread(await fetchThread(hass, cfg), reg, cfg);
    // Only a coordinator, controller or border router (a fresh install, Matter with no Thread devices yet) counts as empty.
    if (![...graph.nodes.keys()].some((id) => !graph.rootIds.includes(id)) && !graph.others?.length && !(alone && net === 'zigbee' && graph.rootIds.length))
      return { status: 'error', error: { code: 'not_loaded', message: 'empty' } };
    const fetchedAt = graph.network?.source === 'zigbee2mqtt' ? graph.fetchedAt : new Date();
    return { status: 'ok', graph, topo: computeTopology(graph, cfg), fetchedAt, entryId };
  } catch (e) {
    const err = e instanceof AdapterError ? e : classify(e);
    return { status: 'error', error: { code: err.code, message: err.message } };
  }
}

export { rescanZha };
