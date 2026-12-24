// Ring geometry, pure (spec §6.3, §6.5). One ring per network; in Both mode the rings share the floor arcs.
import type { NetView } from './common';

export interface RingNode { id: string; x: number; y: number; a: number; r: number; ring: number }
export interface FloorArc { floorId: string; name: string; a0: number; a1: number }
export interface RingLayout {
  cx: number;
  cy: number;
  radii: number[];
  nodes: Map<string, RingNode>;
  /** Ring order per ring, for arrow-key navigation. */
  order: string[][];
  arcs: FloorArc[];
  labelChars: number[];
  maxDots: number;
}

export interface LayoutOpts { phone: boolean; labelChars?: number }

const NONE = '\u0000none';

/** Routers and roots on the ring: by floor (top first), then area, then label; a root first in its floor group. */
export function ringMembers(v: NetView): { floorId: string; name: string; colorIndex: number; ids: string[] }[] {
  const groups = new Map<string, { floorId: string; name: string; colorIndex: number; ids: string[] }>();
  for (const n of v.g.nodes.values()) {
    if (n.role === 'end') continue;
    const k = n.floor?.id ?? NONE;
    if (!groups.has(k)) groups.set(k, { floorId: k, name: n.floor?.name ?? '', colorIndex: n.floor?.colorIndex ?? 999, ids: [] });
    groups.get(k)!.ids.push(n.id);
  }
  const N = v.g.nodes;
  for (const gr of groups.values())
    gr.ids.sort((a, b) => {
      const A = N.get(a)!, B = N.get(b)!;
      if ((A.role === 'root') !== (B.role === 'root')) return A.role === 'root' ? -1 : 1;
      return (A.area?.name ?? '~').localeCompare(B.area?.name ?? '~') || A.label.localeCompare(B.label);
    });
  return [...groups.values()].sort((a, b) => a.colorIndex - b.colorIndex);
}

export function layoutRings(views: NetView[], W: number, H: number, o: LayoutOpts): RingLayout {
  const dual = views.length > 1;
  const maxDots = o.phone || views.length > 2 ? 3 : dual ? 4 : 5;
  const members = views.map(ringMembers);
  // Shared floor spans: each floor gets the width of its busiest ring.
  const floors = new Map<string, { name: string; colorIndex: number; w: number }>();
  for (const m of members)
    for (const gr of m) {
      const f = floors.get(gr.floorId) ?? { name: gr.name, colorIndex: gr.colorIndex, w: 0 };
      f.w = Math.max(f.w, gr.ids.length);
      floors.set(gr.floorId, f);
    }
  const fl = [...floors.entries()].sort((a, b) => a[1].colorIndex - b[1].colorIndex);
  const gap = fl.length > 1 ? 1.2 : 0;
  const slots = fl.reduce((s, [, f]) => s + f.w + gap, 0) || 1;
  const slot = (2 * Math.PI) / slots;

  const labelChars = views.map((_, i) => (o.phone ? 0 : o.labelChars ?? (dual ? [16, 12, 10][i] ?? 10 : 22)));
  const longest = views.map((v, i) =>
    Math.min(labelChars[i], Math.max(0, ...[...v.g.nodes.values()].filter((n) => n.role !== 'end').map((n) => n.label.length))),
  );
  const margin = 14 + maxDots * 7 + (o.phone ? 6 : longest[0] * 6.4 + 10);
  const cx = W / 2, cy = H / 2;
  const R = Math.max(o.phone ? 90 : 110, Math.min(W, H) / 2 - margin);
  // 1.5.1: one ring per network. Three networks (Zigbee, Thread, Z-Wave) get a third, innermost ring; before, the third had no
  // radius and its nodes were drawn at the corner.
  const radii = views.length > 2 ? [R, R * 0.62, R * 0.3] : dual ? [R, R * 0.56] : [R];

  const nodes = new Map<string, RingNode>();
  const order: string[][] = views.map(() => []);
  const arcs: FloorArc[] = [];
  let a = -Math.PI / 2 - (gap * slot) / 2;
  for (const [fid, f] of fl) {
    a += (gap * slot) / 2;
    const span = f.w * slot;
    if (fid !== NONE || fl.length > 1) arcs.push({ floorId: fid === NONE ? '' : fid, name: f.name, a0: a, a1: a + span });
    members.forEach((m, ring) => {
      const gr = m.find((g) => g.floorId === fid);
      if (!gr) return;
      gr.ids.forEach((id, i) => {
        const ang = a + ((i + 0.5) * span) / gr.ids.length;
        const r = radii[ring];
        nodes.set(id, { id, a: ang, r, ring, x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
        order[ring].push(id);
      });
    });
    a += span + (gap * slot) / 2;
  }
  return { cx, cy, radii, nodes, order, arcs, labelChars, maxDots };
}

/** Point at angle a, radius r around the layout centre. */
export const polar = (L: RingLayout, a: number, r: number) => ({ x: L.cx + r * Math.cos(a), y: L.cy + r * Math.sin(a) });

/** SVG arc path along the circle of radius r. */
export function arcPath(L: RingLayout, a0: number, a1: number, r: number): string {
  const p0 = polar(L, a0, r), p1 = polar(L, a1, r);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p0.x.toFixed(1)},${p0.y.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 ${large} 1 ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
}

/** Uplink curve, bent toward the centre so links bundle. */
export function curve(L: RingLayout, a: { x: number; y: number }, b: { x: number; y: number }, bend = 0.45): string {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const qx = L.cx + (mx - L.cx) * bend, qy = L.cy + (my - L.cy) * bend;
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

/** The middle of curve(a, b), where a poor link's mark sits (1.7). */
export function curveMid(L: RingLayout, a: { x: number; y: number }, b: { x: number; y: number }, bend = 0.45): { x: number; y: number } {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  return { x: (mx + L.cx + (mx - L.cx) * bend) / 2, y: (my + L.cy + (my - L.cy) * bend) / 2 };
}

/** Rounded hexagon (Thread nodes), centred on x,y. */
export function hexPath(x: number, y: number, r: number): string {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
  });
  return `M${pts.join('L')}Z`;
}
