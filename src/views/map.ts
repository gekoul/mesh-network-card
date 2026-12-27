// Area heat map (1.4): floors as bands, areas as tiles tinted by the best uplink in the area. A tile filters the tree.
import { html, nothing } from 'lit';
import type { Key } from '../localize';
import type { Quality } from '../model';
import { floorsOf, qOf, QCOL, rawText, type NetView, type ViewCtx } from './common';

export interface AreaTile {
  id: string | null;
  name: string;
  devices: number;
  routers: number;
  offline: number;
  weak: number;
  best: number | undefined;
  q: Quality;
  /** The network, to write the best value in its unit. */
  v?: NetView;
}

/** Tiles per floor id ('' for no floor), floors top first; areas by name, no area last. */
export function areaTiles(v: NetView, c: Pick<ViewCtx, 'cfg' | 't'>): { floorId: string; floorName: string; tiles: AreaTile[] }[] {
  const byFloor = new Map<string, Map<string, AreaTile>>();
  for (const n of v.g.nodes.values()) {
    const fid = n.floor?.id ?? '';
    const aid = n.area?.id ?? '';
    let areas = byFloor.get(fid);
    if (!areas) { areas = new Map(); byFloor.set(fid, areas); }
    let t = areas.get(aid);
    if (!t) {
      t = { id: n.area?.id ?? null, name: n.area?.name ?? c.t('no_area'), devices: 0, routers: 0, offline: 0, weak: 0, best: undefined, q: 'unknown', v };
      areas.set(aid, t);
    }
    t.devices++;
    if (n.role !== 'end') t.routers++;
    if (!n.available) { t.offline++; continue; }
    if (n.role === 'root') { t.q = 'good'; continue; }
    const raw = v.topo.plqi.get(n.id);
    if (raw == null || raw < 0) continue;
    if (qOf(v, raw, c.cfg) === 'poor') t.weak++;
    if (t.best === undefined || raw > t.best) t.best = raw;
  }
  for (const areas of byFloor.values())
    for (const t of areas.values()) if (t.q !== 'good' && t.best !== undefined) t.q = qOf(v, t.best, c.cfg);
  const floors = floorsOf([v.g]).map((f) => ({ id: f.id, name: f.name }));
  if (byFloor.has('')) floors.push({ id: '', name: c.t('no_floor') });
  return floors.filter((f) => byFloor.has(f.id)).map((f) => ({
    floorId: f.id,
    floorName: f.name,
    tiles: [...byFloor.get(f.id)!.values()].sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : a.name.localeCompare(b.name))),
  }));
}

export function renderMap(views: NetView[], c: ViewCtx) {
  return html`<div class="amap">${views.map((v) => html`
    ${views.length > 1 ? html`<h3 class="treehead">${c.t(v.net)}</h3>` : nothing}
    ${areaTiles(v, c).filter((f) => !c.floor || f.floorId === c.floor).map((f) => html`<section class="band">
      <h4><i class="fdot" style="background:${c.floorColor(f.floorId || undefined)}"></i>${f.floorName}</h4>
      <div class="tiles">${f.tiles.map((t) => tile(t, c))}</div>
    </section>`)}`)}
  </div>`;
}

function tile(t: AreaTile, c: ViewCtx) {
  const line2 = [
    t.best !== undefined ? c.t('map_best', { n: rawText(t.best, t.v, c.cfg) }) : t.q === 'good' ? c.t('map_root') : c.t('q_unknown'),
    t.weak ? c.t('map_weak', { n: t.weak }) : '',
    t.offline ? c.t('s_offline', { n: t.offline }) : '',
  ].filter(Boolean).join(' · ');
  const body = html`<b class="tname">${t.name}</b>
    <span class="tline">${c.t('map_devices', { n: t.devices, r: t.routers })}</span>
    <span class="tline">${line2}</span>
    <span class="sr">${c.t(`q_${t.q}` as Key)}</span>`;
  const style = `--q:${QCOL[t.q]}`;
  return t.id
    ? html`<button class="tile ${t.q} ${t.offline ? 'hasoff' : ''}" style=${style} title=${c.t('map_tip')} @click=${(e: Event) => { e.stopPropagation(); c.onArea(t.id); }}>${body}</button>`
    : html`<div class="tile ${t.q}" style=${style}>${body}</div>`;
}
