// Visual editor (spec §7): ha-form selectors. Labels and floor colours stay YAML-only in v1.
import { html, LitElement, type TemplateResult } from 'lit';
import { DEFAULTS, HIDE_KEYS, NETWORKS, VIEWS } from './config';
import { detect, type Detection } from './detect';
import { knownLanguage, languageOf, LANGUAGES, loadLanguage, localizer, ready, type Key, type Localize } from './localize';
import type { HomeAssistant } from './types';

export const EDITOR_TAG = 'mesh-network-card-editor';

type Raw = Record<string, any>;
const SUBS = ['zigbee', 'thread', 'zwave'] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The config to emit after a form change: every key the user had keeps its value; a key the form only shows
 * with its default (or empty) is left out, so the YAML stays as short as the user wrote it.
 */
export function editorValue(original: Raw, form: Raw): Raw {
  const out: Raw = { ...original };
  for (let [k, v] of Object.entries(form)) {
    if ((SUBS as readonly string[]).includes(k)) {
      const sub: Raw = { ...(original[k] ?? {}) };
      for (const [sk, sv] of Object.entries((v ?? {}) as Raw)) {
        const dflt = (DEFAULTS[k as (typeof SUBS)[number]] as Raw)[sk];
        if (sk in sub || !(sv === undefined || sv === '' || same(sv, dflt))) sub[sk] = sv;
      }
      for (const sk of Object.keys(sub)) if (sub[sk] === undefined || sub[sk] === '') delete sub[sk];
      if (Object.keys(sub).length) out[k] = sub;
      else delete out[k];
      continue;
    }
    if (k === 'language') {
      if (v === undefined || v === '' || v === 'auto') delete out[k];
      else if (v !== shownLanguage(original[k])) out[k] = v; // unchanged: keep the user's word (pt-BR)
      continue;
    }
    if (k === 'wifi_channels' && Array.isArray(v)) v = v.map(Number);
    if (k === 'default_network' && v === 'all' && original[k] === 'both') v = 'both'; // unchanged: keep the user's word
    const dflt = (DEFAULTS as Raw)[k];
    const empty = v === undefined || v === '' || (Array.isArray(v) && !v.length);
    if (k in original ? empty : empty || same(v, dflt)) delete out[k];
    else out[k] = v;
  }
  return out;
}

const shownLanguage = (l: unknown) => knownLanguage(l) ?? 'auto';

/** What the form shows: the config over its defaults. */
export function formData(config: Raw): Raw {
  const d: Raw = { ...DEFAULTS, ...config };
  for (const s of SUBS) d[s] = { ...DEFAULTS[s], ...(config[s] ?? {}) };
  if (d.networks === null) delete d.networks;
  if (d.default_network === null) delete d.default_network;
  if (d.default_network === 'both') d.default_network = 'all'; // 1.5.1: the editor writes "all"; "both" still works
  d.language = shownLanguage(config.language);
  d.wifi_channels = (Array.isArray(d.wifi_channels) ? d.wifi_channels : []).map(String);
  if (d.zigbee.z2m_topic === null) delete d.zigbee.z2m_topic;
  return d;
}

const opts = (t: Localize, keys: string[], prefix = '') => keys.map((k) => ({ value: k, label: t(`${prefix}${k}` as Key) }));
const num = (min: number, max: number, unit?: string) => ({ number: { min, max, mode: 'box', ...(unit ? { unit_of_measurement: unit } : {}) } });

export function editorSchema(t: Localize, detected: string[]) {
  const nets = detected.length ? detected : NETWORKS;
  return [
    { name: 'language', selector: { select: { mode: 'dropdown', options: [{ value: 'auto', label: t('lang_auto') }, ...Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))] } } },
    { name: 'networks', selector: { select: { multiple: true, options: opts(t, nets) } } },
    {
      type: 'grid',
      name: '',
      schema: [
        { name: 'default_network', selector: { select: { mode: 'dropdown', options: [...opts(t, nets), ...(nets.length > 1 ? [{ value: 'all', label: t(nets.length > 2 ? 'all' : 'both') }] : [])] } } },
        { name: 'default_view', selector: { select: { mode: 'dropdown', options: opts(t, VIEWS) } } },
        { name: 'layout', selector: { select: { mode: 'dropdown', options: opts(t, ['auto', 'full', 'compact'], 'lay_') } } },
        { name: 'tap_path', selector: { text: {} } },
        { name: 'height', selector: { text: {} } },
        { name: 'refresh_interval', selector: num(60, 3600, 's') },
        { name: 'backups_on_hover', selector: num(0, 10) },
        { name: 'circle_max_labels', selector: num(0, 500) },
        { name: 'battery_low', selector: num(0, 100, '%') },
      ],
    },
    { name: 'wifi_channels', selector: { select: { multiple: true, mode: 'dropdown', options: Array.from({ length: 13 }, (_, i) => String(i + 1)) } } },
    { name: 'show_backups', selector: { boolean: {} } },
    { name: 'remember_state', selector: { boolean: {} } },
    {
      type: 'expandable',
      name: 'zigbee',
      title: t('zigbee'),
      schema: [
        {
          type: 'grid',
          name: '',
          schema: [
            { name: 'good_lqi', selector: num(0, 255) },
            { name: 'weak_lqi', selector: num(0, 255) },
            { name: 'min_lqi', selector: num(0, 255) },
            { name: 'rescan_delay', selector: num(30, 600, 's') },
            { name: 'max_children', selector: num(1, 64) },
          ],
        },
        { name: 'source', selector: { select: { mode: 'dropdown', options: opts(t, ['auto', 'zha', 'zigbee2mqtt'], 'src_') } } },
        { name: 'z2m_topic', selector: { text: {} } },
      ],
    },
    {
      type: 'expandable',
      name: 'thread',
      title: t('thread'),
      schema: [
        { name: 'min_lqi', selector: num(0, 3) },
        { name: 'max_children', selector: num(1, 64) },
        { name: 'border_router_name', selector: { text: {} } },
        { name: 'border_router_area', selector: { area: {} } },
      ],
    },
    {
      type: 'expandable',
      name: 'zwave',
      title: t('zwave'),
      schema: [
        {
          type: 'grid',
          name: '',
          schema: [
            { name: 'good_rssi', selector: num(-110, -20, 'dBm') },
            { name: 'weak_rssi', selector: num(-110, -20, 'dBm') },
            { name: 'min_rssi', selector: num(-110, -20, 'dBm') },
            { name: 'max_children', selector: num(1, 232) },
          ],
        },
      ],
    },
    { name: 'hide', selector: { select: { multiple: true, options: opts(t, HIDE_KEYS, 'h_') } } },
  ];
}

/** The editor's "Found:" line: networks the card draws, then those planned. */
export function detectedText(t: Localize, det: Detection): string {
  if (!det.known) return '';
  const list = [...det.ready.map((n) => t(n)), ...det.later.map((n) => `${t(n)} (${t('planned')})`)];
  return list.length ? t('ed_detected', { list: list.join(', ') }) : t('ed_detected_none');
}

export class MeshNetworkCardEditor extends LitElement {
  static override properties = { hass: { attribute: false }, _config: { state: true } };
  hass?: HomeAssistant;
  private _config: Raw = {};

  setConfig(config: Raw) {
    this._config = config;
  }

  protected override render(): TemplateResult {
    if (!this.hass) return html``;
    const lang = languageOf(this.hass);
    if (!ready(lang)) loadLanguage(lang).then(() => this.requestUpdate());
    const t = localizer(this.hass);
    const det = detect(this.hass);
    const found = detectedText(t, det);
    return html`${found ? html`<p class="found" style="margin:0 0 12px;font-size:13px;color:var(--secondary-text-color)">${found}</p>` : ''}
    <ha-form
      .hass=${this.hass}
      .data=${formData(this._config)}
      .schema=${editorSchema(t, det.known ? det.ready : [])}
      .computeLabel=${(s: { name: string }) => t(`ed_${s.name}` as Key)}
      @value-changed=${this._changed}
    ></ha-form>`;
  }

  private _changed(ev: CustomEvent<{ value: Raw }>) {
    ev.stopPropagation();
    const config = editorValue(this._config, ev.detail.value);
    this._config = config;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }
}

if (typeof customElements !== 'undefined' && !customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, MeshNetworkCardEditor);
