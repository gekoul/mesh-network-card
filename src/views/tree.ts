// Tree view (spec §6.2): indented router rows from the root, end devices as chips under their parent.
import { html, nothing, type TemplateResult } from 'lit';
import { scaleOf } from '../quality';
import { ariaDesc, childCount, childLimit, filtering, found, ICONS, isBusy, isWeak, marksOf, matches, pathToRoot, qOf, QCOL, QINK, rawText, wiClass, type NetView, type ViewCtx } from './common';
import { offTip } from './info';

/** Rows in display order, honouring collapse and filters. ctx = shown only as an ancestor of a match. */
export function treeRows(v: NetView, c: ViewCtx): { id: string; depth: number; ctx: boolean }[] {
  const filt = filtering(c);
  const keep = new Set<string>();
  if (filt) {
    for (const id of v.topo.order) {
      const endHit = (v.topo.ends.get(id) ?? []).some((e) => endMatches(v, e, c));
      if (matches(v, id, c, c.cfg) || endHit) for (const a of pathToRoot(v, id)) keep.add(a);
    }
  }
  const out: { id: string; depth: number; ctx: boolean }[] = [];
  const walk = (id: string, depth: number) => {
    if (filt && !keep.has(id)) return;
    const endHit = (v.topo.ends.get(id) ?? []).some((e) => endMatches(v, e, c));
    out.push({ id, depth, ctx: filt && !matches(v, id, c, c.cfg) && !endHit });
    if (c.collapsed.has(id)) return;
    for (const k of v.topo.kids.get(id) ?? []) walk(k, depth + 1);
  };
  for (const r of v.g.rootIds) walk(r, 0);
  return out;
}

function endMatches(v: NetView, e: string, c: ViewCtx) {
  const n = v.g.nodes.get(e)!;
  if (c.floor && n.floor?.id !== c.floor) return false;
  if (c.weakOnly && n.available && qOf(v, v.topo.plqi.get(e), c.cfg) !== 'poor') return false;
  if (c.query && !found(n, c.query)) return false;
  if (c.area && n.area?.id !== c.area) return false;
  return true;
}

function subtree(v: NetView, id: string): [number, number] {
  let r = 0, s = (v.topo.ends.get(id) ?? []).length;
  for (const k of v.topo.kids.get(id) ?? []) {
    const [a, b] = subtree(v, k);
    r += 1 + a;
    s += b;
  }
  return [r, s];
}

function badge(v: NetView, id: string) {
  const n = v.g.nodes.get(id)!;
  return html`<span class="badge ${v.net} ${n.role} ${n.available ? '' : 'off'}"><ha-icon .icon=${ICONS[n.kind]}></ha-icon></span>`;
}

/** Change, compare and battery marks after a label (1.6). */
function markSpans(v: NetView, id: string, c: ViewCtx) {
  return marksOf(v, id, c).map((m) => m.cls === 'mk-bat'
    ? html`<ha-icon class="mk mk-bat" .icon=${'mdi:battery-alert'} role="img" aria-label=${m.title} title=${m.title}></ha-icon>`
    : html`<span class="mk ${m.cls}" role="img" aria-label=${m.title} title=${m.title}>${m.sym}</span>`);
}

function chip(v: NetView, e: string, c: ViewCtx) {
  const n = v.g.nodes.get(e)!;
  const raw = v.topo.plqi.get(e);
  const qq = qOf(v, raw, c.cfg);
  return html`<span class="chip ${n.available ? '' : 'off'} ${c.pin === e ? 'sel' : ''} ${c.query && found(n, c.query) ? 'hit' : ''} ${wiClass(c, e)}" tabindex="0" role="treeitem" aria-selected=${c.pin === e ? "true" : "false"} title=${n.available ? n.name : `${n.name} · ${offTip(n, c)}`}
    @click=${(ev: Event) => { ev.stopPropagation(); c.onPin(c.pin === e ? null : e); }}
    @keydown=${(ev: KeyboardEvent) => { if (ev.key === 'Enter') c.onPin(e); }}>
    <ha-icon .icon=${ICONS[n.kind]}></ha-icon>${n.label}${markSpans(v, e, c)}<span class="sr">${ariaDesc(v, n, c.t, c.cfg)}</span><b style="color:${n.available ? QINK(qq) : 'var(--secondary-text-color)'}">${n.available ? rawText(raw, v, c.cfg) : c.t('off')}</b></span>`;
}

export function renderTree(v: NetView, c: ViewCtx, heading?: string): TemplateResult {
  const rows = treeRows(v, c);
  const focus = c.hover ?? c.pin;
  const onPath = new Set(focus && v.g.nodes.has(focus) ? pathToRoot(v, focus) : []);
  const order = rows.map((r) => r.id);
  const max = scaleOf(v.net, c.cfg).max;
  const ind = c.phone ? Math.min(18, c.cfg.zigbee.indent) : c.cfg.zigbee.indent;
  const filt = filtering(c);

  const row = (id: string, depth: number, ctx: boolean) => {
    const n = v.g.nodes.get(id)!;
    const raw = v.topo.plqi.get(id);
    const qq = qOf(v, raw, c.cfg);
    const kids = v.topo.kids.get(id) ?? [];
    const ends = (v.topo.ends.get(id) ?? []).filter((e) => !filt || endMatches(v, e, c));
    const closed = c.collapsed.has(id);
    const hops = v.topo.hops.get(id);
    const meta = [n.prefix && n.prefix !== n.label ? n.prefix : '', n.area?.name ?? ''].filter(Boolean).join(' · ');
    const [sr, se] = closed ? subtree(v, id) : [0, 0];
    return html`<div class="row ${ctx ? 'ctx' : ''} ${focus && !onPath.has(id) ? 'dim' : ''} ${onPath.has(id) ? 'path' : ''} ${c.pin === id ? 'sel' : ''} ${isWeak(v, id, c.cfg) ? 'weak' : ''} ${c.query && !ctx ? 'hit' : ''} ${wiClass(c, id)}"
        data-id=${id} tabindex="0" role="treeitem" aria-level=${depth + 1} aria-selected=${c.pin === id ? "true" : "false"}
        aria-expanded=${kids.length ? String(!closed) : nothing} style="--depth:${depth};--ind:${ind}px"
        @mouseenter=${() => c.onHover(id)} @mouseleave=${() => c.onHover(null)}
        @click=${(ev: Event) => { ev.stopPropagation(); c.onPin(c.pin === id ? null : id); }}
        @keydown=${(e: KeyboardEvent) => c.onKey(e, id, order)}>
        <span class="lead">${depth ? html`<span class="conn ${qq} ${v.topo.inferred.has(id) ? 'inferred' : n.available ? '' : 'off'}" style="--q:${n.available ? QCOL[qq] : QCOL.poor}"></span>` : nothing}</span>
        ${kids.length
          ? html`<button class="tog" tabindex="-1" aria-label=${closed ? c.t('expand') : c.t('collapse')}
              @click=${(e: Event) => { e.stopPropagation(); c.onToggle(id); }}>${closed ? '▸' : '▾'}</button>`
          : html`<span class="tog"></span>`}
        ${badge(v, id)}
        <span class="name"><span class="lbl ${n.available ? '' : 'offtxt'}">${n.label}</span>${markSpans(v, id, c)}${isBusy(v, id, c.cfg) ? html`<span class="busy" title=${c.t('busy_tip', { n: childCount(v, id), max: childLimit(v, c.cfg) })}>${childCount(v, id)}/${childLimit(v, c.cfg)}</span>` : nothing}<span class="sr">${ariaDesc(v, n, c.t, c.cfg)}</span>${meta && !c.phone ? html`<span class="meta">${meta}</span>` : nothing}
          ${closed ? html`<span class="meta more">${c.t('collapsed_n', { r: sr, e: se })}</span>` : nothing}</span>
        <span class="num hops">${hops ? c.t('hops_short', { n: hops }) : ''}</span>
        <span class="num lqi" title=${n.available ? nothing : offTip(n, c)} style="color:${n.role === 'root' ? 'inherit' : n.available ? QINK(qq) : 'var(--secondary-text-color)'}">${n.role === 'root' ? '' : n.available ? rawText(raw, v, c.cfg, false) : c.t('off')}</span>
        <span class="bar">${n.role === 'root' || raw == null || raw < 0 ? nothing : html`<i style="width:${Math.min(100, Math.round((100 * raw) / max))}%;background:${n.available ? QCOL[qq] : 'var(--disabled-text-color, #888)'}"></i>`}</span>
      </div>
      ${ends.length && !closed ? html`<div class="chips" style="--depth:${depth};--ind:${ind}px">${ends.map((e) => chip(v, e, c))}</div>` : nothing}`;
  };

  const orphans = v.topo.orphans.filter((e) => !filt || endMatches(v, e, c));
  const unknownUp = v.topo.uplinkUnknown.filter((id) => !filt || matches(v, id, c, c.cfg) || (v.topo.ends.get(id) ?? []).some((e) => endMatches(v, e, c)));
  const hidden = v.topo.hidden.filter((id) => !filt || matches(v, id, c, c.cfg));
  // The heading sits before the tree: a role="tree" may hold only tree items (axe aria-required-children).
  return html`${heading ? html`<h3 class="treehead">${heading}</h3>` : nothing}<div class="tree" role="tree" aria-label=${c.t(v.net)} data-net=${v.net}>
    ${rows.map((r) => row(r.id, r.depth, r.ctx))}
    ${!rows.length && filt ? html`<div class="empty">${c.t('no_match')}</div>` : nothing}
    ${unknownUp.length ? html`<div class="section">${c.t('uplink_unknown')}</div>${unknownUp.map((id) => row(id, 0, false))}` : nothing}
    ${hidden.length ? html`<div class="section">${c.t('not_reachable')}</div>${hidden.map((id) => row(id, 0, false))}` : nothing}
    ${orphans.length ? html`<div class="section">${c.t('no_parent')}</div><div class="chips" style="--depth:0">${orphans.map((e) => chip(v, e, c))}</div>` : nothing}
  </div>`;
}
