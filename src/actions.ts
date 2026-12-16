// Device actions (1.3): administrators only. Identify and Reconfigure on Zigbee (ZHA), Ping and Re-interview on Matter,
// Ping and Rebuild routes on Z-Wave (1.4). Nothing that removes or re-pairs. Changes to the device ask for confirmation first.
import type { MeshNode } from './model';
import type { HomeAssistant } from './types';

export type ActionKind = 'identify' | 'reconfigure' | 'ping' | 'interview' | 'zwping' | 'rebuild';
export const NEEDS_CONFIRM: ActionKind[] = ['reconfigure', 'interview', 'rebuild'];

/** ZHA's identify button for a device: button.<name>_identify. */
export const identifyEntity = (ents: string[]) => ents.find((e) => e.startsWith('button.') && e.endsWith('_identify'));

/** A firmware update entity of the device that is on (an update is available). */
export const updateEntity = (ents: string[], states: HomeAssistant['states']) =>
  ents.find((e) => e.startsWith('update.') && states[e]?.state === 'on');

/** The actions offered for a node. Roots get none: the coordinator and border router are managed elsewhere. */
export function actionsFor(n: MeshNode, ents: string[]): ActionKind[] {
  if (n.role === 'root' || !n.deviceId) return [];
  if (n.protocol === 'zigbee') {
    const id: ActionKind[] = identifyEntity(ents) ? ['identify'] : [];
    // Reconfigure is ZHA's command; Zigbee2MQTT devices are not offered it.
    return n.source === 'zigbee2mqtt' ? id : [...id, 'reconfigure'];
  }
  if (n.protocol === 'zwave') return ['zwping', 'rebuild'];
  return ['ping', 'interview'];
}

/** The action under way in the info panel. */
export interface ActState { id: string; kind: ActionKind; phase: 'confirm' | 'busy' | 'done' | 'error'; result?: ActionResult; text?: string }

export interface ActionResult { key: 'act_ok_identify' | 'act_ok_reconfigure' | 'act_ok_ping' | 'act_no_reply' | 'act_ok_interview' | 'act_ok_zwping' | 'act_ok_rebuild' | 'act_rebuild_failed'; params?: Record<string, number> }

/** Runs one action. Throws with Home Assistant's message on failure. */
export async function runAction(hass: HomeAssistant, kind: ActionKind, n: MeshNode, ents: string[]): Promise<ActionResult> {
  switch (kind) {
    case 'identify': {
      const entity_id = identifyEntity(ents);
      if (!entity_id) throw new Error('no identify button');
      await hass.callWS({ type: 'call_service', domain: 'button', service: 'press', target: { entity_id } });
      return { key: 'act_ok_identify' };
    }
    case 'reconfigure': {
      // ZHA reports progress as events on this subscription; the card only starts it and lets go after two minutes.
      const ieee = n.id.replace(/^zigbee:/, '');
      if (!hass.connection) throw new Error('no websocket connection');
      const unsub = await hass.connection.subscribeMessage(() => undefined, { type: 'zha/devices/reconfigure', ieee });
      setTimeout(() => { try { unsub(); } catch { /* already closed */ } }, 120_000);
      return { key: 'act_ok_reconfigure' };
    }
    case 'ping': {
      const r = await hass.callWS<Record<string, boolean>>({ type: 'matter/ping_node', device_id: n.deviceId });
      const all = Object.values(r ?? {});
      const ok = all.filter(Boolean).length;
      return ok ? { key: 'act_ok_ping', params: { ok, n: all.length } } : { key: 'act_no_reply' };
    }
    case 'interview':
      await hass.callWS({ type: 'matter/interview_node', device_id: n.deviceId });
      return { key: 'act_ok_interview' };
    case 'zwping': {
      // Z-Wave JS's ping button entity when there is one, otherwise the node's own ping command.
      const btn = ents.find((e) => e.startsWith('button.') && e.endsWith('_ping'));
      if (btn) await hass.callWS({ type: 'call_service', domain: 'button', service: 'press', target: { entity_id: btn } });
      else await hass.callWS({ type: 'call_service', domain: 'zwave_js', service: 'ping', target: { device_id: n.deviceId } });
      return { key: 'act_ok_zwping' };
    }
    case 'rebuild': {
      const ok = await hass.callWS<boolean>({ type: 'zwave_js/rebuild_node_routes', device_id: n.deviceId });
      return { key: ok === false ? 'act_rebuild_failed' : 'act_ok_rebuild' };
    }
  }
}
