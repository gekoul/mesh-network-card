// Web view geometry (1.10): kept places fitted to the map, with room for the names. Pure.
import type { NetView } from './common';
import { edgesOf, treeOf } from './graph';
import { clearLines, relax, type Drawing } from './planar';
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

/** Pixels for every device: names get room of their own on wide cards, without making route lines cross; devices without a connection go in rows along the bottom. */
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
  const ids = Object.keys(places).filter((id) => v.g.nodes.has(id)), n = ids.length;
  const at = new Map(ids.map((id, i) => [id, i]));
  const D: Drawing = {
    x: Float64Array.from(ids, (id) => x0 + places[id][0] * (x1 - x0)), y: Float64Array.from(ids, (id) => y0 + places[id][1] * (y1 - y0)),
    routes: edgesOf(v).filter((e) => e.route && at.has(e.a) && at.has(e.b)).map((e) => [at.get(e.a)!, at.get(e.b)!]),
  };
  const { x, y } = D;
  relax(D, Math.min(200, Math.max(20, 7e5 / (n * n || 1))), { x0, y0, x1, y1 }, (fx, fy) => {
    let moved = clearLines(D, phone ? 9 : 13, fx, fy);
    if (left) for (let i = 0; i < n; i++) { // out from under the zoom buttons, name included
      const ox = box.x + left + 46 - x[i], oy = y[i] - (box.y + box.h - 128);
      if (ox > 0.5 && oy > 0.5) { moved = true; if (ox < oy) fx[i] += ox; else fy[i] -= oy; }
    }
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = x[j] - x[i], dy = y[j] - y[i], ox = cw - Math.abs(dx), oy = ch - Math.abs(dy);
        if (ox <= 0.5 || oy <= 0.5) continue;
        moved = true;
        if (ox / 3 < oy) { const s = ((dx < 0 ? -1 : 1) * ox) / 4; fx[i] -= s; fx[j] += s; }
        else { const s = ((dy < 0 ? -1 : 1) * oy) / 4; fy[i] -= s; fy[j] += s; }
      }
    return moved;
  }, 3);
  ids.forEach((id, i) => out.set(id, { x: x[i], y: y[i] }));
  return out;
}

export interface LabelBox { id: string; x: number; y: number; /** Middle of the name, when not under the dot. */ nameX?: number; /** Width of the name. */ w: number; /** Size of the dot; larger ones are named first. */ r: number; must?: boolean }

/** Which names can be written under their dots without covering another name or dot. */
export function labelsThatFit(items: LabelBox[]): Set<string> {
  const on = new Set<string>();
  const put: LabelBox[] = [];
  const by = [...items].sort((a, b) => Number(!!b.must) - Number(!!a.must) || b.r - a.r);
  for (const a of by) {
    const ax = a.nameX ?? a.x, y0 = a.y + a.r + 3, y1 = y0 + 11;
    const hits = (l: number, r: number, t: number, b: number) => ax - a.w / 2 < r && ax + a.w / 2 > l && y0 < b && y1 > t;
    if (!a.must && (put.some((b) => hits((b.nameX ?? b.x) - b.w / 2 - 3, (b.nameX ?? b.x) + b.w / 2 + 3, b.y + b.r + 3, b.y + b.r + 14)) || items.some((b) => b !== a && hits(b.x - b.r, b.x + b.r, b.y - b.r + 2, b.y + b.r)))) continue;
    on.add(a.id);
    put.push(a);
  }
  return on;
}
