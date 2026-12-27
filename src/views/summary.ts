// Health summary (1.8): what a narrow card shows with layout auto. The state of each network, the devices that need
// attention, and one button to the full card.
import { html, nothing } from 'lit';
import type { Localize } from '../localize';
import type { NetState } from '../load';
import type { MeshNode } from '../model';
import type { CardConfig, Network } from '../types';
import { offTip } from './info';
import { qOf, QINK, rawText, type NetView } from './common';

/** Below NARROW the summary, from WIDE the full card. The gap is wider than a scrollbar: the full card can make the page
 *  scroll, which narrows the card, and with one threshold it would flip back and forth. */
const NARROW = 600, WIDE = 640;
export const narrowNext = (was: boolean, width: number) => (width <= 0 ? was : width < NARROW ? true : width >= WIDE ? false : was);

export interface Attention { id: string; view: NetView; node: MeshNode; kind: 'offline' | 'hidden' | 'poor'; raw: number }
const RANK = { offline: 0, hidden: 1, poor: 2 };

/** Devices worth a look, each once: offline, then no route, then a poor link; routers first, as others depend on them. */
export function attention(views: NetView[], cfg: CardConfig): Attention[] {
  const out: Attention[] = [];
  for (const view of views) {
    const hidden = new Set(view.topo.hidden);
    for (const node of view.g.nodes.values()) {
      const raw = view.topo.plqi.get(node.id) ?? -1;
      const kind = !node.available ? 'offline' : hidden.has(node.id) ? 'hidden'
        : view.topo.parent.get(node.id) && qOf(view, raw, cfg) === 'poor' ? 'poor' : null;
      if (kind) out.push({ id: node.id, view, node, kind, raw });
    }
  }
  const end = (a: Attention) => (a.node.role === 'end' ? 1 : 0);
  return out.sort((a, b) => RANK[a.kind] - RANK[b.kind] || end(a) - end(b) || a.node.label.localeCompare(b.node.label));
}

const ROWS = 3;

export interface SummaryCtx {
  t: Localize;
  lang: string;
  cfg: CardConfig;
  nets: Network[];
  state: Partial<Record<Network, NetState>>;
  /** Error messages, and the scan button Zigbee2MQTT needs. */
  banners: unknown;
  /** Opens full screen, on a device when one was tapped. */
  onOpen: (a?: Attention) => void;
}

export function renderSummary(views: NetView[], c: SummaryCtx) {
  const { t } = c;
  const items = attention(views, c.cfg);
  const waiting = c.nets.some((n) => !c.state[n]?.graph && c.state[n]?.status !== 'error');
  const unsure = c.nets.some((n) => c.state[n]?.status === 'error') || views.some((v) => v.g.warnings.length);
  const head = items.length ? t('sum_attention', { n: items.length }) : waiting ? t('c_loading') : unsure ? t('c_warn') : t('c_ok');
  return html`<ha-card class="summary">
    <div><div class="sumtitle">${t('title')}</div>
      <div class="sumhead ${!items.length && !waiting && !unsure ? 'ok' : ''}" role="status">${head}</div></div>
    ${c.banners}
    <div>${c.nets.map((n) => netRow(n, c))}</div>
    ${views.flatMap((v) => v.g.warnings).map((w) => html`<div class="sumwarn">${w}</div>`)}
    ${items.length
      ? html`<div class="sumlist">${items.slice(0, ROWS).map((a) => row(a, c))}
          ${items.length > ROWS ? html`<button class="summore" @click=${() => c.onOpen()}>${t('more_n', { n: items.length - ROWS })}</button>` : nothing}</div>`
      : nothing}
    <button class="sumopen" @click=${() => c.onOpen()}><ha-icon .icon=${'mdi:fullscreen'}></ha-icon>${t('sum_open')}</button>
  </ha-card>`;
}

function netRow(n: Network, c: SummaryCtx) {
  const { t } = c;
  const s = c.state[n];
  const st = s?.topo?.stats;
  if (!st) return html`<div class="sumnet"><b>${t(n)}</b><span class=${s?.status === 'error' ? 'sumstate' : 'sumstate loading'}>${t(s?.status === 'error' ? 'c_error' : 'c_loading')}</span></div>`;
  const bad = [st.weakUplinks ? t('c_weak', { n: st.weakUplinks }) : '', st.offline ? t('s_offline', { n: st.offline }) : '', st.hidden ? t('s_hidden', { n: st.hidden }) : ''].filter(Boolean);
  return html`<div class="sumnet"><b>${t(n)}</b>
    <span class="sumstate" style="color:${QINK(bad.length ? 'poor' : 'good')}">${bad.length ? bad.join(' · ') : t('c_ok')}</span>
    <small>${t('s_routers', { n: st.routers })} · ${t('s_ends', { n: st.ends })}</small></div>`;
}

function row(a: Attention, c: SummaryCtx) {
  const { t } = c;
  const why = a.kind === 'offline' ? offTip(a.node, c) : a.kind === 'hidden' ? t('w_hidden') : t('sum_poor');
  return html`<button class="sumrow" data-net=${a.view.net} @click=${() => c.onOpen(a)}>
    <i class="sumdot ${a.kind}" aria-hidden="true"></i>
    <span class="sumtext"><span class="sumname">${a.node.label}</span><small>${why}${a.node.area ? ` · ${a.node.area.name}` : ''}</small></span>
    ${a.kind === 'poor' ? html`<b style="color:${QINK('poor')}">${rawText(a.raw, a.view, c.cfg)}</b>` : nothing}
    <ha-icon .icon=${'mdi:chevron-right'}></ha-icon></button>`;
}
