// Info panel (spec §6.4): network facts when nothing is selected, node details when one is.
import { html, nothing } from 'lit';
import type { Key } from '../localize';
import { duration, since } from '../live';
import { linkKey, type MeshNode } from '../model';
import { childCount, childLimit, isBusy, minLqi, pathToRoot, qOf, QINK, rawText, type NetView, type ViewCtx } from './common';

/** How long an offline node has been gone, or '' when unknown. */
export function offFor(n: MeshNode, c: Pick<ViewCtx, 'lang'>): string {
  const ms = since(n.offlineSince ?? n.hw?.lastSeen);
  return ms == null ? '' : duration(ms, c.lang);
}
/** Tooltip for an offline node: "Offline for 3 days", or just "offline". */
export function offTip(n: MeshNode, c: Pick<ViewCtx, 'lang' | 't'>): string {
  const d = offFor(n, c);
  return d ? c.t('offline_for_n', { time: d }) : c.t('offline');
}

/** In-app navigation, as HA's own links do: no full page reload. Modified clicks open a new tab as usual. */
function navigate(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  history.pushState(null, '', (e.currentTarget as HTMLAnchorElement).getAttribute('href'));
  window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
}

export function renderInfo(views: NetView[], c: ViewCtx, onClose?: () => void) {
  const id = c.pin ?? c.hover;
  const v = id ? views.find((x) => x.g.nodes.has(id)) : undefined;
  const close = onClose ? html`<button class="x" aria-label=${c.t('close')} @click=${onClose}>✕</button>` : nothing;
  if (!v || !id) return html`<div class="info overview">${close}${views.map((x) => overview(x, c, views.length > 1))}</div>`;
  return html`<div class="info node">${close}${node(v, id, c)}</div>`;
}

function overview(v: NetView, c: ViewCtx, titled: boolean) {
  const floorName = new Map<string, string>();
  for (const n of v.g.nodes.values()) if (n.floor) floorName.set(n.floor.id, n.floor.name);
  const fname = (k: string) => (k === 'none' ? c.t('no_floor') : floorName.get(k) ?? k);
  const matrix = Object.entries(v.topo.stats.floorMatrix).sort((a, b) => b[1] - a[1]);
  const net = v.g.network;
  const parts = net?.partitions ?? [];
  return html`<section>
    ${titled ? html`<h4>${c.t(v.net)}</h4>` : nothing}
    <div class="k">${c.t('uplinks_by_floor')}</div>
    ${matrix.map(([k, n]) => {
      const [a, b] = k.split('→');
      return html`<div class="kv"><span>${fname(a)} ${a !== b ? '⇅' : '→'} ${fname(b)}</span><b>${n}</b></div>`;
    })}
    ${v.net === 'thread'
      ? html`<div class="k">${c.t('network')}</div>
          ${net?.name ? html`<div class="kv"><span>${c.t('net_name')}</span><b>${net.name}</b></div>` : nothing}
          ${net?.channel != null ? html`<div class="kv"><span>${c.t('channel')}</span><b>${net.channel}</b></div>` : nothing}
          <div class="kv"><span>${c.t('border_routers')}</span><b>${v.g.rootIds.length}</b></div>
          ${parts.length > 1
            ? html`<div class="k">${c.t('partitions')}</div>${parts.map((p) => html`<div class="kv"><span>${p.id}${p.hasRoot ? ` · ${c.t('has_br')}` : ''}</span><b>${c.t('leader_n', { n: p.leaderRouterId ?? '?' })} · ${p.nodes.length}</b></div>`)}`
            : nothing}`
      : nothing}
    ${offlineList(v, c)}
    ${v.g.warnings.map((w) => html`<div class="warn">${w}</div>`)}
  </section>`;
}

/** Offline devices, longest gone first (1.2). */
function offlineList(v: NetView, c: ViewCtx) {
  const off = [...v.g.nodes.values()].filter((n) => !n.available);
  if (!off.length) return nothing;
  const age = (n: MeshNode) => since(n.offlineSince ?? n.hw?.lastSeen) ?? -1;
  off.sort((a, b) => age(b) - age(a) || a.label.localeCompare(b.label));
  return html`<div class="k">${c.t('offline_devices_n', { n: off.length })}</div>
    ${off.map((n) => html`<div class="kv link" role="button" tabindex="0" @click=${() => c.onPin(n.id)}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onPin(n.id); } }}><span class="offtxt">${n.label}</span><b>${offFor(n, c) || '–'}</b></div>`)}`;
}

function node(v: NetView, id: string, c: ViewCtx) {
  const n = v.g.nodes.get(id)!;
  const t = c.t;
  const p = v.topo.parent.get(id) ?? null;
  const raw = v.topo.plqi.get(id);
  const qq = qOf(v, raw, c.cfg);
  const hops = v.topo.hops.get(id);
  const path = pathToRoot(v, id);
  const link = p ? v.g.links.find((l) => linkKey(l.a, l.b) === linkKey(id, p)) : undefined;
  const lab = (x: string) => v.g.nodes.get(x)?.label ?? x;
  const min = minLqi(v, c.cfg);
  const backups = (v.topo.backups.get(id) ?? []).filter((b) => b.raw >= min).slice(0, 6);
  const ends = v.topo.ends.get(id) ?? [];
  let routersBehind = 0;
  const walk = (x: string) => (v.topo.kids.get(x) ?? []).forEach((y) => { routersBehind++; walk(y); });
  walk(id);
  const meta = [n.prefix && n.prefix !== n.label ? n.prefix : '', n.area?.name, n.floor?.name, n.roleDetail ?? t(`role_${n.role}` as Key)].filter(Boolean).join(' · ');
  const model = [n.model, n.manufacturer].filter(Boolean).join(' · ');
  const warns: string[] = [];
  if (!n.available) warns.push(t('w_offline'));
  if (isBusy(v, id, c.cfg)) warns.push(t('w_busy', { max: childLimit(v, c.cfg) }));
  if (n.role !== 'root' && !n.hasNeighbourTable && v.net === 'thread') warns.push(t('w_no_table'));
  if (v.topo.inferred.has(id)) warns.push(t('w_inferred'));
  if (n.role !== 'root' && !p) warns.push(n.role === 'end' ? t('w_orphan') : t('w_hidden'));

  return html`<h4 title=${n.name}>${n.label}</h4>
    <div class="sub">${meta}</div>
    ${model ? html`<div class="sub">${model}</div>` : nothing}
    ${n.role !== 'root'
      ? html`<div class="kv"><span>${t('hops')}</span><b>${hops ?? '–'}</b></div>
        <div class="kv"><span>${t('uplink')}</span><b style="color:${QINK(qq)}">${rawText(raw)} · ${t(`q_${qq}` as Key)}</b></div>
        ${n.role === 'router' && p
          ? html`<div class="kv"><span>${t('route_source')}</span><b>${v.topo.inferred.has(id) ? t('inferred') : t('reported')}</b></div>`
          : nothing}`
      : nothing}
    ${path.length > 1
      ? html`<div class="k">${t('route')}</div><div class="route">${path.map((x, i) => {
          const nx = path[i + 1];
          const cross = nx && v.g.nodes.get(x)?.floor?.id !== v.g.nodes.get(nx)?.floor?.id;
          return html`<span>${lab(x)}</span>${nx ? html`<i>${cross ? ' ⇅ ' : ' → '}</i>` : nothing}`;
        })}</div>`
      : nothing}
    ${link
      ? html`<div class="k">${t('link_reports')}</div>${link.views.map((w) => html`<div class="kv"><span>${lab(w.from)} → ${lab(w.to)}</span><b>${t('lqi')} ${w.lqi}${
          w.rssi != null ? ` · ${w.rssi} dBm` : ''}${w.frameErrorRate != null ? ` · ${t('fer')} ${w.frameErrorRate}%` : ''}</b></div>`)}`
      : nothing}
    ${!n.available && offFor(n, c) ? html`<div class="kv"><span>${t('offline_for')}</span><b class="offtxt">${offFor(n, c)}</b></div>` : nothing}
    ${n.role !== 'end' ? load(v, id, c) : nothing}
    ${n.hw && (n.hw.lqi != null || n.hw.rssi != null)
      ? html`<div class="kv"><span>${t('last_message')}</span><b>${n.hw.lqi != null ? `${t('lqi')} ${n.hw.lqi}` : ''}${n.hw.rssi != null ? ` · ${n.hw.rssi} dBm` : ''}</b></div>`
      : nothing}
    ${backups.length
      ? html`<div class="k">${t('backups')}</div>${backups.map((b) => html`<div class="kv link" @click=${() => c.onPin(b.id)}><span>${lab(b.id)}</span><b style="color:${QINK(qOf(v, b.raw, c.cfg))}">${b.raw}</b></div>`)}`
      : nothing}
    ${ends.length
      ? html`<div class="k">${t('end_devices_n', { n: ends.length })}</div><div class="list">${ends.map((e) => html`<a @click=${() => c.onPin(e)} class=${v.g.nodes.get(e)!.available ? '' : 'offtxt'}>${lab(e)}</a>`)}</div>`
      : nothing}
    ${routersBehind ? html`<div class="kv"><span>${t('routers_behind')}</span><b>${routersBehind}</b></div>` : nothing}
    ${warns.map((w) => html`<div class="warn">${w}</div>`)}
    ${n.deviceId ? html`<a class="open" href=${`/config/devices/device/${encodeURIComponent(n.deviceId)}`} @click=${navigate}>${t('open_device')}</a>` : nothing}`;
}

/** End devices under a router against its limit, as a bar (1.2). The root shows only the count. */
function load(v: NetView, id: string, c: ViewCtx) {
  const n = childCount(v, id);
  if (v.g.nodes.get(id)!.role === 'root') return nothing;
  const max = childLimit(v, c.cfg);
  const pct = Math.min(100, Math.round((100 * n) / max));
  const col = n >= max ? 'var(--error-color, #E24B4A)' : pct >= 75 ? 'var(--warning-color, #EF9F27)' : 'var(--success-color, #1D9E75)';
  return html`<div class="kv"><span>${c.t('load')}</span><b>${n} / ${max}</b></div>
    <div class="loadbar" role="meter" aria-label=${c.t('load')} aria-valuemin="0" aria-valuemax=${max} aria-valuenow=${n}><i style="width:${pct}%;background:${col}"></i></div>`;
}
