// Battery level (1.6): from the device's battery entity in Home Assistant. A numeric sensor with device_class battery wins;
// else a binary_sensor with device_class battery (on = low). Unavailable or non-numeric states are ignored.
import type { HomeAssistant } from './types';

export interface Battery { pct: number | null; low: boolean }
type Hass = Pick<HomeAssistant, 'entities' | 'states'>;

const BAT_ID = /^(binary_)?sensor\./;
const idxMemo = new WeakMap<object, Map<string, string[]>>();

/** Battery-capable entity ids (sensor / binary_sensor) per device, built once per entity registry. */
function index(hass: Hass): Map<string, string[]> {
  const ents = hass.entities ?? {};
  let m = idxMemo.get(ents);
  if (!m) {
    m = new Map();
    for (const e of Object.values(ents)) {
      if (!e.device_id || !BAT_ID.test(e.entity_id)) continue;
      const l = m.get(e.device_id);
      if (l) l.push(e.entity_id); else m.set(e.device_id, [e.entity_id]);
    }
    idxMemo.set(ents, m);
  }
  return m;
}

export function batteryOf(hass: Hass, deviceId: string | undefined, low: number): Battery | null {
  if (!deviceId) return null;
  let bin: Battery | null = null;
  for (const id of index(hass).get(deviceId) ?? []) {
    const s = hass.states[id];
    if (!s || s.attributes?.device_class !== 'battery') continue;
    if (id.startsWith('sensor.')) {
      const pct = s.state.trim() === '' ? NaN : Number(s.state);
      if (Number.isFinite(pct)) return { pct, low: pct <= low };
    } else if (s.state === 'on' || s.state === 'off') {
      bin = { pct: null, low: s.state === 'on' };
    }
  }
  return bin;
}

/** A fingerprint of every battery entity's state (1.6): the card re-renders when it changes, not on every state change. */
export function batteryKey(hass: Hass): string {
  const out: string[] = [];
  for (const ids of index(hass).values())
    for (const id of ids) { const s = hass.states[id]; if (s?.attributes?.device_class === 'battery') out.push(`${id}=${s.state}`); }
  return out.join('|');
}
