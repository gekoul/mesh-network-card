// Arrange mode of the Rooms view (1.15): the floor as a sheet on which rooms are moved and resized and devices put in their place, with
// the mouse, a finger or the keyboard. Nothing is kept until Save; the card's own actions are off meanwhile.
import { html, nothing, svg } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import type { NetView, ViewCtx } from './common';
import { focusOf, node } from './graph-draw';
import { icon } from './icons';
import { extent, fitPicture, GRID, moveDevice, moveRoom, place, scaleFor, sizeRoom, type Frame, type Placed, type Plan, type PlanPic } from './rooms-plan';
import { floorTabs, lineOf, nameOf, namesOf, pictureOf, roomInputs, roomsOf, roomTitle } from './rooms';

interface Step { plan: Plan; frame: Frame; auto: boolean }
interface Drag { pointer: number; kind: 'room' | 'size' | 'device'; room: string; id: string; side: string; x: number; y: number; /** Where the device was, in units. */ from: { x: number; y: number }; base: Plan; moved: boolean }
export interface Host { changed: () => void; /** The automatic layout of this floor. */ automatic: (snap: boolean) => Plan; /** null: back to the automatic layout. */ save: (plan: Plan | null) => Promise<void>; close: () => void;
  /** Reads a picture file for behind the rooms; absent where Home Assistant cannot keep one. Fails on a file that is no picture. */
  picture?: (file: File) => Promise<{ id: string; ratio: number; light: boolean }> }

const EDGE = 2 * GRID, SIDES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const sheet = (p: Plan, known: Set<string>): Frame => {
  const e = extent({ ...p, rooms: Object.fromEntries(Object.entries(p.rooms).filter(([id]) => known.has(id))) });
  return { x: e.x - EDGE, y: e.y - EDGE, w: e.w + 2 * EDGE, h: e.h + 2 * EDGE };
};
const join = (a: Frame, b: Frame): Frame => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

export class Arranger {
  sel: string | null = null;
  /** The device picked last. */
  dev: string | null = null;
  snap = true;
  /** Nothing changed since "Arrange this floor for me": saving gives the floor back to the automatic layout. */
  auto = false;
  busy = false;
  error: string | null = null;
  /** The file chosen is not a picture. */
  bad = false;
  frame: Frame;
  private past: Step[] = [];
  private drag?: Drag;
  /** The plan before the slider under way. */
  private was?: Plan;
  private last?: Placed;

  constructor(readonly floor: string, public plan: Plan, private readonly known: Set<string>, private readonly host: Host) {
    this.frame = sheet(plan, known);
  }

  get changed() { return this.past.length > 0; }

  private set(plan: Plan, was: Plan = this.plan) {
    this.past = [...this.past.slice(-99), { plan: was, frame: this.frame, auto: this.auto }];
    this.plan = plan;
    this.auto = false;
    this.error = null;
    this.bad = false;
    this.frame = join(this.frame, sheet(plan, this.known)); // the sheet grows when a room is put at its edge
  }

  undo = () => {
    const s = this.past[this.past.length - 1];
    if (!s || this.busy) return;
    this.past = this.past.slice(0, -1);
    ({ plan: this.plan, frame: this.frame, auto: this.auto } = s);
    this.host.changed();
  };
  automatic = () => {
    const plan = this.host.automatic(this.snap), pic = this.plan.pic;
    // With a picture the floor stays one arranged by hand: the automatic layout has none.
    this.set(pic ? { ...plan, pic: { ...pic, box: fitPicture(extent(plan), pic.box[2] / pic.box[3]) } } : plan);
    this.auto = !pic;
    this.frame = sheet(this.plan, this.known);
    this.sel = this.dev = null;
    this.host.changed();
  };
  // ---- the picture behind the rooms ---------------------------------------------------------------------------------
  private choose = async (e: Event) => {
    const el = e.target as HTMLInputElement, file = el.files?.[0];
    el.value = ''; // the same file can be chosen again
    if (!file || this.busy || !this.host.picture) return;
    this.busy = true;
    this.bad = false;
    this.host.changed();
    try {
      const { ratio, ...p } = await this.host.picture(file), old = this.plan.pic;
      const rooms = extent({ rooms: Object.fromEntries(Object.entries(this.plan.rooms).filter(([id]) => this.known.has(id))) });
      // In place of another it keeps its corner and width: often it is the same plan, drawn better.
      this.set({ ...this.plan, pic: { show: old?.show ?? 0.6, tint: old?.tint ?? true, ...p, box: old ? [old.box[0], old.box[1], old.box[2], old.box[2] / ratio] : fitPicture(rooms, ratio) } });
    } catch { this.bad = true; }
    this.busy = false;
    this.host.changed();
  };
  private removePicture = () => { const { pic: _, ...plan } = this.plan; this.set(plan); this.host.changed(); };
  /** While a slider moves the picture follows; one step of Undo when it is let go. */
  private slide(p: Partial<PlanPic>) {
    this.was ??= this.plan;
    this.plan = { ...this.plan, pic: { ...this.plan.pic!, ...p } };
    this.host.changed();
  }
  private slid = () => {
    if (this.was) this.set(this.plan, this.was);
    this.was = undefined;
    this.host.changed();
  };
  private pictureRows(c: ViewCtx) {
    const p = this.plan.pic, can = !!this.host.picture;
    if (!p && !can) return nothing;
    const pick = (label: string) => html`<button class="nb pick" ?disabled=${this.busy} @click=${(e: Event) => ((e.currentTarget as Element).nextElementSibling as HTMLElement).click()}>${label}</button><input type="file" accept="image/*" hidden aria-label=${label} @change=${this.choose}>`;
    const slider = (cls: string, label: string, min: number, max: number, step: number, value: number, set: (v: number) => void) => html`<label class="slide ${cls}"><span>${label}</span><input type="range" min=${min} max=${max} step=${step} .value=${String(value)} ?disabled=${this.busy}
      @input=${(e: Event) => set(Number((e.target as HTMLInputElement).value))} @change=${this.slid}></label>`;
    return html`${p ? html`
      ${slider('show', c.t('pic_show'), 10, 100, 5, Math.round(p.show * 100), (v) => this.slide({ show: v / 100 }))}
      ${slider('size', c.t('pic_size'), 300, 2000, 10, Math.round(p.box[2]), (v) => this.slide({ box: [p.box[0], p.box[1], v, (v * p.box[3]) / p.box[2]] }))}
      <button class="mr tint" role="switch" aria-checked=${p.tint} ?disabled=${this.busy} @click=${() => { this.slide({ tint: !p.tint }); this.slid(); }}><span class="g">${c.t('pic_tint')}</span><i class="tg ${p.tint ? 'on' : ''}"></i></button>
      <span class="acts">${can ? pick(c.t('pic_replace')) : nothing}<button class="nb rmpic" ?disabled=${this.busy} @click=${this.removePicture}>${c.t('pic_remove')}</button></span>` : pick(c.t('pic_add'))}
      ${this.bad ? html`<div class="note" role="alert">${c.t('pic_bad')}</div>` : nothing}`;
  }

  toggleSnap = () => { this.snap = !this.snap; this.host.changed(); };
  cancel = () => { if (!this.busy) this.host.close(); };
  save = async () => {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.host.changed();
    try {
      await this.host.save(this.auto ? null : this.plan);
      this.host.close();
    } catch (e) {
      this.error = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
    }
    this.busy = false;
    this.host.changed();
  };
  /** Escape: lets go of the room, then leaves, but never throws changes away. */
  escape() {
    if (this.drag) { this.plan = this.drag.base; this.drag = undefined; }
    else if (this.sel !== null) this.sel = this.dev = null;
    else if (!this.changed) return this.cancel();
    this.host.changed();
  }

  // ---- pointer ----------------------------------------------------------------------------------------------------
  private unit(id: string) { const p = this.last!.at.get(id)!, { s, frame } = this.last!; return { x: p.x / s + frame.x, y: p.y / s + frame.y }; }
  private roomOf(id: string) { return [...this.last!.order].find(([, ids]) => ids.includes(id))?.[0]; }

  private down = (e: PointerEvent) => {
    if (e.button || this.busy || !this.last || this.drag) return;
    const el = (e.target as Element).closest<SVGElement>('[data-side], [data-id], [data-room]');
    if (!el) { this.sel = this.dev = null; this.host.changed(); return; }
    e.preventDefault();
    const { side = '', id = '' } = el.dataset, room = side ? this.sel! : id ? this.roomOf(id)! : el.dataset.room!;
    if (!side) el.focus({ preventScroll: true });
    this.sel = room;
    this.dev = id || null;
    this.drag = { pointer: e.pointerId, kind: side ? 'size' : id ? 'device' : 'room', room, id, side, x: e.clientX, y: e.clientY, from: id ? this.unit(id) : { x: 0, y: 0 }, base: this.plan, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    this.host.changed();
  };
  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const s = this.last!.s, dx = (e.clientX - d.x) / s, dy = (e.clientY - d.y) / s;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    this.plan = d.kind === 'device' ? moveDevice(d.base, d.room, d.id, d.from.x + dx, d.from.y + dy, this.snap)
      : d.kind === 'size' ? sizeRoom(d.base, d.room, d.side, dx, dy, this.snap, this.last!.frame) : moveRoom(d.base, d.room, dx, dy, this.snap, this.last!.frame);
    this.host.changed();
  };
  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    this.drag = undefined;
    if (e.type === 'pointercancel') this.plan = d.base;
    else if (d.moved && this.plan !== d.base) this.set(this.plan, d.base);
    this.host.changed();
  };

  // ---- keyboard ---------------------------------------------------------------------------------------------------
  private key = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); return; }
    const el = (e.target as Element).closest<SVGElement>('[data-id], [data-room]');
    const to = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!el || this.busy || this.drag) return;
    const id = el.dataset.id, room = id ? this.roomOf(id) : el.dataset.room;
    if (room === undefined || (!to && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    e.stopPropagation();
    this.sel = room;
    this.dev = id ?? null;
    if (to) {
      const step = this.snap ? GRID : 5, dx = to[0] * step, dy = to[1] * step;
      if (id) { const p = this.unit(id); this.set(moveDevice(this.plan, room, id, p.x + dx / 2, p.y + dy / 2, this.snap)); }
      else this.set(e.shiftKey ? sizeRoom(this.plan, room, 'se', dx, dy, this.snap, this.last!.frame) : moveRoom(this.plan, room, dx, dy, this.snap, this.last!.frame));
    }
    this.host.changed();
  };

  // ---- drawing ----------------------------------------------------------------------------------------------------
  private buttons(c: ViewCtx) {
    return html`<button class="nb undo" ?disabled=${!this.changed || this.busy} @click=${this.undo}>${icon('undo', 15)}${c.t('undo')}</button>
      <button class="nb cancel" ?disabled=${this.busy} @click=${this.cancel}>${c.t('cancel')}</button>
      <button class="nb save open" ?disabled=${this.busy} @click=${this.save}>${c.t('save')}</button>`;
  }
  private snapRow(c: ViewCtx) {
    return html`<button class="mr snap" role="switch" aria-checked=${this.snap} @click=${this.toggleSnap}><span class="g">${c.t('arr_snap')}</span><i class="tg ${this.snap ? 'on' : ''}"></i></button>`;
  }
  private autoButton(c: ViewCtx) { return html`<button class="nb auto" ?disabled=${this.busy} @click=${this.automatic}>${c.t('arr_auto')}</button>`; }

  render(views: NetView[], c: ViewCtx, W: number, H: number) {
    const floors = floorTabs(views, c.t), here = floors.find((f) => f.id === this.floor), side = c.room!.panel;
    const bar = html`<div class="floors arrbar">
      ${side ? floors.length > 1 ? floors.map((f) => html`<button class="nb ${f.id === this.floor ? 'open' : ''}" disabled><i class="fdot" style="background:${c.floorColor(f.id || undefined)}"></i><span>${f.name}</span></button>`) : nothing
        : html`<b class="arrname">${here?.name}</b>${this.snapRow(c)}${this.autoButton(c)}`}
      <span class="acts">${this.buttons(c)}</span></div>
      ${!side && (this.host.picture || this.plan.pic) ? html`<div class="floors picbar">${this.pictureRows(c)}</div>` : nothing}
      ${this.error ? html`<div class="banner err" role="alert">${c.t('arr_failed', { msg: this.error })}</div>` : nothing}
      ${this.auto && !side ? html`<div class="banner" role="status">${c.t('arr_auto_note')}</div>` : nothing}`;
    const pad = 14, w = W - 2 * pad, h = Math.max(200, H - (side ? 52 : 144) - 14);
    if (w < 50) return bar;
    const all = c.room!.all, shown = roomsOf(views, this.floor, c), rooms = roomsOf(all, this.floor, c);
    // The sheet takes what the card has to spare, so there is room to move things to.
    const s = scaleFor(this.frame, w, h, false), frame = { ...this.frame, w: Math.max(this.frame.w, w / s), h: Math.max(this.frame.h, h / s) };
    const L = (this.last = place(this.plan, roomInputs(shown), roomInputs(rooms), frame, w, h, false));
    const q: ViewCtx = { ...c, hover: null, pin: null, onHover: () => {}, onPin: () => {}, onKey: () => {} };
    const f = focusOf(views, q), net = new Map(shown.flatMap((r) => r.devices.map((d) => [d.id, d.v]))), names = namesOf(net, L);
    const by = new Map(rooms.map((r) => [r.id, r])), list = [...L.boxes.keys()].filter((id) => by.has(id));
    const g = GRID * L.s, sel = this.sel !== null ? L.boxes.get(this.sel) : undefined, dot = this.dev ? L.at.get(this.dev) : undefined;
    const size = (id: string) => shown.find((r) => r.id === id)?.devices.length ?? 0;
    return html`${bar}<svg class="mesh rooms arranging ${L.pic ? 'haspic' : ''}" style="margin:0 ${pad}px" width=${Math.ceil(L.width)} height=${Math.ceil(L.height)} viewBox="0 0 ${Math.ceil(L.width)} ${Math.ceil(L.height)}"
      @pointerdown=${this.down} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.up} @keydown=${this.key}>
      <defs><pattern id="arrgrid" width=${g} height=${g} patternUnits="userSpaceOnUse"><circle class="griddot" cx="1" cy="1" r="1"></circle></pattern></defs>
      ${pictureOf(this.plan.pic, L.pic, c)}
      ${this.snap ? svg`<rect class="grid" width="100%" height="100%" fill="url(#arrgrid)"></rect>` : nothing}
      ${repeat(list, (id) => id, (id) => { const b = L.boxes.get(id)!, r = by.get(id)!; return svg`<rect class="room ${this.sel === id ? 'on' : ''}" data-room=${id} tabindex="0" role="button" aria-pressed=${this.sel === id} aria-label=${c.t('rm_label', { name: r.name, n: size(id) })}
        x=${b.x.toFixed(1)} y=${b.y.toFixed(1)} width=${b.w.toFixed(1)} height=${b.h.toFixed(1)} rx="10"></rect>`; })}
      <g class="links">${views.flatMap((v) => lineOf(v, L, q, f))}</g>
      ${repeat(list, (id) => id, (id) => svg`<g>${roomTitle(by.get(id)!.name, size(id), L.boxes.get(id)!)}
        ${repeat(L.order.get(id)!, (d) => d, (d) => svg`${nameOf(net.get(d)!, d, L, names, q, f)}${node(net.get(d)!, d, L.at.get(d)!, [], q, f)}`)}</g>`)}
      ${dot ? svg`<circle class="picked" cx=${dot.x} cy=${dot.y} r="16"></circle>` : nothing}
      ${sel ? SIDES.map((s) => {
        const x = sel.x + (s.includes('w') ? 0 : s.includes('e') ? sel.w : sel.w / 2), y = sel.y + (s.includes('n') ? 0 : s.includes('s') ? sel.h : sel.h / 2);
        return svg`<g class="grip ${s}" data-side=${s} transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" aria-hidden="true"><rect class="hit" x="-13" y="-13" width="26" height="26"></rect><rect class="gripbox" x="-5" y="-5" width="10" height="10" rx="2.5"></rect></g>`;
      }) : nothing}</svg>`;
  }

  /** What the side panel shows meanwhile. */
  panel(views: NetView[], c: ViewCtx) {
    const name = floorTabs(views, c.t).find((f) => f.id === this.floor)?.name ?? '';
    const room = this.sel === null ? undefined : roomsOf(c.room!.all, this.floor, c).find((r) => r.id === this.sel);
    return html`<div class="info arrange">
      <h4>${c.t('arr_title', { floor: name })}</h4>
      <p>${c.t('arr_help')}</p><p>${c.t('arr_keys')}</p>
      ${room ? html`<div class="k">${room.name}</div>` : nothing}
      <p>${c.t('arr_area')}</p>
      <div class="k">${c.t('arr_floor')}</div>
      ${this.snapRow(c)}${this.autoButton(c)}
      ${this.auto ? html`<div class="note" role="status">${c.t('arr_auto_note')}</div>` : nothing}
      ${this.host.picture || this.plan.pic ? html`<div class="k">${c.t('pic')}</div><p>${c.t(this.plan.pic ? 'pic_help' : 'pic_sub')}</p><div class="picrows">${this.pictureRows(c)}</div>` : nothing}
      <div class="k">${c.t('arr_keep')}</div>
      <p>${c.t('arr_keep_sub')}</p></div>`;
  }
}
