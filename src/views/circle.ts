// Circle view (spec §6.3) and the Both-mode dual ring (§6.5). Rendered as one SVG.
import { html, nothing, svg, type SVGTemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { arcPath, curve, curveMid, hexPath, layoutRings, polar } from './circle-layout';
import { ariaLabel, filtering, marksOf, matches, minLqi, pathToRoot, qOf, QCOL, truncate, truncateMid, wiClass, type NetView, type ViewCtx } from './common';

export function renderCircle(views: NetView[], c: ViewCtx, W: number, H: number) {
  if (W < 50 || H < 50) return html``;
  const L = layoutRings(views, W, H, { phone: c.phone });
  const focus = c.hover ?? c.pin;
  const fv = focus ? views.find((v) => v.g.nodes.has(focus)) : undefined;
  const onPath = new Set(fv ? pathToRoot(fv, focus) : []);
  const related = new Set<string>(onPath);
  if (fv && focus) {
    for (const e of fv.topo.ends.get(focus) ?? []) related.add(e);
    for (const b of (fv.topo.backups.get(focus) ?? []).slice(0, c.cfg.backups_on_hover)) related.add(b.id);
    for (const k of fv.topo.kids.get(focus) ?? []) related.add(k);
  }
  const dim = (v: NetView, id: string) => (focus ? !related.has(id) : filtering(c) && !matches(v, id, c, c.cfg));
  const R0 = L.radii[0];
  const dual = views.length > 1;
  const nameR = dual ? L.radii[L.radii.length - 1] * (views.length > 2 ? 0.55 : 0.62) : c.phone ? R0 * 0.58 : R0 - 30;
  // One group per layer, nodes keyed by id: hover adds backup lines without re-creating the nodes under the cursor.
  const base: SVGTemplateResult[] = [];
  const rings: { backups: SVGTemplateResult[]; uplinks: SVGTemplateResult[]; dots: SVGTemplateResult[]; labels: SVGTemplateResult[]; nodes: [string, SVGTemplateResult][] }[] = [];

  // Guides and floor arcs.
  for (const r of L.radii) base.push(svg`<circle class="guide" cx=${L.cx} cy=${L.cy} r=${r}></circle>`);
  for (const a of L.arcs) {
    const col = c.floorColor(a.floorId || undefined);
    const off = !!c.floor && c.floor !== a.floorId;
    base.push(svg`<path class="floorarc ${off ? 'dim' : ''}" d=${arcPath(L, a.a0, a.a1, R0 - 16)} style="stroke:${col}"></path>`);
    if (a.name && a.a1 - a.a0 > 0.25) {
      const m = polar(L, (a.a0 + a.a1) / 2, nameR);
      base.push(svg`<text class="floorname ${off ? 'dim' : ''}" x=${m.x} y=${m.y} style="fill:${col}">${truncate(a.name, 14)}</text>`);
    }
  }

  views.forEach((v, ring) => {
    rings[ring] = { backups: [], uplinks: [], dots: [], labels: [], nodes: [] };
    const R = rings[ring];
    const min = minLqi(v, c.cfg);
    const seen = new Set<string>();
    const backupLines: [string, string, number][] = [];
    if (c.showBackups)
      for (const [a, list] of v.topo.backups)
        for (const b of list) {
          const k = a < b.id ? `${a}|${b.id}` : `${b.id}|${a}`;
          if (b.raw >= min && !seen.has(k)) { seen.add(k); backupLines.push([a, b.id, b.raw]); }
        }
    if (focus && v === fv)
      for (const b of (v.topo.backups.get(focus) ?? []).filter((b) => b.raw >= min).slice(0, c.cfg.backups_on_hover)) backupLines.push([focus, b.id, b.raw]);
    for (const [a, b, raw] of backupLines) {
      const pa = L.nodes.get(a), pb = L.nodes.get(b);
      if (!pa || !pb) continue;
      const hot = focus === a || focus === b;
      R.backups.push(svg`<path class="backup ${!hot && focus ? 'dim' : ''} ${hot ? 'hot' : ''}" d=${curve(L, pa, pb, 0.7)} style="stroke:${QCOL[qOf(v, raw, c.cfg)]}"></path>`);
    }

    // Uplinks.
    for (const id of L.order[ring]) {
      const p = v.topo.parent.get(id);
      const a = L.nodes.get(id), b = p ? L.nodes.get(p) : undefined;
      if (!a || !b) continue;
      const qq = qOf(v, v.topo.plqi.get(id), c.cfg);
      const hot = onPath.has(id) && onPath.has(p!);
      const est = v.topo.inferred.has(id) || !v.g.nodes.get(id)!.available;
      const d = focus ? !hot : filtering(c) && !matches(v, id, c, c.cfg);
      R.uplinks.push(svg`<path class="uplink ${qq} ${d ? 'dim' : ''} ${hot ? 'hot' : ''} ${est ? (v.topo.inferred.has(id) ? 'inferred' : 'off') : ''}" d=${curve(L, a, b)} style="stroke:${QCOL[qq]}"></path>`);
      // 1.7: a poor link is solid with a mark, so dashed only ever means "estimated".
      if (qq === 'poor' && !est) {
        const m = curveMid(L, a, b);
        R.uplinks.push(svg`<g class=${d ? 'dim' : ''} aria-hidden="true"><circle class="bangdot" cx=${m.x} cy=${m.y} r="5"></circle><text class="bang" x=${m.x} y=${m.y}>!</text></g>`);
      }
    }

    // End devices as dots outside their router; labels after them.
    const many = L.order[ring].length > c.cfg.circle_max_labels;
    const labelR = L.radii[ring] + 14 + L.maxDots * 7;
    for (const id of L.order[ring]) {
      const P = L.nodes.get(id)!;
      const n = v.g.nodes.get(id)!;
      const ends = v.topo.ends.get(id) ?? [];
      ends.slice(0, L.maxDots).forEach((e, k) => {
        const en = v.g.nodes.get(e)!;
        const pt = polar(L, P.a, P.r + 13 + k * 7);
        const qq = qOf(v, v.topo.plqi.get(e), c.cfg);
        const mk = marksOf(v, e, c).map((m) => m.cls).join(' ');
        R.dots.push(svg`<circle class="dot ${mk} ${en.available ? '' : 'off'} ${wiClass(c, e)} ${dim(v, e) && dim(v, id) ? 'dim' : ''} ${c.pin === e ? 'sel' : ''}" cx=${pt.x} cy=${pt.y} r="2.8"
          style=${en.available ? `fill:${QCOL[qq]}` : ''} @click=${(ev: Event) => { ev.stopPropagation(); c.onPin(e); }}><title>${en.label}</title></circle>`);
      });
      if (ends.length > L.maxDots) {
        const pt = polar(L, P.a, P.r + 13 + L.maxDots * 7);
        R.dots.push(svg`<text class="more ${dim(v, id) ? 'dim' : ''}" x=${pt.x} y=${pt.y}>+${ends.length - L.maxDots}</text>`);
      }
      const chars = L.labelChars[ring];
      if (chars && (!many || related.has(id))) {
        const deg = (P.a * 180) / Math.PI;
        const flip = Math.cos(P.a) < 0;
        const lp = polar(L, P.a, labelR);
        R.labels.push(svg`<text class="label ${n.available ? '' : 'offtxt'} ${dim(v, id) ? 'dim' : ''} ${focus === id ? 'focus' : ''}" x=${lp.x} y=${lp.y}
          text-anchor=${flip ? 'end' : 'start'} transform="rotate(${flip ? deg + 180 : deg} ${lp.x} ${lp.y})">${truncateMid(n.label, chars)}<title>${n.name}</title></text>`);
      }
    }

    // Nodes last, on top.
    for (const id of L.order[ring]) {
      const P = L.nodes.get(id)!;
      const n = v.g.nodes.get(id)!;
      const root = n.role === 'root';
      const qq = root ? 'good' : qOf(v, v.topo.plqi.get(id), c.cfg);
      const r = root ? 11 : c.phone ? 6 : 7;
      const stroke = n.available ? QCOL[qq] : QCOL.poor;
      const shape = v.net === 'thread' ? svg`<path class="shape" d=${hexPath(P.x, P.y, r + 1)}></path>`
        : v.net === 'zwave' ? svg`<rect class="shape" x=${P.x - r + 1} y=${P.y - r + 1} width=${2 * r - 2} height=${2 * r - 2} rx="2"></rect>`
        : svg`<circle class="shape" cx=${P.x} cy=${P.y} r=${r}></circle>`;
      R.nodes.push([id, svg`<g class="node ${root ? 'root' : ''} ${wiClass(c, id)} ${n.available ? '' : 'off'} ${dim(v, id) ? 'dim' : ''} ${c.pin === id ? 'sel' : ''} ${focus === id ? 'focus' : ''}"
        style="--stroke:${stroke}" tabindex="0" role="button" data-id=${id} aria-label=${ariaLabel(v, n, c.t, c.cfg)}
        @mouseenter=${() => c.onHover(id)} @mouseleave=${() => c.onHover(null)}
        @click=${(ev: Event) => { ev.stopPropagation(); c.onPin(c.pin === id ? null : id); }}
        @keydown=${(e: KeyboardEvent) => c.onKey(e, id, L.order.flat())}>
        ${c.pin === id ? svg`<circle class="halo" cx=${P.x} cy=${P.y} r=${r + 5}></circle>` : nothing}${shape}<title>${n.name}</title>
        ${marksOf(v, id, c).filter((m) => m.cls !== 'mk-bat').slice(0, 1).map((m) => svg`<text class="mk ${m.cls}" x=${P.x + r} y=${P.y - r} aria-hidden="true">${m.sym}<title>${m.title}</title></text>`)}</g>`]);
    }
  });

  return html`<svg class="mesh circle" width=${W} height=${H} viewBox="0 0 ${W} ${H}" @click=${() => c.onPin(null)}>
    <g class="base">${base}</g>
    ${rings.map((R) => svg`<g class="ring"><g>${R.backups}</g><g>${R.uplinks}</g><g>${R.dots}</g><g>${R.labels}</g>
      <g>${repeat(R.nodes, (x) => x[0], (x) => x[1])}</g></g>`)}
  </svg>`;
}
