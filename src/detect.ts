// Finds the mesh networks this Home Assistant has, from the integrations it has loaded (spec §7, 1.1).
// Detection needs no administrator rights and no websocket call: it reads hass.config.components and hass.states.
import type { CardConfig, HomeAssistant, Network } from './types';

/** Networks found that the card cannot draw yet. */
export type Later = 'zwave' | 'zigbee2mqtt';

export interface Detection {
  /** Networks the card can draw, in display order. */
  ready: Network[];
  /** Found, support planned. */
  later: Later[];
  /** A Thread border router is set up, but the Matter integration the card reads Thread devices through is not. */
  threadWithoutMatter: boolean;
  /** False when Home Assistant did not say which integrations are loaded (very old versions): everything is tried. */
  known: boolean;
}

// Zigbee2MQTT's bridge entity: binary_sensor.<base topic>_bridge_connection_state (base topic "zigbee2mqtt" by default).
const Z2M_BRIDGE = /^binary_sensor\.\w*bridge_connection_state$/;

export function detect(hass: Pick<HomeAssistant, 'config' | 'states'> | undefined): Detection {
  const comps = hass?.config?.components;
  if (!comps) return { ready: ['zigbee', 'thread'], later: [], threadWithoutMatter: false, known: false };
  const has = (d: string) => comps.includes(d);
  const ready: Network[] = [];
  if (has('zha')) ready.push('zigbee');
  if (has('matter')) ready.push('thread');
  const later: Later[] = [];
  if (has('zwave_js')) later.push('zwave');
  if (has('mqtt') && Object.keys(hass?.states ?? {}).some((id) => Z2M_BRIDGE.test(id))) later.push('zigbee2mqtt');
  return { ready, later, threadWithoutMatter: !has('matter') && (has('otbr') || has('thread')), known: true };
}

/** The networks to try: the configured ones, or those detected. Auto-detected networks that turn out empty are hidden later. */
export function candidates(det: Detection, cfg: Pick<CardConfig, 'networks'>): Network[] {
  return cfg.networks ?? det.ready;
}

/** A key that changes when the loaded integrations change, so the card can detect again without a page reload. */
export function componentsKey(hass: Pick<HomeAssistant, 'config'> | undefined): string {
  const c = hass?.config?.components;
  return c ? ['zha', 'matter', 'otbr', 'thread', 'zwave_js', 'mqtt'].filter((d) => c.includes(d)).join(',') || '-' : '';
}
