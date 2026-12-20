// Battery level (1.6): from the device's battery entity in Home Assistant. A numeric sensor with device_class battery wins;
// else a binary_sensor with device_class battery (on = low). Unavailable or non-numeric states are ignored.
import type { HomeAssistant } from './types';

export interface Battery { pct: number | null; low: boolean }

export function batteryOf(hass: Pick<HomeAssistant, 'entities' | 'states'>, deviceId: string | undefined, low: number): Battery | null {
  if (!deviceId) return null;
  let bin: Battery | null = null;
  for (const e of Object.values(hass.entities ?? {})) {
    if (e.device_id !== deviceId) continue;
    const s = hass.states[e.entity_id];
    if (!s || s.attributes?.device_class !== 'battery') continue;
    if (e.entity_id.startsWith('sensor.')) {
      const pct = s.state.trim() === '' ? NaN : Number(s.state);
      if (Number.isFinite(pct)) return { pct, low: pct <= low };
    } else if (e.entity_id.startsWith('binary_sensor.') && (s.state === 'on' || s.state === 'off')) {
      bin = { pct: null, low: s.state === 'on' };
    }
  }
  return bin;
}
