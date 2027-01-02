// Info panel (spec §6.4): network facts when nothing is selected, node details when one is.
import { html, nothing, svg } from 'lit';
import type { Key } from '../localize';
import { actionsFor, NEEDS_CONFIRM, updateEntity } from '../actions';
import { adviseRouters, singlePoints, weakReasons } from '../analysis';
import { duration, since } from '../live';
import { linkKey, type MeshNode } from '../model';
import { linkHistory } from '../history';
import { parentTimeline } from '../parents';
import type { Network } from '../types';
import { busyCount, childCount, childLimit, dayName, isBusy, minLqi, pathToRoot, qOf, QCOL, QINK, rawText, type NetView, type ViewCtx } from './common';
import { roomsOverview } from './rooms';
import { guideBox } from './guide';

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
  if (!v || !id) {
    const all = views.map((x) => overview(x, c, views.length > 1));
    return html`<div class="info overview">${close}${c.guide?.box ? guideBox(c.guide, c) : nothing}${c.room ? html`${roomsOverview(views, c)}<details class="whole"><summary>${c.t('rm_net')}</summary>${all}</details>` : all}</div>`;
  }
  return html`<div class="info node">${close}${node(v, id, c)}</div>`;
}

function overview(v: NetView, c: ViewCtx, titled: boolean) {
  const floorName = new Map<string, string>();
  for (const n of v.g.nodes.values()) if (n.floor) floorName.set(n.floor.id, n.floor.name);
  const fname = (k: string) => (k === 'none' ? c.t('no_floor') : floorName.get(k) ?? k);
  const matrix = Object.entries(v.topo.stats.floorMatrix).sort((a, b) => b[1] - a[1]);
  const net = v.g.network;
  const parts = net?.partitions ?? [];
  const st = v.topo.stats;
  const tile = (n: number, key: Key, cls = '') => html`<div class=${n ? cls : ''}><b>${n}</b><span>${c.t(key)}</span></div>`;
  const wifiNote = c.wifiNote[v.net] ? html`<div class="note ch-note">${c.wifiNote[v.net]}</div>` : nothing;
  return html`<section>
    ${titled ? html`<h4>${c.t(v.net)}</h4>` : nothing}
    <div class="stats">
      ${tile(st.routers, 'st_routers')}${tile(st.ends, 'st_ends')}${tile(st.weakUplinks, 'st_weak', 'warnv')}${tile(st.offline, 'st_offline', 'badv')}
    </div>
    ${baselineBlock(v, c)}
    ${changedList(v, c)}
    ${unstableList(v, c)}
    ${batteryList(v, c)}
    ${strandedList(v, c)}
    ${routeFacts(v, c)}
    <div class="k">${c.t('uplinks_by_floor')}</div>
    ${matrix.map(([k, n]) => {
      const [a, b] = k.split('→');
      return html`<div class="kv"><span>${fname(a)} ${a !== b ? '⇅' : '→'} ${fname(b)}</span><b>${n}</b></div>`;
    })}
    ${v.net === 'zigbee' && (net?.channel != null || net?.source)
      ? html`<div class="k">${c.t('network')}</div>
          ${net?.source ? html`<div class="kv"><span>${c.t('source')}</span><b>${net.source === 'zigbee2mqtt' ? c.t('zigbee2mqtt') : 'ZHA'}</b></div>` : nothing}
          ${net?.channel != null ? html`<div class="kv"><span>${c.t('channel')}</span><b>${net.channel}</b></div>` : nothing}${wifiNote}`
      : nothing}
    ${v.net === 'thread'
      ? html`<div class="k">${c.t('network')}</div>
          ${net?.name ? html`<div class="kv"><span>${c.t('net_name')}</span><b>${net.name}</b></div>` : nothing}
          ${net?.channel != null ? html`<div class="kv"><span>${c.t('channel')}</span><b>${net.channel}</b></div>` : nothing}${wifiNote}
          <div class="kv"><span>${c.t('border_routers')}</span><b>${v.g.rootIds.length}</b></div>
          ${v.g.rootIds.length === 1 && !c.cfg.hide.includes('border_router_note') ? html`<div class="note br-note">${c.t('br_note')}</div>` : nothing}
          ${parts.length > 1
            ? html`<div class="k">${c.t('partitions')}</div>${parts.map((p) => html`<div class="kv"><span>${p.id}${p.hasRoot ? ` · ${c.t('has_br')}` : ''}</span><b>${c.t('leader_n', { n: p.leaderRouterId ?? '?' })} · ${p.nodes.length}</b></div>`)}`
            : nothing}
          ${net?.stalePartitionReports
            ? html`<div class="kv" title=${c.t('stale_parts_tip')}><span>${c.t('stale_parts')}</span><b>${net.stalePartitionReports}</b></div>`
            : nothing}`
      : nothing}
    ${spofList(v, c)}
    ${adviceList(v, c)}
    ${offlineList(v, c)}
    ${othersList(v, c)}
    ${v.g.warnings.map((w) => html`<div class="warn">${w}</div>`)}
  </section>`;
}

/** A list of devices that pin on tap, at most 8 rows unless told otherwise (1.6). */
function pinList(cls: string, rows: { id: string; label: string; right: string; title?: string }[], c: ViewCtx, max = 8) {
  return html`${rows.slice(0, max).map((r) => html`<div class="kv link ${cls}" role="button" tabindex="0" title=${r.title ?? nothing} @click=${() => c.onPin(r.id)}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onPin(r.id); } }}><span>${r.label}</span><b>${r.right}</b></div>`)}
    ${rows.length > max ? html`<div class="sub">${c.t('more_n', { n: rows.length - max })}</div>` : nothing}`;
}

const labelOf = (v: NetView, id: string | null) => (id ? v.g.nodes.get(id)?.label ?? id : '–');

/** End devices without a parent and routers without a route, by name (1.8.2). The circle does not draw the former. */
function strandedList(v: NetView, c: ViewCtx) {
  const rows = (ids: string[]) => ids.map((id) => v.g.nodes.get(id)!).map((n) => ({ id: n.id, label: n.label, right: n.available ? n.area?.name ?? '' : c.t('offline') }));
  const part = (key: Key, ids: string[]) => (ids.length ? html`<div class="k">${c.t(key)} (${ids.length})</div>${pinList('noparent', rows(ids), c, 20)}` : nothing);
  return html`${part('no_parent', [...v.topo.orphans])}${part('no_route', [...v.topo.hidden])}`;
}

/** The facts of the summary rows that no other block shows (1.8.2). */
function routeFacts(v: NetView, c: ViewCtx) {
  const s = v.topo.stats, busy = busyCount(v, c.cfg);
  const kv = (label: string, value: unknown, tip?: string) => html`<div class="kv" title=${tip ?? nothing}><span>${label}</span><b>${value}</b></div>`;
  return html`<div class="k">${c.t('routes')}</div>
    ${kv(c.t(`f_direct_${v.net}` as Key), s.direct)}
    ${kv(c.t('f_deepest'), c.t('hops_n', { n: s.deepest }))}
    ${kv(c.t('f_cross'), c.t('f_of', { n: s.crossFloor, m: s.routers }))}
    ${busy ? kv(c.t('f_busy'), busy, c.t('s_busy_tip', { max: c.cfg[v.net].max_children })) : nothing}
    ${s.unknownNeighbours ? kv(c.t('f_unknown'), s.unknownNeighbours) : nothing}`;
}

/** Changed since the last earlier day (1.6). */
function changedList(v: NetView, c: ViewCtx) {
  const tr = c.trend[v.net];
  if (c.cfg.hide.includes('changes') || !tr?.day || !tr.items.length) return nothing;
  const day = dayName(tr.day, c);
  return html`<div class="k">${c.t('chg_since_n', { day, n: tr.items.length })}</div>
    ${pinList('chg', tr.items.map((x) => ({
      id: x.id, label: labelOf(v, x.id),
      right: x.band ? `${c.t(`q_${x.band.from}` as Key)} → ${c.t(`q_${x.band.to}` as Key)}` : c.t('chg_parent_short'),
    })), c)}`;
}

/** Devices that keep changing parent (1.6). */
function unstableList(v: NetView, c: ViewCtx) {
  const u = c.trend[v.net]?.unstable ?? [];
  if (c.cfg.hide.includes('unstable') || !u.length) return nothing;
  return html`<div class="k" title=${c.t('unstable_tip')}>${c.t('unstable_n', { n: u.length })}</div>
    ${pinList('unst', u.map((x) => ({ id: x.id, label: labelOf(v, x.id), right: c.t('changes_n', { n: x.n }) })), c)}`;
}

/** Devices whose battery is low (1.6), lowest first. */
function batteryList(v: NetView, c: ViewCtx) {
  if (c.cfg.hide.includes('batteries')) return nothing;
  const low = [...v.g.nodes.values()].map((n) => ({ n, b: c.bat(n.deviceId) })).filter((x) => x.b?.low);
  if (!low.length) return nothing;
  low.sort((a, b) => (a.b!.pct ?? 101) - (b.b!.pct ?? 101) || a.n.label.localeCompare(b.n.label));
  return html`<div class="k">${c.t('bat_low_n', { n: low.length })}</div>
    ${pinList('lowbat', low.map((x) => ({ id: x.n.id, label: x.n.label, right: x.b!.pct != null ? `${x.b!.pct} %` : c.t('bat_low') })), c)}`;
}

/** Save, compare and clear the baseline kept in Home Assistant (1.6). Administrators only. */
function baselineBlock(v: NetView, c: ViewCtx) {
  const b = c.base;
  if (c.cfg.hide.includes('baseline') || !b.data || !c.dev.admin) return nothing;
  const snap = b.data[v.net];
  const date = (iso: string) => new Date(iso).toLocaleDateString(c.lang, { day: 'numeric', month: 'short' });
  const ask = b.ask?.net === v.net ? b.ask : null;
  const btn = (label: string, on: () => void, cls = '') => html`<button class="pill ${cls}" ?disabled=${b.busy} @click=${(e: Event) => { e.stopPropagation(); on(); }}>${label}</button>`;
  const net = v.net as Network;
  if (ask) {
    return html`<div class="k">${c.t('base_title')}</div>
      <div class="sub" role="status">${c.t(ask.kind === 'clear' ? 'base_confirm_clear' : 'base_confirm_save', { date: snap ? date(snap.savedAt) : '' })}</div>
      <div class="tb">${btn(c.t('act_yes'), () => (ask.kind === 'clear' ? b.onClear(net, true) : b.onSave(net, true)), 'on')}${btn(c.t('act_no'), b.onCancel)}</div>`;
  }
  const d = b.compare ? b.diff[v.net] : undefined;
  return html`<div class="k" title=${c.t('base_tip')}>${c.t('base_title')}</div>
    ${snap ? html`<div class="kv"><span>${c.t('base_saved')}</span><b>${date(snap.savedAt)}</b></div>` : nothing}
    ${d ? html`<div class="sub base-sum" role="status">${c.t('base_summary', { date: date(d.since), a: d.weak[0], b: d.weak[1], c: d.offline[0], d: d.offline[1], better: d.better.length, worse: d.worse.length, moved: d.moved.length })}</div>` : nothing}
    ${b.error ? html`<div class="warn">${b.error}</div>` : nothing}
    <div class="tb">${snap
      ? html`${btn(b.compare ? c.t('base_compare_off') : c.t('base_compare'), b.onToggle, b.compare ? 'on' : '')}${btn(c.t('base_resave'), () => b.onSave(net, false))}${btn(c.t('base_clear'), () => b.onClear(net, false))}`
      : btn(c.t('base_save'), () => b.onSave(net, true))}</div>`;
}

/** Battery, what changed since the last earlier day, and the parent timeline of one device (1.6). */
function trendRows(v: NetView, id: string, c: ViewCtx) {
  const n = v.g.nodes.get(id)!;
  const b = c.cfg.hide.includes('batteries') ? null : c.bat(n.deviceId);
  const tr = c.trend[v.net];
  const ch = !c.cfg.hide.includes('changes') && tr?.day != null ? tr.items.find((x) => x.id === id) : undefined;
  const tl = parentTimeline(v.net, id);
  return html`${b ? html`<div class="kv"><span>${c.t('battery')}</span><b class=${b.low ? 'warnc' : ''}>${b.pct != null ? `${b.pct} %` : b.low ? c.t('bat_low') : c.t('bat_ok')}</b></div>` : nothing}
    ${ch?.band ? html`<div class="sub chgline">${c.t('chg_band', { to: c.t(`q_${ch.band.to}` as Key), from: c.t(`q_${ch.band.from}` as Key), day: dayName(tr!.day!, c) })}</div>` : nothing}
    ${ch?.parent ? html`<div class="sub chgline">${c.t('chg_parent', { to: labelOf(v, ch.parent.to), from: labelOf(v, ch.parent.from) })}</div>` : nothing}
    ${tl.length > 1 ? html`<div class="kv timeline"><span>${c.t('parents_7d')}</span><b>${tl.map((p) => `${dayName(p.day, c)} ${labelOf(v, p.parent)}`).join(' → ')}</b></div>` : nothing}`;
}

/** Matter devices on Wi-Fi or Ethernet (1.4): not part of the Thread mesh, listed so the Matter fabric is complete. */
function othersList(v: NetView, c: ViewCtx) {
  const o = v.g.others ?? [];
  if (!o.length) return nothing;
  return html`<div class="k">${c.t('others_n', { n: o.length })}</div>
    ${o.map((x) => html`<a class="kv link other" href=${`/config/devices/device/${encodeURIComponent(x.deviceId)}`} @click=${navigate}
      title=${[x.matterTypes?.join(', '), x.area?.name].filter(Boolean).join(' · ')}>
      <span class=${x.available ? '' : 'offtxt'}>${x.label}</span><b>${c.t(`tr_${x.transport}` as Key)}${x.available ? '' : ` · ${c.t('offline')}`}</b></a>`)}`;
}

/** Last 7 days of a link's daily average (1.4), oldest left. Gaps are days with no reading. */
function sparkline(v: NetView, a: string, b: string, c: ViewCtx) {
  const pts = linkHistory(v.g.protocol, a, b);
  const have = pts.map((p, i) => [i, p] as const).filter((x): x is readonly [number, number] => x[1] != null);
  if (have.length < 2) return nothing;
  const vals = have.map((x) => x[1]);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(1, hi - lo);
  const W = 84, H = 20, x = (i: number) => 2 + (i * (W - 4)) / (pts.length - 1), y = (r: number) => H - 3 - ((r - lo) * (H - 6)) / span;
  // One line through the days with a reading; a missing day is bridged, not drawn as a gap.
  const d = have.map(([i, r], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(' ');
  const last = have[have.length - 1][1], first = have[0][1];
  const trend = last - first;
  const label = c.t('hist_tip', { from: rawText(first, v, c.cfg), to: rawText(last, v, c.cfg), days: pts.length });
  return html`<div class="kv hist"><span>${c.t('hist_7d')}</span>
    <svg class="spark" width=${W} height=${H} viewBox="0 0 ${W} ${H}" role="img" aria-label=${label}><title>${label}</title>
      <path d=${d} style="stroke:${QCOL[qOf(v, last, c.cfg)]}"></path>
      ${have.length ? svg`<circle cx=${x(have[have.length - 1][0])} cy=${y(last)} r="2" style="fill:${QCOL[qOf(v, last, c.cfg)]}"></circle>` : nothing}</svg>
    <b class=${trend < 0 ? 'warnc' : ''}>${trend > 0 ? '▲' : trend < 0 ? '▼' : '='} ${v.net === 'zwave' ? Math.abs(Math.round(trend)) + ' dB' : Math.abs(Math.round(trend))}</b></div>`;
}

/** Z-Wave details (1.4): node id, speed, long range, the route before the last one, and where a route last failed. */
function zwaveBox(v: NetView, n: MeshNode, c: ViewCtx) {
  const z = n.zwave;
  if (!z || n.role === 'root') return nothing;
  const lab = (x: string) => v.g.nodes.get(x)?.label ?? x;
  const ctrl = v.g.rootIds[0];
  const path = (reps: string[]) => [...reps].reverse().map(lab).concat(ctrl ? [lab(ctrl)] : []).join(' → ');
  return html`<div class="kv"><span>${c.t('zw_node')}</span><b>${z.nodeId}${z.longRange ? ` · ${c.t('zw_lr')}` : ''}</b></div>
    ${z.dataRate ? html`<div class="kv"><span>${c.t('zw_speed')}</span><b>${z.dataRate} kbit/s</b></div>` : nothing}
    ${z.nlwr ? html`<div class="kv"><span>${c.t('zw_nlwr')}</span><b>${z.nlwr.length ? path(z.nlwr) : c.t('zw_direct')}</b></div>` : nothing}
    ${z.failedBetween ? html`<div class="warn">${c.t('zw_failed', { a: lab(z.failedBetween[0]), b: lab(z.failedBetween[1]) })}</div>` : nothing}`;
}

/** Offline devices, longest gone first (1.2). */
function offlineList(v: NetView, c: ViewCtx) {
  const off = [...v.g.nodes.values()].filter((n) => !n.available);
  if (!off.length) return nothing;
  const age = (n: MeshNode) => since(n.offlineSince ?? n.hw?.lastSeen) ?? -1;
  off.sort((a, b) => age(b) - age(a) || a.label.localeCompare(b.label));
  return html`<div class="k">${c.t('offline_devices_n', { n: off.length })}</div>
    ${off.map((n) => html`<div class="kv link offi" role="button" tabindex="0" @click=${() => c.onPin(n.id)}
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
  const types = n.matterTypes?.length ? n.matterTypes.join(', ') : '';
  const model = [n.model, n.manufacturer].filter(Boolean).join(' · ');
  const warns: string[] = [];
  if (!n.available) warns.push(t('w_offline'));
  if (isBusy(v, id, c.cfg)) warns.push(t('w_busy', { max: childLimit(v, c.cfg) }));
  if (n.external) warns.push(t('w_external'));
  else if (n.role !== 'root' && !n.hasNeighbourTable && v.net === 'thread') warns.push(t('w_no_table'));
  if (v.topo.inferred.has(id) && !n.external) warns.push(t('w_inferred'));
  if (n.role !== 'root' && !p && !n.external) warns.push(n.role === 'end' ? t('w_orphan') : t('w_hidden'));

  return html`<h4 title=${n.name}>${n.label}</h4>
    <div class="sub">${meta}</div>
    ${types ? html`<div class="sub mtype">${types}</div>` : nothing}
    ${model ? html`<div class="sub">${model}</div>` : nothing}
    ${n.external ? html`<div class="kv"><span>${t('ext_addr')}</span><b>${n.thread?.extAddress}…</b></div>` : nothing}
    ${c.room && p ? html`<div class="kv link through" role="button" tabindex="0" @click=${() => c.onPin(p)}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onPin(p); } }}><span>${t('rm_through')}</span><b>${[lab(p), v.g.nodes.get(p)?.area?.name].filter(Boolean).join(', ')}</b></div>` : nothing}
    ${n.role !== 'root'
      ? html`<div class="kv"><span>${t('hops')}</span><b>${hops ?? '–'}</b></div>
        <div class="kv"><span>${t('uplink')}</span><b style="color:${QINK(qq)}">${rawText(raw, v, c.cfg)} · ${t(`q_${qq}` as Key)}</b></div>
        ${p ? sparkline(v, id, p, c) : nothing}
        ${n.role === 'router' && p
          ? html`<div class="kv"><span>${t('route_source')}</span><b>${v.topo.inferred.has(id) ? t('inferred') : t('reported')}</b></div>`
          : nothing}`
      : nothing}
    ${trendRows(v, id, c)}
    ${zwaveBox(v, n, c)}
    ${why(v, id, c)}
    ${path.length > 1
      ? html`<div class="k">${t('route')}</div><div class="route">${path.map((x, i) => {
          const nx = path[i + 1];
          const cross = nx && v.g.nodes.get(x)?.floor?.id !== v.g.nodes.get(nx)?.floor?.id;
          return html`<span>${lab(x)}</span>${nx ? html`<i>${cross ? ' ⇅ ' : ' → '}</i>` : nothing}`;
        })}</div>`
      : nothing}
    ${link
      ? html`<div class="k">${t('link_reports')}</div>${link.views.map((w) => html`<div class="kv"><span>${lab(w.from)} → ${lab(w.to)}</span><b>${v.net === 'zwave' ? '' : `${t('lqi')} ${w.lqi}`}${
          w.rssi != null ? `${v.net === 'zwave' ? '' : ' · '}${w.rssi} dBm` : ''}${w.frameErrorRate != null ? ` · ${t('fer')} ${w.frameErrorRate}%` : ''}</b></div>`)}`
      : nothing}
    ${!n.available && offFor(n, c) ? html`<div class="kv"><span>${t('offline_for')}</span><b class="offtxt">${offFor(n, c)}</b></div>` : nothing}
    ${n.role !== 'end' ? load(v, id, c) : nothing}
    ${n.hw && (n.hw.lqi != null || n.hw.rssi != null)
      ? html`<div class="kv"><span>${t('last_message')}</span><b>${[n.hw.lqi != null ? `${t('lqi')} ${n.hw.lqi}` : '', n.hw.rssi != null ? `${n.hw.rssi} dBm` : ''].filter(Boolean).join(' · ')}</b></div>`
      : nothing}
    ${backups.length
      ? html`<div class="k">${t('backups')}</div>${backups.map((b) => html`<div class="kv link" @click=${() => c.onPin(b.id)}><span>${lab(b.id)}</span><b style="color:${QINK(qOf(v, b.raw, c.cfg))}">${rawText(b.raw, v, c.cfg)}</b></div>`)}`
      : nothing}
    ${ends.length
      ? html`<div class="k">${t('end_devices_n', { n: ends.length })}</div><div class="list">${ends.map((e) => html`<a @click=${() => c.onPin(e)} class=${v.g.nodes.get(e)!.available ? '' : 'offtxt'}>${lab(e)}</a>`)}</div>`
      : nothing}
    ${routersBehind ? html`<div class="kv"><span>${t('routers_behind')}</span><b>${routersBehind}</b></div>` : nothing}
    ${warns.map((w) => html`<div class="warn">${w}</div>`)}
    ${whatIf(v, id, c)}
    ${deviceBox(v, id, c)}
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

/** Why a fair or poor uplink is weak (1.3): likely causes, each with a tip. */
function why(v: NetView, id: string, c: ViewCtx) {
  const rs = weakReasons(v, id, c.cfg, c.bat);
  if (!rs.length) return nothing;
  return html`<div class="k">${c.t('why_title')}</div>
    <ul class="why">${rs.map((r) => html`<li><b>${c.t(r.key, r.params)}</b><span>${c.t(`${r.key}_tip` as Key, r.params)}</span></li>`)}</ul>`;
}

/** What if this router fails (1.3): a button, and when on, who is cut off, who moves, who must find a new parent. */
function whatIf(v: NetView, id: string, c: ViewCtx) {
  const n = v.g.nodes.get(id)!;
  if (n.role !== 'router' || !n.available || !(v.topo.kids.get(id)?.length || v.topo.ends.get(id)?.length)) return nothing;
  const on = c.whatIf?.id === id;
  const btn = html`<button class="pill wi-btn ${on ? 'on' : ''}" aria-pressed=${on} @click=${(e: Event) => { e.stopPropagation(); c.onWhatIf(on ? null : id); }}>${on ? c.t('wi_clear') : c.t('wi_button')}</button>`;
  if (!on) return html`<div class="tb">${btn}</div>`;
  const { cut, moves, rejoin } = c.whatIf!.imp;
  const lab = (x: string) => v.g.nodes.get(x)?.label ?? x;
  const group = (k: Key, cls: string, ids: string[]) => ids.length
    ? html`<div class="k ${cls}">${c.t(k, { n: ids.length })}</div><div class="list">${ids.map((x) => html`<a class=${cls} @click=${() => c.onPin(x)}>${lab(x)}</a>`)}</div>`
    : nothing;
  return html`<section class="wi" role="status"><div class="k">${c.t('wi_title', { name: n.label })}</div>
    ${!cut.length && !rejoin.length ? html`<div class="sub">${c.t('wi_none')}</div>` : nothing}
    ${group('wi_cut', 'wi-cut', cut)}${group('wi_rejoin', 'wi-rejoin', rejoin)}${group('wi_moves', 'wi-move', moves)}
    <div class="tb">${btn}</div></section>`;
}

/** Routers whose failure would cut others off (1.3), most damage first. */
function spofList(v: NetView, c: ViewCtx) {
  const sp = [...singlePoints(v, c.cfg)].sort((a, b) => b[1].cut.length - a[1].cut.length);
  if (!sp.length) return nothing;
  const lab = (x: string) => v.g.nodes.get(x)?.label ?? x;
  return html`<div class="k">${c.t('spof_title', { n: sp.length })}</div>
    ${sp.slice(0, 8).map(([id, imp]) => html`<div class="kv link" role="button" tabindex="0" title=${c.t('spof_tip')}
      @click=${() => { c.onPin(id); c.onWhatIf(id); }}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onPin(id); c.onWhatIf(id); } }}>
      <span>${lab(id)}</span><b>${c.t('spof_n', { n: imp.cut.length })}</b></div>`)}`;
}

/** Where another router would help most (1.3): areas, with the reasons. */
function adviceList(v: NetView, c: ViewCtx) {
  const adv = adviseRouters(v, c.cfg);
  if (!adv.length) return nothing;
  const lab = (x: string) => v.g.nodes.get(x)?.label ?? x;
  return html`<div class="k">${c.t('adv_title')}</div>
    ${adv.map((a) => {
      const bits = [
        a.weak ? c.t('adv_weak', { n: a.weak }) : '',
        a.dep ? c.t('adv_dep', { n: a.dep, name: a.via ? lab(a.via) : '?' }) : '',
        a.busy ? c.t('adv_busy', { n: a.busy }) : '',
      ].filter(Boolean).join(' · ');
      return html`<div class="adv" role="button" tabindex="0" @click=${() => c.onArea(a.area.id)}
        @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onArea(a.area.id); } }}>
        <b>${a.area.name}</b>${a.floor ? html`<span class="sub"> · ${a.floor}</span>` : nothing}<div class="sub">${bits}</div></div>`;
    })}
    <div class="sub hint">${c.t('adv_tip')}</div>`;
}

/** Firmware-update badge for everyone; actions for administrators, with a confirmation where it changes the device (1.4). */
function deviceBox(v: NetView, id: string, c: ViewCtx) {
  const n = v.g.nodes.get(id)!;
  const ents = c.dev.ents(n.deviceId);
  const upd = updateEntity(ents, c.dev.states);
  const kinds = c.dev.admin && n.available ? actionsFor(n, ents) : [];
  if (!upd && !kinds.length) return nothing;
  const a = c.dev.act?.id === id ? c.dev.act : null;
  const busy = a?.phase === 'busy';
  return html`${upd ? html`<div class="upd-badge">${c.t('upd_badge')}</div>` : nothing}
    ${kinds.length ? html`<div class="k">${c.t('act_title')}</div>
      <div class="tb wrap acts">${kinds.map((k) => html`<button class="pill" ?disabled=${busy}
        @click=${(e: Event) => { e.stopPropagation(); c.dev.onAct(k, id, !NEEDS_CONFIRM.includes(k)); }}>${c.t(`act_${k}` as Key)}</button>`)}</div>` : nothing}
    ${a?.phase === 'confirm' ? html`<div class="confirm" role="alertdialog" aria-label=${c.t(`act_${a.kind}` as Key)}>
        <span>${c.t(`act_confirm_${a.kind}` as Key, { name: n.label })}</span>
        <div class="tb"><button class="pill on" @click=${(e: Event) => { e.stopPropagation(); c.dev.onAct(a.kind, id, true); }}>${c.t('act_yes')}</button>
        <button class="pill" @click=${(e: Event) => { e.stopPropagation(); c.dev.onCancel(); }}>${c.t('act_no')}</button></div></div>` : nothing}
    ${a && a.phase !== 'confirm' ? html`<div class="smp-state" role="status">${
      a.phase === 'busy' ? c.t('act_busy') : a.phase === 'done' && a.result ? c.t(a.result.key, a.result.params) : c.t('act_failed', { msg: a.text ?? '' })}</div>` : nothing}`;
}
