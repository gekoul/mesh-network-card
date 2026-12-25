// Web view geometry (1.10): kept places fitted to the map, with room for the names. Pure.
import type { NetView } from './common';
import { treeOf } from './graph';
import type { Places } from './places';

export interface Box { x: number; y: number; w: number; h: number }
export type Points = Map<string, { x: number; y: number }>;

/** One area per network: side by side, or stacked on a phone and on a tall card. */
export function netBoxes(views: NetView[], W: number, H: number, phone: boolean): Box[] {
  const total = views.reduce((n, v) => n + v.g.nodes.size, 0) || 1;
  const share = views.map((v) => Math.max(views.length > 2 ? 0.24 : 0.28, v.g.nodes.size / total));
  const sum = share.reduce((a, b) => a + b, 0);
  const tall = phone || H > W;
  let at = 0;
  return share.map((s) => {
    const len = (s / sum) * (tall ? H : W);
    const b = tall ? { x: 0, y: at, w: W, h: len } : { x: at, y: 0, w: len, h: H };
    at += len;
    return b;
  });
}

/** Pixels for every device: names get room of their own on wide cards; devices without a connection go in rows along the bottom. */
export function fitWeb(v: NetView, places: Places, box: Box, phone: boolean): Points {
  const out: Points = new Map();
  const T = treeOf(v);
  const loose = [...T.order, ...T.loose].filter((id) => !places[id]);
  const cw = phone ? 18 : 88, ch = phone ? 18 : 27;
  const left = !phone && box.x === 0 ? 48 : 0; // the zoom buttons
  const w = box.w - left;
  const perRow = Math.max(1, Math.floor(w / (phone ? 24 : 92)));
  const rows = Math.ceil(loose.length / perRow), rowH = phone ? 24 : 32;
  const h = Math.max(60, box.h - rows * rowH);
  loose.forEach((id, i) => {
    const r = Math.floor(i / perRow), inRow = Math.min(perRow, loose.length - r * perRow);
    out.set(id, { x: box.x + left + ((i % perRow) + 0.5) * (w / inRow), y: box.y + box.h - (rows - r) * rowH + (phone ? 8 : 10) });
  });
  const mx = phone ? 22 : 54, top = phone ? 20 : 18, bottom = phone ? 20 : 30;
  const x0 = box.x + mx, x1 = Math.max(x0 + 1, box.x + box.w - mx), y0 = box.y + top, y1 = Math.max(y0 + 1, box.y + h - bottom);
  const P = Object.entries(places).filter(([id]) => v.g.nodes.has(id)).map(([id, [px, py]]) => ({ id, x: x0 + px * (x1 - x0), y: y0 + py * (y1 - y0) }));
  const n = P.length;
  for (let t = 0, limit = Math.min(600, 1.6e7 / (n * n || 1)); t < limit; t++) {
    let moved = false;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, ox = cw - Math.abs(dx), oy = ch - Math.abs(dy);
        if (ox <= 0.5 || oy <= 0.5) continue;
        moved = true;
        if (ox / 3 < oy) { const s = ((dx < 0 ? -1 : 1) * ox) / 4; a.x -= s; b.x += s; }
        else { const s = ((dy < 0 ? -1 : 1) * oy) / 4; a.y -= s; b.y += s; }
      }
    for (const p of P) { p.x = Math.min(x1, Math.max(x0, p.x)); p.y = Math.min(y1, Math.max(y0, p.y)); }
    if (!moved) break;
  }
  for (const p of P) out.set(p.id, { x: p.x, y: p.y });
  return out;
}

export interface LabelBox { id: string; x: number; y: number; /** Width of the name. */ w: number; /** Size of the dot; larger ones are named first. */ r: number; must?: boolean }

/** Which names can be written under their dots without covering another name or dot. */
export function labelsThatFit(items: LabelBox[]): Set<string> {
  const on = new Set<string>();
  const put: LabelBox[] = [];
  const by = [...items].sort((a, b) => Number(!!b.must) - Number(!!a.must) || b.r - a.r);
  for (const a of by) {
    const y0 = a.y + a.r + 3, y1 = y0 + 11;
    const hits = (l: number, r: number, t: number, b: number) => a.x - a.w / 2 < r && a.x + a.w / 2 > l && y0 < b && y1 > t;
    if (!a.must && (put.some((b) => hits(b.x - b.w / 2 - 3, b.x + b.w / 2 + 3, b.y + b.r + 3, b.y + b.r + 14)) || items.some((b) => b !== a && hits(b.x - b.r, b.x + b.r, b.y - b.r + 2, b.y + b.r)))) continue;
    on.add(a.id);
    put.push(a);
  }
  return on;
}
