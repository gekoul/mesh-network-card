// The Web and Columns views (1.10): every device and every connection, as one SVG per view. The Rooms view (1.14) draws with the same parts.
import { html, nothing, svg, type SVGTemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import type { MeshGraph } from '../model';
import type { Key } from '../localize';
import { scaleOf } from '../quality';
import { hexPath } from './circle-layout';
import { layoutColumns, PAD, type ColumnsLayout } from './columns-layout';
import { ariaLabel, filtering, marksOf, matches, pathToRoot, qOf, QCOL, truncateMid, wiClass, type NetView, type ViewCtx } from './common';
import { edgesOf, treeOf, type Edge } from './graph';
import { placesFor } from './places';
import { fitWeb, labelsThatFit, netBoxes, type Box, type Points } from './web-layout';

type XY = { x: number; y: number };
const F = (n: number) => n.toFixed(1);

/** What the device pointed at or selected lights up: its own connections and its route to the root. */
export function focusOf(views: NetView[], c: ViewCtx) {
  const id = c.hover ?? c.pin;
  const fv = id ? views.find((v) => v.g.nodes.has(id)) : undefined;
  const hot = new Set<Edge>(), related = new Set<string>();
  if (fv && id) {
    const path = new Set(pathToRoot(fv, id));
    path.forEach((p) => related.add(p));
    for (const e of edgesOf(fv))
      if (e.a === id || e.b === id || (e.route && path.has(e.a) && path.has(e.b))) { hot.add(e); related.add(e.a); related.add(e.b); }
  }
  const off = filtering(c);
  const ok = (v: NetView, n: string) => !off || matches(v, n, c, c.cfg);
  return {
    id: fv ? id : null, hot, related,
    dimNode: (v: NetView, n: string) => (fv ? !related.has(n) : !ok(v, n)),
    dimEdge: (v: NetView, e: Edge) => (fv ? !hot.has(e) : !(ok(v, e.a) && (e.route || ok(v, e.b)))),
  };
}
type Focus = ReturnType<typeof focusOf>;

export const radius = (role: string) => (role === 'root' ? 10 : role === 'router' ? 6.5 : 4.5);

/** One line. Routes are coloured by quality; the other links stay thin and grey until their device is selected. */
export function edge(v: NetView, e: Edge, d: string, mid: XY, c: ViewCtx, f: Focus): SVGTemplateResult {
  const q = qOf(v, e.raw, c.cfg);
  const hot = f.hot.has(e), dim = f.dimEdge(v, e) ? 'dim' : '';
  if (!e.route) {
    const share = Math.min(1, Math.max(0, e.raw) / scaleOf(v.net, c.cfg).max);
    return svg`<path class="backup ${dim} ${hot ? 'hot' : ''}" d=${d} style=${hot ? `stroke:${QCOL[q]}` : `stroke-opacity:${(0.14 + share * 0.4).toFixed(2)}`}></path>`;
  }
  const est = v.topo.inferred.has(e.a) ? 'inferred' : v.g.nodes.get(e.a)!.available ? '' : 'off';
  return svg`<path class="uplink ${q} ${dim} ${hot ? 'hot' : ''} ${est}" d=${d} style="stroke:${QCOL[q]}"></path>${q === 'poor' && !est
    ? svg`<g class=${dim} aria-hidden="true"><circle class="bangdot" cx=${mid.x} cy=${mid.y} r="5"></circle><text class="bang" x=${mid.x} y=${mid.y}>!</text></g>` : nothing}`;
}

export function node(v: NetView, id: string, p: XY, order: string[], c: ViewCtx, f: Focus): SVGTemplateResult {
  const n = v.g.nodes.get(id)!;
  const r = radius(n.role);
  const q = n.role === 'root' ? 'good' : qOf(v, v.topo.plqi.get(id), c.cfg);
  const marks = marksOf(v, id, c);
  const end = n.role === 'end';
  const shape = end ? svg`<circle class="shape" r=${r}></circle>`
    : v.net === 'thread' ? svg`<path class="shape" d=${hexPath(0, 0, r + 1)}></path>`
    : v.net === 'zwave' ? svg`<rect class="shape" x=${1 - r} y=${1 - r} width=${2 * r - 2} height=${2 * r - 2} rx="2"></rect>`
    : svg`<circle class="shape" r=${r}></circle>`;
  const sel = c.pin === id;
  return svg`<g class="node ${n.role} ${wiClass(c, id)} ${n.available ? '' : 'off'} ${f.dimNode(v, id) ? 'dim' : ''} ${sel ? 'sel' : ''} ${f.id === id ? 'focus' : ''} ${end ? marks.map((m) => m.cls).join(' ') : ''}"
    style="--stroke:${n.available ? QCOL[q] : QCOL.poor}" transform="translate(${F(p.x)} ${F(p.y)})" tabindex="0" role="button" data-id=${id} aria-label=${ariaLabel(v, n, c.t, c.cfg)}
    @mouseenter=${() => c.onHover(id)} @mouseleave=${() => c.onHover(null)}
    @click=${(e: Event) => { e.stopPropagation(); c.onPin(sel ? null : id); }}
    @keydown=${(e: KeyboardEvent) => c.onKey(e, id, order)}>
    <circle class="hit" r="11"></circle>${sel ? svg`<circle class="halo" r=${r + 5}></circle>` : nothing}${shape}<title>${n.name}</title>
    ${end ? nothing : marks.filter((m) => m.cls !== 'mk-bat').slice(0, 1).map((m) => svg`<text class="mk ${m.cls}" x=${r} y=${-r} aria-hidden="true">${m.sym}<title>${m.title}</title></text>`)}</g>`;
}

/** The middle of a name under a dot at x: at the edge of the map it moves in rather than being cut off. */
const nameX = (x: number, name: string, width: number) => { const half = name.length * 2.9 + 2; return Math.max(half, Math.min(width - half, x)); };

/** The name, under its dot or to its right. Apart from the dot, whose spoken name is the full one: this may be shortened. */
export function label(v: NetView, id: string, p: XY, name: string, side: boolean, c: ViewCtx, f: Focus, width = Infinity): SVGTemplateResult {
  const n = v.g.nodes.get(id)!, r = radius(n.role);
  return svg`<text class="label ${n.available ? '' : 'offtxt'} ${f.dimNode(v, id) ? 'dim' : ''} ${f.id === id ? 'focus' : ''}" x=${F(side ? p.x + r + 5 : nameX(p.x, name, width))} y=${F(side ? p.y : p.y + r + 9)} text-anchor=${side ? 'start' : 'middle'}
    aria-hidden="true" @mouseenter=${() => c.onHover(id)} @mouseleave=${() => c.onHover(null)} @click=${(e: Event) => { e.stopPropagation(); c.onPin(c.pin === id ? null : id); }}>${name}</text>`;
}

// ---- Web -----------------------------------------------------------------------------------------------------------
const fitted = new WeakMap<MeshGraph, { key: string; pts: Points }>();
/** Pointing at a device redraws the view: the places are fitted again only when the map or its size changed. */
function fit(v: NetView, b: Box, phone: boolean): Points {
  const places = placesFor(v, b.w / b.h);
  const key = JSON.stringify([b, phone, places]);
  const had = fitted.get(v.g);
  if (had?.key === key) return had.pts;
  const pts = fitWeb(v, places, b, phone);
  fitted.set(v.g, { key, pts });
  return pts;
}

export function renderWeb(views: NetView[], c: ViewCtx, W: number, H: number) {
  if (W < 50 || H < 50) return html``;
  const f = focusOf(views, c), z = c.zoom, many = views.length > 1;
  const boxes = netBoxes(views, W, c.phone ? Math.max(120, H - 60) : H, c.phone); // on a phone the buttons have a strip of their own
  const order = views.flatMap((v) => { const T = treeOf(v); return [...T.order, ...T.loose]; });
  const groups = views.map((v, i) => {
    const b = boxes[i], top = many ? 22 : 0;
    const base = fit(v, { ...b, y: b.y + top, h: b.h - top }, c.phone);
    // Zooming spreads the places; dots and names keep their size, so more names fit.
    const at = new Map([...base].map(([id, p]) => [id, { x: p.x * z, y: p.y * z }]));
    const T = treeOf(v);
    const ids = [...T.order, ...T.loose];
    const text = new Map(ids.map((id) => [id, truncateMid(v.g.nodes.get(id)!.label, z > 1.5 ? 24 : 16)]));
    const named = labelsThatFit(ids.map((id) => ({ id, ...at.get(id)!, nameX: nameX(at.get(id)!.x, text.get(id)!, W * z), w: text.get(id)!.length * 5.7, r: radius(v.g.nodes.get(id)!.role), must: f.id === id })));
    return svg`<g class="ring">
      ${many ? svg`<text class="netname" x=${(b.x + 12) * z} y=${(b.y + 15) * z}>${c.t(v.net)}</text>` : nothing}
      <g>${edgesOf(v).filter((e) => e.route || c.links || f.hot.has(e)).map((e) => {
        const p = at.get(e.a)!, q = at.get(e.b)!;
        return edge(v, e, `M${F(p.x)} ${F(p.y)}L${F(q.x)} ${F(q.y)}`, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, c, f);
      })}</g>
      <g>${repeat(ids.filter((id) => named.has(id)), (id) => id, (id) => label(v, id, at.get(id)!, text.get(id)!, false, c, f, W * z))}</g>
      <g>${repeat(ids, (id) => id, (id) => node(v, id, at.get(id)!, order, c, f))}</g></g>`;
  });
  return html`<svg class="mesh web" width=${W * z} height=${H * z} viewBox="0 0 ${W * z} ${H * z}">${groups}</svg>`;
}

// ---- Columns -------------------------------------------------------------------------------------------------------
const CHAR = 6;
const columnsOf = new WeakMap<MeshGraph, { key: string; L: ColumnsLayout }>();

export function renderColumns(views: NetView[], c: ViewCtx, W: number, H: number) {
  if (W < 50 || H < 50) return html``;
  const f = focusOf(views, c), many = views.length > 1;
  const HEAD = 26, title = many ? 24 : 0;
  const hops = Math.max(1, ...views.map((v) => Math.max(0, ...treeOf(v).depth.values())));
  const share = (H - HEAD - 6) / views.length - title;
  const order = views.flatMap((v) => { const T = treeOf(v); return [...[...T.order].sort((a, b) => T.depth.get(a)! - T.depth.get(b)!), ...T.loose]; });
  let y = 0, width = W, colW = 150;
  const groups = views.map((v) => {
    const key = [W, share, hops, c.phone, v.topo.stats.offline].join();
    let had = columnsOf.get(v.g);
    if (had?.key !== key) columnsOf.set(v.g, (had = { key, L: layoutColumns(v, { width: W, height: share, hops, phone: c.phone }) }));
    const L = had.L;
    width = L.width; colW = L.colW;
    const chars = Math.floor((L.colW - 34) / CHAR);
    const T = treeOf(v), ids = [...T.order, ...T.loose];
    const text = new Map(ids.map((id) => [id, truncateMid(v.g.nodes.get(id)!.label, chars)]));
    const top = y + title;
    y = top + L.height;
    const line = (e: Edge): [string, XY] => {
      let p = L.nodes.get(e.a)!, q = L.nodes.get(e.b)!, from = e.a;
      if (Math.abs(p.x - q.x) < 2) { // in one column: a loop on its left side
        const x = p.x - Math.min(54, 12 + Math.abs(p.y - q.y) * 0.14, p.x - 3);
        return [`M${F(p.x)} ${F(p.y)}C${F(x)} ${F(p.y)} ${F(x)} ${F(q.y)} ${F(q.x)} ${F(q.y)}`, { x: (p.x + 3 * x) / 4, y: (p.y + q.y) / 2 }];
      }
      if (p.x > q.x) { [p, q] = [q, p]; from = e.b; }
      // From the end of the name, so the line does not run through it.
      const x0 = Math.min(q.x - 20, p.x + 14 + text.get(from)!.length * CHAR), x1 = q.x - 6, m = (x0 + x1) / 2;
      return [`M${F(x0)} ${F(p.y)}C${F(m)} ${F(p.y)} ${F(m)} ${F(q.y)} ${F(x1)} ${F(q.y)}`, { x: m, y: (p.y + q.y) / 2 }];
    };
    return svg`<g class="ring" transform="translate(0 ${top})">
      ${many ? svg`<text class="netname" x="8" y="-9">${c.t(v.net)}</text>` : nothing}
      ${L.looseY != null ? svg`<text class="netname" x="8" y=${L.looseY}>${c.t('no_route_to')}</text>` : nothing}
      <g>${edgesOf(v).filter((e) => e.route || c.links || f.hot.has(e)).map((e) => { const [d, mid] = line(e); return edge(v, e, d, mid, c, f); })}</g>
      <g>${repeat(ids, (id) => id, (id) => label(v, id, L.nodes.get(id)!, text.get(id)!, true, c, f))}</g>
      <g>${repeat(ids, (id) => id, (id) => node(v, id, L.nodes.get(id)!, order, c, f))}</g></g>`;
  });
  const head = (i: number) => (i ? c.t('hops_short', { n: i }) : c.t(many ? 'col_root' : (`lg_root_${views[0].net}` as Key)));
  return html`<div class="colwrap" style="width:${width}px">
    <div class="colhead">${Array.from({ length: hops + 1 }, (_, i) => html`<span style="left:${PAD + i * colW - 8}px">${head(i)}</span>`)}</div>
    <svg class="mesh columns" width=${width} height=${y} viewBox="0 0 ${width} ${y}">${groups}</svg></div>`;
}
