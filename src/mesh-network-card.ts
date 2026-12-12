import { LitElement, css, html, type PropertyValues } from 'lit';
import { normaliseConfig } from './config';
import { localizer } from './localize';
import type { CardConfig, HomeAssistant } from './types';

declare const __VERSION__: string;
export const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : '0.0.0';
export const TAG = 'mesh-network-card';

export class MeshNetworkCard extends LitElement {
  static override properties = { hass: { attribute: false }, _config: { state: true } };

  hass?: HomeAssistant;
  private _config?: CardConfig;

  static getStubConfig() {
    return { networks: ['zigbee', 'thread'] };
  }

  setConfig(raw: unknown) {
    const { config, warnings } = normaliseConfig(raw);
    for (const w of warnings) console.warn(`${TAG}: ${w}`);
    this._config = config;
  }

  getCardSize() {
    return 8;
  }

  getGridOptions() {
    return { columns: 'full', rows: 8, min_rows: 4 };
  }

  protected override shouldUpdate(changed: PropertyValues) {
    // hass changes on every state change in the house; until views exist only language matters.
    if (changed.has('_config')) return true;
    const old = changed.get('hass') as HomeAssistant | undefined;
    return !old || old.language !== this.hass?.language || old.locale?.language !== this.hass?.locale?.language;
  }

  protected override render() {
    if (!this._config) return html``;
    const t = localizer(this.hass, this._config.language);
    const list = this._config.networks ? this._config.networks.map((n) => t(n)).join(', ') : t('detected');
    return html`<ha-card>
      <div class="head">${t('title')}</div>
      <div class="body">
        <p>${t('scaffold', { version: VERSION })}</p>
        <p class="sec">${t('networks', { list })}</p>
      </div>
    </ha-card>`;
  }

  static override styles = css`
    :host { display: block; }
    ha-card { padding: 16px; color: var(--primary-text-color); }
    .head { font-size: 1.1em; font-weight: 600; margin-bottom: 8px; }
    .body p { margin: 4px 0; }
    .sec { color: var(--secondary-text-color); }
  `;
}

if (!customElements.get(TAG)) customElements.define(TAG, MeshNetworkCard);

const w = window as unknown as { customCards?: Array<Record<string, unknown>> };
w.customCards = w.customCards || [];
if (!w.customCards.some((c) => c.type === TAG)) {
  w.customCards.push({
    type: TAG,
    name: 'Mesh Network Card',
    description: 'Zigbee and Thread mesh: tree and circle views, routes, link quality and backups',
    preview: false,
    documentationURL: 'https://github.com/gekoul/mesh-network-card',
  });
}
console.info(`%c MESH-NETWORK-CARD %c ${VERSION} `, 'background:#2563d9;color:#fff;font-weight:700', 'background:#e8eefc;color:#2563d9');
