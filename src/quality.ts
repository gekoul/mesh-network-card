import type { Protocol, Quality } from './model';
import type { CardConfig } from './types';

type Cfg = Pick<CardConfig, 'zigbee'> & Partial<Pick<CardConfig, 'zwave' | 'thread'>>;

/** Z-Wave raw link values are RSSI + this offset, so every protocol has raw ≥ 0 and "higher is better" (1.4). */
export const ZW_OFFSET = 110;
export const ZW_DEFAULTS = { good_rssi: -75, weak_rssi: -88, min_rssi: -95 };
/** dBm → the raw value links carry; null for Z-Wave JS's "not available" codes (125–127) and nonsense. */
export function zwRaw(rssi: unknown): number | null {
  const n = typeof rssi === 'number' ? rssi : rssi == null || rssi === '' ? NaN : Number(rssi);
  if (!Number.isFinite(n) || n >= 0 || n < -ZW_OFFSET) return null;
  return n + ZW_OFFSET;
}

/** Per-protocol scale: thresholds on the raw value, the bar's full value, and how a raw value is written. */
export interface Scale { good: number; weak: number; min: number; max: number; unit: string; text: (raw: number) => string }

export function scaleOf(protocol: Protocol, cfg: Cfg): Scale {
  if (protocol === 'zwave') {
    const z = { ...ZW_DEFAULTS, ...(cfg.zwave ?? {}) };
    return { good: z.good_rssi + ZW_OFFSET, weak: z.weak_rssi + ZW_OFFSET, min: z.min_rssi + ZW_OFFSET, max: 70, unit: 'dBm', text: (r) => `${r - ZW_OFFSET}` };
  }
  if (protocol === 'thread') return { good: 3, weak: 2, min: cfg.thread?.min_lqi ?? 1, max: 3, unit: 'LQI', text: String };
  return { good: cfg.zigbee.good_lqi, weak: cfg.zigbee.weak_lqi, min: cfg.zigbee.min_lqi, max: 255, unit: 'LQI', text: String };
}

/** One colour scale for every protocol (spec §4.6). Raw values stay visible next to it. */
export function quality(protocol: Protocol, raw: number | null | undefined, cfg: Cfg): Quality {
  if (raw == null || raw < 0 || Number.isNaN(raw)) return 'unknown';
  const s = scaleOf(protocol, cfg);
  return raw >= s.good ? 'good' : raw >= s.weak ? 'fair' : 'poor';
}
