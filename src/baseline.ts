// Before/after baseline (1.6): a snapshot of each network's uplinks, stored in Home Assistant's system-wide frontend store
// (frontend/set_system_data, administrators, HA 2025.12+), so every browser and every user sees the same one (George,
// 2026-12-20). Compare marks devices whose uplink band rose or fell and those with a new parent.
import type { Quality } from './model';
import type { CardConfig, HomeAssistant, Network } from './types';
import { qOf, type NetView } from './views/common';
import { countedParent } from './parents';

export const BASELINE_KEY = 'mesh-network-card:baseline:v1';

export interface NetSnapshot {
  savedAt: string;
  /** links[id] = [parent, raw]; raw -1 when there was no reading. */
  links: Record<string, [string | null, number]>;
  weak: number;
  offline: number;
}
export type Baseline = Partial<Record<Network, NetSnapshot>>;

export interface Diff {
  better: string[];
  worse: string[];
  moved: string[];
  added: number;
  gone: number;
  weak: [number, number];
  offline: [number, number];
  since: string;
}

type Hass = Pick<HomeAssistant, 'callWS'>;

export function snapshot(v: NetView, _cfg: CardConfig, now = new Date()): NetSnapshot {
  const links: NetSnapshot['links'] = {};
  for (const [id, n] of v.g.nodes) if (n.role !== 'root') links[id] = [v.topo.parent.get(id) ?? null, v.topo.plqi.get(id) ?? -1];
  return { savedAt: now.toISOString(), links, weak: v.topo.stats.weakUplinks, offline: v.topo.stats.offline };
}

/** The stored baseline; {} when none is saved; null when Home Assistant cannot store one (older than 2025.12) or the read failed. */
export async function readBaseline(hass: Hass): Promise<Baseline | null> {
  try {
    const r = await hass.callWS<{ value: unknown }>({ type: 'frontend/get_system_data', key: BASELINE_KEY });
    const v = r?.value;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Baseline) : {};
  } catch {
    return null;
  }
}

async function write(hass: Hass, value: Baseline): Promise<Baseline> {
  await hass.callWS({ type: 'frontend/set_system_data', key: BASELINE_KEY, value });
  return value;
}

export const saveBaseline = (hass: Hass, base: Baseline, net: Network, snap: NetSnapshot) => write(hass, { ...base, [net]: snap });

export function clearBaseline(hass: Hass, base: Baseline, net: Network): Promise<Baseline> {
  const next = { ...base };
  delete next[net];
  return write(hass, next);
}

const RANK: Partial<Record<Quality, number>> = { good: 0, fair: 1, poor: 2 };

export function compareBaseline(v: NetView, snap: NetSnapshot, cfg: CardConfig): Diff {
  const d: Diff = { better: [], worse: [], moved: [], added: 0, gone: 0, weak: [snap.weak, v.topo.stats.weakUplinks], offline: [snap.offline, v.topo.stats.offline], since: snap.savedAt };
  for (const [id, n] of v.g.nodes) {
    if (n.role === 'root') continue;
    const was = snap.links[id];
    if (!was) { d.added++; continue; }
    const a = RANK[qOf(v, was[1] >= 0 ? was[1] : undefined, cfg)], b = RANK[qOf(v, v.topo.plqi.get(id) ?? -1, cfg)];
    if (a !== undefined && b !== undefined) { if (b < a) d.better.push(id); else if (b > a) d.worse.push(id); }
    // Only parents that count (end devices, Z-Wave nodes, not inferred, seen now and then): routers' next hops shift on their own.
    const p = countedParent(v, id);
    if (p !== undefined && was[0] != null && p !== was[0]) d.moved.push(id);
  }
  for (const id of Object.keys(snap.links)) if (!v.g.nodes.has(id)) d.gone++;
  return d;
}
