// Columns view geometry (1.10): one column per hop from the root, every name on its own line. Pure.
import type { NetView } from './common';
import { treeOf } from './graph';

export interface ColumnsLayout {
  nodes: Map<string, { x: number; y: number }>;
  /** Width of a column. */
  colW: number;
  width: number;
  height: number;
  loose: string[];
  /** Where the heading of the devices without a route goes; null without any. */
  looseY: number | null;
}
export interface ColumnsOpts { width: number; height: number; /** Hops of the longest route drawn. */ hops: number; phone: boolean }

export const PAD = 16;
const ROW = 20;

/** Moves values apart to at least `gap`, in order, as little as possible, within lo…hi when there is room. */
export function spread(want: number[], gap: number, lo: number, hi: number): number[] {
  // Without the gaps the result only has to rise: neighbours in the wrong order share their average.
  const groups: { sum: number; n: number }[] = [];
  want.forEach((w, i) => {
    groups.push({ sum: w - i * gap, n: 1 });
    while (groups.length > 1) {
      const b = groups[groups.length - 1], a = groups[groups.length - 2];
      if (a.sum / a.n <= b.sum / b.n) break;
      a.sum += b.sum; a.n += b.n;
      groups.pop();
    }
  });
  const top = Math.max(lo, hi - (want.length - 1) * gap);
  return groups.flatMap((g) => Array<number>(g.n).fill(Math.min(top, Math.max(lo, g.sum / g.n)))).map((z, i) => z + i * gap);
}

export function layoutColumns(v: NetView, o: ColumnsOpts): ColumnsLayout {
  const T = treeOf(v);
  const cols: string[][] = [];
  for (const id of T.order) (cols[T.depth.get(id)!] ??= []).push(id);
  const colW = Math.max(o.phone ? 150 : 118, (o.width - PAD) / (o.hops + 1));
  const width = Math.max(o.width, PAD + colW * (o.hops + 1));
  const perRow = Math.max(1, Math.floor((width - PAD) / colW));
  const rows = Math.ceil(T.loose.length / perRow);
  const looseH = rows ? 30 + rows * ROW : 0;
  const longest = Math.max(1, ...cols.map((c) => c.length));
  const body = Math.max(o.height - looseH, longest * ROW + 24);
  const gap = Math.max(ROW, Math.min(34, (body - 24) / longest));
  const nodes: ColumnsLayout['nodes'] = new Map();
  cols.forEach((c, i) => {
    const want = c.map((id, j) => {
      const p = v.topo.parent.get(id);
      if (!i || !p) return body / 2 + (j - (c.length - 1) / 2) * gap;
      const sib = T.kids.get(p)!;
      return nodes.get(p)!.y + (sib.indexOf(id) - (sib.length - 1) / 2) * gap;
    });
    spread(want, gap, 14, body - 10).forEach((y, j) => nodes.set(c[j], { x: PAD + i * colW, y }));
  });
  T.loose.forEach((id, i) => nodes.set(id, { x: PAD + (i % perRow) * colW, y: body + 30 + Math.floor(i / perRow) * ROW }));
  return { nodes, colW, width, height: body + looseH, loose: T.loose, looseY: rows ? body + 12 : null };
}
