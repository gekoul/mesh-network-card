// Legend (1.7): what the lines, shapes, marks and numbers mean. Lists only what the current view draws.
import { html, nothing, svg, type TemplateResult } from 'lit';
import { scaleOf } from '../quality';
import type { Quality } from '../model';
import type { Key } from '../localize';
import type { Network, ViewMode } from '../types';
import { hexPath } from './circle-layout';
import { edgesOf } from './graph';
import { floorsOf, isBusy, marksOf, minLqi, qOf, QCOL, type NetView, type ViewCtx } from './common';

export interface LegendItem { id: string; name: string; sub: string; pic: TemplateResult }
export interface LegendSection { id: 'lines' | 'shapes' | 'marks' | 'numbers' | 'floors'; title: string; items: LegendItem[] }

const pic = (body: unknown) => html`<svg class="lgpic" viewBox="0 0 48 24" aria-hidden="true">${body}</svg>`;
const line = (q: Quality, cls = '') => svg`<line class="lgline ${cls}" x1="3" y1="12" x2="45" y2="12" style="stroke:${QCOL[q]}"></line>`;
const bang = svg`<circle class="bangdot" cx="24" cy="12" r="7"></circle><text class="bang" x="24" y="12" style="font-size:11px">!</text>`;

/** Views that draw the network as shapes and lines, not as rows. */
const drawn = (view: ViewMode) => view !== 'tree';

/** The values a quality covers, as the card writes them for that network. */
function range(v: NetView, q: 'good' | 'fair' | 'poor', c: ViewCtx): string {
  if (v.net === 'thread') return { good: '3', fair: '2', poor: '0–1' }[q];
  const s = scaleOf(v.net, c.cfg), unit = v.net === 'zwave' ? ' dBm' : '';
  if (q === 'good') return v.net === 'zwave' ? `≥ ${s.text(s.good)}${unit}` : `${s.text(s.good)}+`;
  return q === 'fair' ? `${s.text(s.weak)} … ${s.text(s.good - 1)}${unit}` : `< ${s.text(s.weak)}${unit}`;
}

function nodePic(net: Network, view: ViewMode, off: boolean) {
  const cls = `lgnode ${off ? 'off' : drawn(view) ? '' : 'plain'}`;
  // As drawn: the circle has hexagons and squares, the tree round badges (rounded squares for Thread).
  if (net === 'thread') return pic(drawn(view) ? svg`<path class=${cls} d=${hexPath(24, 12, 9)}></path>` : svg`<rect class=${cls} x="15" y="3" width="18" height="18" rx="5"></rect>`);
  if (net === 'zwave' && drawn(view)) return pic(svg`<rect class=${cls} x="16" y="4" width="16" height="16" rx="3"></rect>`);
  return pic(svg`<circle class=${cls} cx="24" cy="12" r="9"></circle>`);
}

export function legendSections(views: NetView[], c: ViewCtx, view: ViewMode): LegendSection[] {
  const t = c.t, many = views.length > 1;
  const per = (f: (v: NetView) => string) => views.map((v) => (many ? `${t(v.net)} ${f(v)}` : f(v))).join(' · ');
  const nodes = views.flatMap((v) => [...v.g.nodes.values()].map((n) => ({ v, n })));
  const linked = nodes.filter(({ v, n }) => n.role !== 'root' && v.topo.parent.get(n.id));
  const out: LegendSection[] = [];

  const q = (k: 'good' | 'fair' | 'poor' | 'unknown', sub: string): LegendItem => ({
    id: k, name: t(`q_${k}` as Key), sub,
    pic: pic(svg`${line(k)}${k === 'poor' && drawn(view) ? bang : nothing}`),
  });
  const items = (['good', 'fair', 'poor'] as const).map((k) => q(k, per((v) => range(v, k, c))));
  if (linked.some(({ v, n }) => qOf(v, v.topo.plqi.get(n.id), c.cfg) === 'unknown')) items.push(q('unknown', t('lg_unknown')));
  const all = view === 'web' || view === 'columns'; // these draw every link
  if (linked.some(({ v, n }) => (all || view === 'map' || n.role !== 'end') && (v.topo.inferred.has(n.id) || !n.available)))
    items.push({ id: 'est', name: t('lg_est'), sub: t('lg_est_sub'), pic: pic(line('unknown', 'est')) });
  if (all) {
    if (views.some((v) => edgesOf(v).some((e) => !e.route))) items.push({ id: 'backup', name: t('lg_thin'), sub: t('lg_backup_sub'), pic: pic(svg`<line class="lgline thin" x1="3" y1="12" x2="45" y2="12"></line>`) });
  } else if ((drawn(view) || !c.phone) && views.some((v) => [...v.topo.backups.values()].some((l) => l.some((b) => b.raw >= minLqi(v, c.cfg)))))
    items.push({ id: 'backup', name: t('lg_backup'), sub: t('lg_backup_sub'), pic: pic(line('good', 'dots')) });
  if (view === 'map' && linked.some(({ v, n }) => (v.g.nodes.get(v.topo.parent.get(n.id)!)?.floor?.id ?? '') !== (n.floor?.id ?? '')))
    items.push({ id: 'away', name: t('lg_away'), sub: t('lg_away_sub'), pic: pic(svg`<g class="away" style="--stroke:${QCOL.good}" transform="translate(7 12)"><rect class="pillbox" y="-9" width="34" height="18" rx="9"></rect><text x="17" y="0.5">↓ 1</text></g>`) });
  out.push({ id: 'lines', title: t('lg_lines'), items });

  const shapes: LegendItem[] = [{
    id: 'root', name: views.map((v) => t(`lg_root_${v.net}` as Key)).join(' / '), sub: t('lg_root_sub'),
    pic: pic(svg`<circle class="lgroot" cx="24" cy="12" r="10"></circle>`),
  }];
  for (const v of views)
    if ([...v.g.nodes.values()].some((n) => n.role !== 'end' && n.role !== 'root'))
      shapes.push({ id: `router_${v.net}`, name: many ? `${t('lg_router')} (${t(v.net)})` : t('lg_router'), sub: t('lg_router_sub'), pic: nodePic(v.net, view, false) });
  if (nodes.some(({ n }) => n.role === 'end'))
    shapes.push({ id: 'end', name: t('lg_end'), sub: t('lg_end_sub'), pic: drawn(view)
      ? pic(svg`<circle cx="24" cy="12" r="4" style="fill:${QCOL.good}"></circle>`)
      : pic(svg`<rect class="lgchip" x="4" y="4" width="40" height="16" rx="8"></rect><circle class="lgchipdot" cx="13" cy="12" r="3"></circle>`) });
  if (nodes.some(({ n }) => !n.available)) shapes.push({ id: 'off', name: t('lg_off'), sub: t('lg_off_sub'), pic: nodePic(views[0].net, view, true) });
  out.push({ id: 'shapes', title: t('lg_shapes'), items: shapes });

  const seen = new Set<string>();
  for (const { v, n } of nodes)
    for (const m of marksOf(v, n.id, c)) {
      if (drawn(view) && n.role === 'end') seen.add('ring'); // the circle rings the small dots instead of writing a mark
      else if (!drawn(view) || m.cls !== 'mk-bat') seen.add(m.cls);
    }
  const mk = (id: string, name: string, sub: string, p: TemplateResult) => (seen.has(id) ? [{ id, name, sub, pic: p }] : []);
  const sym = (id: string, s: string) => html`<span class="lgpic"><span class="mk ${id}">${s}</span></span>`;
  const marks: LegendItem[] = [
    ...mk('mk-chg', t('lg_chg'), t('lg_chg_sub'), sym('mk-chg', '▼')),
    ...mk('mk-down', t('cmp_down'), '', sym('mk-down', '▼')),
    ...mk('mk-up', t('cmp_up'), '', sym('mk-up', '▲')),
    ...mk('mk-moved', t('cmp_moved'), '', sym('mk-moved', '○')),
    ...mk('mk-bat', t('lg_bat'), t('lg_bat_sub', { pct: c.cfg.battery_low }), html`<span class="lgpic"><ha-icon class="mk mk-bat" .icon=${'mdi:battery-alert'}></ha-icon></span>`),
    ...mk('ring', t('lg_ring'), t('lg_ring_sub'), pic(svg`<circle cx="24" cy="12" r="5" style="fill:${QCOL.good};stroke:${QCOL.fair};stroke-width:2.5"></circle>`)),
  ];
  if (view === 'tree' && nodes.some(({ v, n }) => n.role !== 'end' && isBusy(v, n.id, c.cfg)))
    marks.push({ id: 'busy', name: t('lg_busy'), sub: t('lg_busy_sub'), pic: html`<span class="lgpic"><span class="busy">16/16</span></span>` });
  if (marks.length) out.push({ id: 'marks', title: t('lg_marks'), items: marks });

  const num = (s: string) => html`<span class="lgpic lgnum">${s}</span>`;
  const numbers: LegendItem[] = views.map((v) => ({ id: `num_${v.net}`, name: many ? `${t(v.net)}: ${v.net === 'zwave' ? 'dBm' : 'LQI'}` : v.net === 'zwave' ? 'dBm' : 'LQI', sub: t(`lg_num_${v.net}` as Key), pic: num(v.net === 'zigbee' ? '180' : v.net === 'thread' ? '3' : '-70') }));
  if (view === 'tree') numbers.push({ id: 'hops', name: t('lg_hops'), sub: t('lg_hops_sub'), pic: num(t('hops_short', { n: 2 })) });
  out.push({ id: 'numbers', title: t('lg_numbers'), items: numbers });

  const floors = view === 'circle' ? floorsOf(views.map((v) => v.g)) : [];
  if (floors.length) out.push({ id: 'floors', title: t('lg_floors'), items: floors.map((f) => ({ id: `floor_${f.id}`, name: f.name, sub: '', pic: pic(svg`<path class="lgarc" d="M6 17 Q24 3 42 17" style="stroke:${c.floorColor(f.id)}"></path>`) })) });
  return out;
}

export function renderLegend(views: NetView[], c: ViewCtx, view: ViewMode, onClose: () => void) {
  return html`<div class="info lgp" id="mesh-legend" role="region" aria-label=${c.t('legend')}>
    <button class="x" aria-label=${c.t('close')} @click=${onClose}>✕</button>
    <h4>${c.t('lg_title')}</h4>
    ${legendSections(views, c, view).map((s) => html`<div class="k">${s.title}</div>
      <ul>${s.items.map((i) => html`<li>${i.pic}<span><b>${i.name}</b>${i.sub ? html`<small>${i.sub}</small>` : nothing}</span></li>`)}</ul>`)}
  </div>`;
}
