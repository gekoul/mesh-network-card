import type { Protocol, Quality } from './model';
import type { CardConfig } from './types';

/** One colour scale for both protocols (spec §4.6). Raw values stay visible next to it. */
export function quality(protocol: Protocol, raw: number | null | undefined, cfg: Pick<CardConfig, 'zigbee'>): Quality {
  if (raw == null || raw < 0 || Number.isNaN(raw)) return 'unknown';
  if (protocol === 'zigbee') return raw >= cfg.zigbee.good_lqi ? 'good' : raw >= cfg.zigbee.weak_lqi ? 'fair' : 'poor';
  return raw >= 3 ? 'good' : raw >= 2 ? 'fair' : 'poor';
}
