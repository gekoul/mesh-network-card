// Wi-Fi overlap hint (1.4): a 2.4 GHz Wi-Fi channel is 20 MHz wide, a Zigbee/Thread channel 2 MHz, 5 MHz apart from 11
// (2405 MHz) to 26 (2480 MHz). They overlap when the centres are less than 12 MHz apart: Wi-Fi 1 covers Zigbee 11–14,
// Wi-Fi 6 covers 16–19, Wi-Fi 11 covers 21–24.
import type { CardConfig, HomeAssistant } from './types';

export const zigbeeMHz = (ch: number) => 2405 + 5 * (ch - 11);
export const wifiMHz = (ch: number) => (ch === 14 ? 2484 : 2407 + 5 * ch);
export const overlaps = (zigbee: number, wifi: number) => Math.abs(zigbeeMHz(zigbee) - wifiMHz(wifi)) < 12;

export interface WifiChannel { ch: number; from?: string }

const SENSOR = /^sensor\.\w*wi_?fi_channel$/;

/** Configured Wi-Fi channels, plus any sensor named *wifi_channel / *wi_fi_channel reporting one. */
export function wifiChannels(cfg: Pick<CardConfig, 'wifi_channels'>, states: HomeAssistant['states'] | undefined): WifiChannel[] {
  const out = new Map<number, WifiChannel>();
  for (const ch of cfg.wifi_channels ?? []) out.set(ch, { ch });
  for (const [id, s] of Object.entries(states ?? {})) {
    if (!SENSOR.test(id)) continue;
    const ch = Number(s.state);
    if (!Number.isInteger(ch) || ch < 1 || ch > 14 || out.has(ch)) continue;
    out.set(ch, { ch, from: String(s.attributes?.friendly_name ?? id) });
  }
  return [...out.values()].sort((a, b) => a.ch - b.ch);
}

const PREFERRED = [15, 20, 25, 26, 11, 12, 13, 14, 16, 17, 18, 19, 21, 22, 23, 24];

export interface ChannelHint { channel: number; overlap: WifiChannel[]; clear: number[] }

/** The Wi-Fi channels this mesh channel overlaps, and up to three that overlap none of them; null when it overlaps none. */
export function channelHint(channel: number | undefined, wifi: WifiChannel[]): ChannelHint | null {
  if (channel == null || channel < 11 || channel > 26 || !wifi.length) return null;
  const overlap = wifi.filter((w) => overlaps(channel, w.ch));
  if (!overlap.length) return null;
  const clear = PREFERRED.filter((c) => wifi.every((w) => !overlaps(c, w.ch))).slice(0, 3);
  return { channel, overlap, clear };
}
