// Live availability (1.2): a node greys out as soon as HA marks all of its device's entities unavailable, between loads.
import type { MeshGraph, MeshNode } from './model';
import type { HomeAssistant } from './types';

type States = HomeAssistant['states'];
type Entities = NonNullable<HomeAssistant['entities']>;

/** Entity ids per device id. */
export function entitiesByDevice(entities: Entities | undefined): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const e of Object.values(entities ?? {})) {
    if (!e.device_id) continue;
    const l = m.get(e.device_id);
    if (l) l.push(e.entity_id);
    else m.set(e.device_id, [e.entity_id]);
  }
  return m;
}

/** True when every entity with a state is unavailable; null when none has a state (disabled, or not loaded yet). */
export function allUnavailable(ents: string[], states: States): boolean | null {
  let seen = false;
  for (const id of ents) {
    const s = states[id];
    if (!s) continue;
    seen = true;
    if (s.state !== 'unavailable') return false;
  }
  return seen ? true : null;
}

/** The latest last_changed among these entities: for an unavailable device, when it went. */
export function lastChanged(ents: string[], states: States): string | undefined {
  let best: string | undefined, bestT = -Infinity;
  for (const id of ents) {
    const c = states[id]?.last_changed;
    const t = c ? Date.parse(c) : NaN;
    if (Number.isFinite(t) && t > bestT) { bestT = t; best = c; }
  }
  return best;
}

/**
 * Availability as loaded, corrected by what changed in HA since. The card trusts the integration's own answer at load time;
 * only a change in the entities' states after that flips a node. A device whose entities already disagreed with the
 * integration at load (rare) keeps the integration's answer until the next load.
 */
export function effective(loaded: boolean, atLoad: boolean | null, now: boolean | null): boolean {
  if (now === null || atLoad === null || now === atLoad) return loaded;
  return !now;
}

interface Base { node: MeshNode; ents: string[]; loaded: boolean; atLoad: boolean | null }

export class LiveAvailability {
  private byDev = new Map<string, string[]>();
  private entRef: unknown;
  private base: Base[] = [];
  /** A device's entity ids (from hass.entities, as of the last load). */
  entitiesOf(deviceId: string | undefined): string[] {
    return (deviceId && this.byDev.get(deviceId)) || [];
  }

  /** Ids of the nodes offline now, as one string: compared on every hass update. */
  key = '';

  /** After a load: remember each node's loaded availability and its entities' state at that moment. */
  /** Returns whether live state changed any node's availability. */
  reset(graphs: MeshGraph[], hass: HomeAssistant): boolean {
    if (hass.entities !== this.entRef) {
      this.entRef = hass.entities;
      this.byDev = entitiesByDevice(hass.entities);
    }
    this.base = [];
    for (const g of graphs) for (const n of g.nodes.values()) {
      if (!n.deviceId) continue;
      const ents = this.byDev.get(n.deviceId) ?? [];
      if (!ents.length) continue;
      this.base.push({ node: n, ents, loaded: n.available, atLoad: allUnavailable(ents, hass.states) });
    }
    return this.apply(hass.states);
  }

  /** The key for these states, without changing anything. */
  keyFor(states: States): string {
    let k = '';
    for (const b of this.base) if (!effective(b.loaded, b.atLoad, allUnavailable(b.ents, states))) k += b.node.id + ',';
    return k;
  }

  /** Sets available and offlineSince on the nodes; returns whether any availability changed. */
  apply(states: States): boolean {
    let changed = false;
    for (const b of this.base) {
      const a = effective(b.loaded, b.atLoad, allUnavailable(b.ents, states));
      if (a !== b.node.available) { b.node.available = a; changed = true; }
      b.node.offlineSince = a ? undefined : b.node.hw?.lastSeen ?? lastChanged(b.ents, states);
    }
    this.key = this.keyFor(states);
    return changed;
  }
}

/** "3 days", "5 hours", "12 minutes" in the user's language. */
export function duration(ms: number, lang: string): string {
  const min = Math.max(1, Math.round(ms / 60000));
  const [n, unit] = min < 60 ? [min, 'minute'] : min < 48 * 60 ? [Math.round(min / 60), 'hour'] : [Math.round(min / 1440), 'day'];
  try {
    return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'long' }).format(n);
  } catch {
    return `${n} ${unit}${n === 1 ? '' : 's'}`;
  }
}

/** Milliseconds since an ISO time; a time without a zone is local time, as ZHA's last_seen. */
export function since(iso: string | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, now - t) : null;
}
