// Loads one network end to end: registries, adapter fetch, normalise, topology.
import { AdapterError, classify, type AdapterErrorCode } from './adapters/errors';
import { fetchThread, normaliseThread } from './adapters/thread';
import { fetchZha, normaliseZha, rescanZha } from './adapters/zha';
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
}

export async function fetchRegistries(hass: HomeAssistant): Promise<Registries> {
  const [areas, floors] = await Promise.all([
    hass.areas ? Promise.resolve(Object.values(hass.areas) as AreaEntry[]) : hass.callWS<AreaEntry[]>({ type: 'config/area_registry/list' }).catch(() => []),
    hass.floors ? Promise.resolve(Object.values(hass.floors) as FloorEntry[]) : hass.callWS<FloorEntry[]>({ type: 'config/floor_registry/list' }).catch(() => []),
  ]);
  return buildRegistries(areas ?? [], floors ?? []);
}

/** Networks to show: the configured ones, or those whose integration is loaded. */
export function detectNetworks(hass: HomeAssistant, cfg: CardConfig): Network[] {
  if (cfg.networks) return cfg.networks;
  const comps = hass.config?.components;
  if (!comps) return ['zigbee', 'thread'];
  const out: Network[] = [];
  if (comps.includes('zha')) out.push('zigbee');
  if (comps.includes('matter')) out.push('thread');
  return out.length ? out : ['zigbee'];
}

export async function loadNetwork(hass: HomeAssistant, net: Network, cfg: CardConfig, reg: Registries): Promise<NetState> {
  if (hass.user && hass.user.is_admin === false)
    return { status: 'error', error: { code: 'admin_required', message: 'admin_required' } };
  try {
    let graph: MeshGraph;
    if (net === 'zigbee') graph = normaliseZha(await fetchZha(hass), reg, cfg, hass.states);
    else graph = normaliseThread(await fetchThread(hass, cfg), reg, cfg);
    if (!graph.nodes.size) return { status: 'error', error: { code: 'not_loaded', message: 'empty' } };
    return { status: 'ok', graph, topo: computeTopology(graph, cfg), fetchedAt: new Date() };
  } catch (e) {
    const err = e instanceof AdapterError ? e : classify(e);
    return { status: 'error', error: { code: err.code, message: err.message } };
  }
}

export { rescanZha };
