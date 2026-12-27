// Trends (1.6): what got worse since the last earlier day the card saw, and devices that keep changing parent.
// Pure over one network view plus the browser's link history and parent store.
import { lastHistoryDay, linkAvgOn } from './history';
import type { Quality } from './model';
import { changesIn7d, countedParent, lastParentDay, parentOn } from './parents';
import type { CardConfig } from './types';
import { qOf, type NetView } from './views/common';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export interface Change { id: string; band?: { from: Quality; to: Quality }; parent?: { from: string | null; to: string | null } }

const RANK: Partial<Record<Quality, number>> = { good: 0, fair: 1, poor: 2 };

/** Uplinks that dropped a band and counted parents that changed, against the latest earlier day with data. */
export function changesSince(v: NetView, cfg: CardConfig, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): { day: number | null; items: Change[] } {
  const days = [lastHistoryDay(v.net, now, storage), lastParentDay(v.net, now, storage)].filter((d): d is number => d !== null);
  if (!days.length) return { day: null, items: [] };
  const day = Math.max(...days);
  const items: Change[] = [];
  for (const [id, n] of v.g.nodes) {
    if (n.role === 'root') continue;
    const c: Change = { id };
    const p = v.topo.parent.get(id);
    if (p) {
      const before = linkAvgOn(v.net, id, p, day, storage);
      const raw = v.topo.plqi.get(id);
      if (before !== undefined && raw !== undefined && raw >= 0) {
        const from = qOf(v, before, cfg), to = qOf(v, raw, cfg);
        if (RANK[from] !== undefined && RANK[to] !== undefined && RANK[to]! > RANK[from]!) c.band = { from, to };
      }
    }
    const cp = countedParent(v, id);
    if (cp !== undefined) {
      const was = parentOn(v.net, id, day, now, storage);
      if (was !== undefined && was !== cp) c.parent = { from: was, to: cp };
    }
    if (c.band || c.parent) items.push(c);
  }
  const order = (c: Change) => (c.band?.to === 'poor' ? 0 : c.band ? 1 : 2);
  const label = (id: string) => v.g.nodes.get(id)?.label ?? id;
  items.sort((a, b) => order(a) - order(b) || label(a.id).localeCompare(label(b.id)));
  return { day, items };
}

/** Devices with at least stability.min_changes counted parent changes seen in the last 7 days, most first. */
export function unstableDevices(v: NetView, cfg: CardConfig, now = Date.now(), storage: Storage | undefined = globalThis.localStorage): { id: string; n: number }[] {
  const out: { id: string; n: number }[] = [];
  for (const id of v.g.nodes.keys()) {
    if (countedParent(v, id) === undefined) continue;
    const n = changesIn7d(v.net, id, now, storage);
    if (n >= cfg.stability.min_changes) out.push({ id, n });
  }
  return out.sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
}
