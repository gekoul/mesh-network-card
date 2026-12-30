// The Rooms view (1.14): one floor at a time, its rooms as boxes, every device in its room and the uplinks between them.
// A device whose uplink goes to another floor carries a small marker with that floor's name.
import { html, nothing, svg } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { filtering, floorsOf, marksOf, matches, minLqi, pathToRoot, qOf, QCOL, truncate, truncateMid, type NetView, type ViewCtx } from './common';
import { edgesOf } from './graph';
import { edge, focusOf, label, node, radius } from './graph-draw';
import { icon } from './icons';
import { roomsFor, shiftOf, type RoomBox, type RoomIn } from './rooms-layout';
import { fromLayout, place, type Frame, type Placed, type Plan, type PlanPic } from './rooms-plan';
import { labelsThatFit } from './web-layout';

export interface FloorTab { id: string; name: string }
export interface Room { id: string; name: string; devices: { v: NetView; id: string }[]; weak: number; offline: number }
type RoomsCtx = Pick<ViewCtx, 'cfg' | 't'>;

/** The floors with devices, top first; '' stands for the devices without a floor. */
export function floorTabs(views: NetView[], t: ViewCtx['t']): FloorTab[] {
  const out: FloorTab[] = floorsOf(views.map((v) => v.g)).map((f) => ({ id: f.id, name: f.name }));
  if (views.some((v) => [...v.g.nodes.values()].some((n) => !n.floor))) out.push({ id: '', name: t('no_floor') });
  return out;
}

export const floorOfDevice = (views: NetView[], id: string): string | undefined => {
  const n = views.map((v) => v.g.nodes.get(id)).find((x) => !!x);
  return n && (n.floor?.id ?? '');
};
export const floorOfArea = (views: NetView[], area: string): string | undefined => {
  for (const v of views) for (const n of v.g.nodes.values()) if (n.area?.id === area) return n.floor?.id ?? '';
  return undefined;
};

/** The rooms of one floor by name, with the devices of all networks shown; devices without an area come last, in a box of their own. */
export function roomsOf(views: NetView[], floor: string, c: RoomsCtx): Room[] {
  const m = new Map<string, Room>();
  for (const v of views) for (const n of v.g.nodes.values()) {
    if ((n.floor?.id ?? '') !== floor) continue;
    const id = n.area?.id ?? '';
    let r = m.get(id);
    if (!r) m.set(id, (r = { id, name: n.area?.name ?? c.t('no_area'), devices: [], weak: 0, offline: 0 }));
    r.devices.push({ v, id: n.id });
    if (!n.available) r.offline++;
    else if (v.topo.parent.get(n.id) && qOf(v, v.topo.plqi.get(n.id), c.cfg) === 'poor') r.weak++;
  }
  return [...m.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name));
}

/** Uplinks of the devices on this floor: how many stay on it, and how many go to each other floor. */
export function uplinksOf(views: NetView[], floor: string): { within: number; away: Map<string, number> } {
  let within = 0;
  const away = new Map<string, number>();
  for (const v of views) for (const [id, p] of v.topo.parent) {
    const n = v.g.nodes.get(id), q = p ? v.g.nodes.get(p) : undefined;
    if (!n || !q || (n.floor?.id ?? '') !== floor) continue;
    const to = q.floor?.id ?? '';
    if (to === floor) within++; else away.set(to, (away.get(to) ?? 0) + 1);
  }
  return { within, away };
}

/** Floor names for the markers: "Level -1" is L−1, "Ground floor" is Ground. Two floors never get the same one. */
export function shortFloors(floors: FloorTab[]): Map<string, string> {
  const short = (s: string) => {
    const num = s.match(/^(\p{L})\p{L}*\.?\s*([-−–]?\d+)$/u);
    if (num) return num[1].normalize('NFD')[0].toUpperCase() + num[2].replace(/[-–]/, '−');
    return s.length <= 7 ? s : truncate(s.split(/\s+/)[0], 7);
  };
  const all = floors.map((f) => short(f.name));
  return new Map(floors.map((f, i) => [f.id, !f.id ? '?' : all.indexOf(all[i]) === all.lastIndexOf(all[i]) ? all[i] : truncateMid(f.name, 7)]));
}

const F = (n: number) => n.toFixed(1);

function tabs(views: NetView[], floors: FloorTab[], floor: string, c: ViewCtx) {
  const found = (f: string) => views.reduce((s, v) => s + [...v.g.nodes.values()].filter((n) => (n.floor?.id ?? '') === f && matches(v, n.id, c, c.cfg)).length, 0);
  const count = filtering(c); // where the devices that match are
  return html`<div class="flist" role="group" aria-label=${c.t('floor')}>${floors.map((f) => html`<button class="nb ${f.id === floor ? 'open' : ''}" data-floor=${f.id} aria-pressed=${f.id === floor}
    @click=${(e: Event) => { e.stopPropagation(); c.room!.onFloor(f.id); }}><i class="fdot" style="background:${c.floorColor(f.id || undefined)}"></i><span>${f.name}</span>${count ? html`<span class="cnt">${found(f.id)}</span>` : nothing}</button>`)}</div>`;
}

/** Of the links of the selected device only the backups its panel lists: here a room is where it is, not near what it hears. */
function backupsOnly(f: ReturnType<typeof focusOf>, views: NetView[], c: ViewCtx) {
  const v = f.id ? views.find((x) => x.g.nodes.has(f.id!)) : undefined;
  if (!v || v.g.nodes.get(f.id!)!.role === 'end') return f;
  const ok = new Set((v.topo.backups.get(f.id!) ?? []).filter((b) => b.raw >= minLqi(v, c.cfg)).slice(0, 6).map((b) => b.id));
  for (const e of f.hot) if (!e.route && !ok.has(e.a === f.id ? e.b : e.a)) f.hot.delete(e);
  f.related.clear();
  pathToRoot(v, f.id).forEach((p) => f.related.add(p));
  for (const e of f.hot) { f.related.add(e.a); f.related.add(e.b); }
  return f;
}

export const roomInputs = (rooms: Room[]): RoomIn[] => rooms.map((r) => ({ id: r.id, ids: r.devices.map((d) => d.id) }));

/** The names in a floor arranged by hand, where devices are at any distance: as long as the neighbours allow, and none on top of another. */
export function namesOf(net: Map<string, NetView>, L: Placed): Map<string, string> {
  const P = [...L.at], text = new Map<string, string>();
  for (const [id, p] of P) {
    let room = 100;
    for (const [o, q] of P) if (o !== id && Math.abs(q.y - p.y) < 14) room = Math.min(room, Math.abs(q.x - p.x) - 5);
    text.set(id, truncateMid(net.get(id)!.g.nodes.get(id)!.label, Math.max(6, Math.floor(room / 6))));
  }
  const on = labelsThatFit(P.map(([id, p]) => ({ id, x: p.x, y: p.y, w: text.get(id)!.length * 5.9, r: radius(net.get(id)!.g.nodes.get(id)!.role) })));
  for (const id of [...text.keys()]) if (!on.has(id)) text.delete(id);
  return text;
}
type Focus = ReturnType<typeof focusOf>;
export function nameOf(v: NetView, id: string, L: Placed, names: Map<string, string>, c: ViewCtx, f: Focus) {
  const p = L.at.get(id)!, text = names.get(id) ?? (f.id === id ? truncateMid(v.g.nodes.get(id)!.label, 16) : '');
  return text ? label(v, id, { x: p.x, y: p.y + 2 }, text, false, c, f, L.width) : nothing;
}
export const roomTitle = (name: string, n: number, b: RoomBox) => svg`<text class="rname" x=${F(b.x + 10)} y=${F(b.y + 15)} aria-hidden="true">${truncate(name, Math.max(3, Math.floor((b.w - 38) / 6.7)))}<tspan dx="6">${n}</tspan><title>${name}</title></text>`;
/** The links to draw: the routes, and those of the device selected. */
export const lineOf = (v: NetView, L: Pick<Placed, 'at'>, c: ViewCtx, f: Focus) => edgesOf(v).filter((e) => L.at.has(e.a) && L.at.has(e.b) && (e.route || f.hot.has(e))).map((e) => {
  const p = L.at.get(e.a)!, q = L.at.get(e.b)!;
  return edge(v, e, `M${F(p.x)} ${F(p.y)}L${F(q.x)} ${F(q.y)}`, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, c, f);
});

/** The picture behind a floor. In the theme's colour only its lines are drawn: how dark a spot is (light, on dark paper) is how solid it gets. */
export function pictureOf(p: PlanPic | undefined, at: Frame | undefined, c: ViewCtx) {
  if (!p || !at || c.room!.broken.has(p.id)) return nothing;
  const k = p.light ? -1.15 : 1.2, lines = [0.2126, 0.7152, 0.0722].map((v) => (v * k).toFixed(4)).join(' ');
  return svg`${p.tint ? svg`<filter id="picink" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix result="lines" values=${`0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${lines} ${p.light ? 1.1 : -0.12} 0`}></feColorMatrix><feFlood class="ink"></feFlood><feComposite operator="in" in2="lines"></feComposite></filter>` : nothing}
    <image class="floorpic" href=${c.room!.pictureUrl(p.id)} x=${F(at.x)} y=${F(at.y)} width=${F(at.w)} height=${F(at.h)} preserveAspectRatio="none" opacity=${p.show} filter=${p.tint ? 'url(#picink)' : 'none'} aria-hidden="true" @error=${() => c.room!.onBroken(p.id)}></image>`;
}

/** Room for the map, below the floor buttons. */
function space(c: ViewCtx, bar: boolean, W: number, H: number) {
  const pad = c.phone ? 10 : 14, top = !bar ? 12 : c.phone ? 60 : 52;
  return { pad, top, w: W - 2 * pad, h: Math.max(200, H - top - (c.phone && !c.cfg.hide.includes('legend') ? 64 : 14)) };
}
function automatic(views: NetView[], floor: string, rooms: Room[], c: ViewCtx, w: number, h: number) {
  const here = new Set(rooms.flatMap((r) => r.devices.map((d) => d.id)));
  const links = views.flatMap((v) => edgesOf(v).filter((e) => e.route && here.has(e.a) && here.has(e.b)).map((e): [string, string] => [e.a, e.b]));
  const cell = c.phone ? { cw: 100, ch: 50 } : { cw: 106, ch: 52 };
  const leaves = (v: NetView, id: string) => { const p = v.topo.parent.get(id); return !!p && v.g.nodes.has(p) && !here.has(p); };
  const marked = new Set(rooms.flatMap((r) => r.devices.filter((d) => leaves(d.v, d.id)).map((d) => d.id)));
  return roomsFor(`${views.map((v) => v.net).join('+')}|${floor}`, roomInputs(rooms), links, w, h, cell, marked);
}
/** The automatic layout of a floor as a plan to start from (1.15). */
export function automaticPlan(views: NetView[], floor: string, c: ViewCtx, W: number, H: number, snap: boolean): Plan {
  const { w, h } = space(c, true, W, H);
  return fromLayout(automatic(views, floor, roomsOf(views, floor, c), c, Math.max(200, w), h), snap);
}

export function renderRooms(views: NetView[], c: ViewCtx, W: number, H: number) {
  if (c.room?.arranger) return c.room.arranger.render(views, c, W, H);
  const floors = floorTabs(views, c.t), floor = c.room?.floor ?? '', start = c.room?.onArrange;
  const bar = floors.length > 1 || start ? html`<div class="floors" style="width:${W}px">${floors.length > 1 ? tabs(views, floors, floor, c) : nothing}${start
    ? html`<span class="sp"></span><button class="nb arrange" @click=${(e: Event) => { e.stopPropagation(); start(); }}>${icon('arrange', 15)}<span>${c.t('arr_btn')}</span></button>` : nothing}</div>` : nothing;
  const { pad, top, w, h } = space(c, bar !== nothing, W, H);
  if (w < 50 || H < 50) return html`${bar}`;
  const shown = roomsOf(views, floor, c), plan = c.room?.plan;
  // A floor arranged by hand also shows its rooms without a device of these networks.
  const every = plan ? roomsOf(c.room!.all, floor, c) : shown;
  const P = plan && place(plan, roomInputs(shown), roomInputs(every), undefined, w, h, c.phone);
  const A = P ? null : automatic(views, floor, shown, c, w, h);
  const L = P ?? { boxes: A!.boxes, at: A!.at, order: new Map(Object.entries(A!.kept.order)), width: w, height: A!.height };
  const rooms = P ? [...P.boxes.keys()].map((id) => shown.find((r) => r.id === id) ?? { ...every.find((r) => r.id === id)!, devices: [] }) : shown;
  const f = backupsOnly(focusOf(views, c), views, c), short = shortFloors(floors), level = new Map(floors.map((x, i) => [x.id, i]));
  const netOf = new Map(rooms.flatMap((r) => r.devices.map((d) => [d.id, d.v])));
  const order = [...(A ? A.kept.rows.flat() : L.order.keys())].flatMap((r) => L.order.get(r)!);
  const names = P && namesOf(netOf, P), left = pad + Math.max(0, (w - L.width) / 2), wide = Math.ceil(L.width);

  // Where devices are at any distance, a marker goes beside its dot, above or below it: where it covers least.
  const taken = !names ? [] : [...L.at].flatMap(([id, p]) => {
    const r = radius(netOf.get(id)!.g.nodes.get(id)!.role), half = (names.get(id)?.length ?? 0) * 3;
    return [[p.x - r, p.x + r, p.y - r, p.y + r], ...(half ? [[p.x - half, p.x + half, p.y + r + 5, p.y + r + 17]] : [])];
  });
  const freeSpot = (spots: [number, number][], wide: number) => {
    const bad = spots.map(([x, y]) => (x < 0 || x + wide > L.width || y < 9 || y > L.height - 9 ? 400 : 0)
      + taken.reduce((s, [l, r, t, b]) => s + Math.max(0, Math.min(r, x + wide) - Math.max(l, x)) * Math.max(0, Math.min(b, y + 9) - Math.max(t, y - 9)), 0));
    const [x, y] = spots[bad.indexOf(Math.min(...bad))];
    taken.push([x, x + wide, y - 9, y + 9]);
    return [x, y];
  };

  /** The marker of a device whose uplink goes to another floor. */
  const away = (v: NetView, id: string, room: string) => {
    const n = v.g.nodes.get(id)!, p = v.topo.parent.get(id), up = p ? v.g.nodes.get(p) : undefined;
    const to = up?.floor?.id ?? '';
    if (!up || to === floor) return nothing;
    const at = L.at.get(id)!, b = L.boxes.get(room)!, q = qOf(v, v.topo.plqi.get(id), c.cfg), poor = n.available && q === 'poor';
    const dir = !to || !floor ? '→' : level.get(to)! > level.get(floor)! ? '↓' : '↑';
    const text = `${dir} ${short.get(to)}${poor ? ' !' : ''}`, wide = text.length * 5.7 + 10;
    const off = radius(n.role) + (marksOf(v, id, c).length ? 14 : 5);
    let x = at.x + off + wide > b.x + b.w - 1 ? at.x - off - wide : at.x + off, y = at.y - 3;
    if (names) [x, y] = freeSpot([[at.x + off, y], [at.x - off - wide, y], [at.x - wide / 2, at.y - 19], [at.x - wide / 2, at.y + 31]], wide);
    const tip = c.t('rm_away_tip', { name: up.label, floor: floors[level.get(to)!].name });
    const go = (e: Event) => { e.preventDefault(); e.stopPropagation(); c.onPin(up.id); };
    return svg`<g class="away ${f.dimNode(v, id) ? 'dim' : ''} ${n.available ? '' : 'off'}" transform="translate(${F(x)} ${F(y)})" role="button" tabindex="0" data-to=${up.id} aria-label=${`${text} ${n.label}: ${tip}`} style="--stroke:${n.available ? QCOL[q] : QCOL.poor}"
      @click=${go} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') go(e); }}>
      <rect class="hit" x="-3" y="-15" width=${wide + 6} height="30"></rect><rect class="pillbox" y="-9" width=${wide} height="18" rx="9"></rect><text x=${wide / 2} y="0.5">${text}</text><title>${tip}</title></g>`;
  };

  return html`${bar}<svg class="mesh rooms ${P?.pic && !c.room!.broken.has(plan!.pic!.id) ? 'haspic' : ''}" style="margin:${bar === nothing ? top : 0}px ${pad}px 0 ${F(left)}px" width=${wide} height=${Math.ceil(L.height)} viewBox="0 0 ${wide} ${Math.ceil(L.height)}">
    ${pictureOf(plan?.pic, P?.pic, c)}
    ${repeat(rooms, (r) => r.id, (r) => { const b = L.boxes.get(r.id)!; return svg`<rect class="room ${c.area && c.area === r.id ? 'on' : ''}" x=${F(b.x + 0.5)} y=${F(b.y + 0.5)} width=${F(b.w - 1)} height=${F(b.h - 1)} rx="10"></rect>`; })}
    <g>${views.flatMap((v) => lineOf(v, L, c, f))}</g>
    ${repeat(rooms, (r) => r.id, (r) => {
      const b = L.boxes.get(r.id)!, ids = L.order.get(r.id)!, chars = Math.floor((b.cell - 2 * shiftOf(b.cell) - 5) / 6);
      return svg`<g role="group" aria-label=${c.t('rm_label', { name: r.name, n: r.devices.length })}>
        ${roomTitle(r.name, r.devices.length, b)}
        ${repeat(ids, (id) => id, (id) => P ? nameOf(netOf.get(id)!, id, P, names!, c, f) : label(netOf.get(id)!, id, { x: L.at.get(id)!.x, y: L.at.get(id)!.y + 2 }, truncateMid(netOf.get(id)!.g.nodes.get(id)!.label, chars), false, c, f))}
        ${repeat(ids, (id) => id, (id) => svg`${node(netOf.get(id)!, id, L.at.get(id)!, order, c, f)}${away(netOf.get(id)!, id, r.id)}`)}</g>`;
    })}</svg>`;
}

/** The side panel with nothing selected: this floor's numbers, its rooms, worst first, and where its uplinks go. */
export function roomsOverview(views: NetView[], c: ViewCtx) {
  const floor = c.room!.floor, rooms = roomsOf(views, floor, c), floors = floorTabs(views, c.t), up = uplinksOf(views, floor);
  const nodes = views.flatMap((v) => [...v.g.nodes.values()].filter((n) => (n.floor?.id ?? '') === floor));
  const tile = (n: number, key: 'st_routers' | 'st_ends' | 'st_weak' | 'st_offline', cls = '') => html`<div class=${n ? cls : ''}><b>${n}</b><span>${c.t(key)}</span></div>`;
  const link = (name: unknown, value: unknown, go: () => void, cls = '') => html`<div class="kv link ${cls}" role="button" tabindex="0" @click=${go}
    @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }}><span>${name}</span><b>${value}</b></div>`;
  const plain = (name: unknown, value: unknown, cls = '') => html`<div class="kv ${cls}"><span>${name}</span><b>${value}</b></div>`;
  const worst = [...rooms].sort((a, b) => b.weak + b.offline - a.weak - a.offline);
  return html`<section>
    ${floors.length > 1 ? html`<h4>${floors.find((f) => f.id === floor)?.name}</h4>` : nothing}
    <div class="stats">${tile(nodes.filter((n) => n.role === 'router').length, 'st_routers')}${tile(nodes.filter((n) => n.role === 'end').length, 'st_ends')}${
      tile(rooms.reduce((s, r) => s + r.weak, 0), 'st_weak', 'warnv')}${tile(rooms.reduce((s, r) => s + r.offline, 0), 'st_offline', 'badv')}</div>
    <div class="k">${c.t('map')}</div>
    ${worst.map((r) => {
      const bad = [r.weak ? c.t('c_weak', { n: r.weak }) : '', r.offline ? c.t('offline_count', { n: r.offline }) : ''].filter(Boolean).join(' · ');
      const cls = `roomrow ${bad ? '' : 'fine'} ${r.id && c.area === r.id ? 'on' : ''}`;
      return r.id ? link(r.name, bad || c.t('rm_ok'), () => c.onArea(c.area === r.id ? null : r.id), cls) : plain(r.name, bad || c.t('rm_ok'), cls);
    })}
    ${floors.length > 1 ? html`<div class="k">${c.t('rm_floors')}</div>
      ${floors.filter((x) => up.away.has(x.id)).map((x) => link(x.name, up.away.get(x.id), () => c.room!.onFloor(x.id), 'floorrow'))}
      ${plain(c.t('rm_within'), up.within)}` : nothing}
  </section>`;
}
