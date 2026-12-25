// Web view (1.10.1): the routes form a tree, and a tree can always be drawn without crossing lines. radial() makes such a drawing,
// relax() improves it and refuses every move that would make a crossing, reroute() mends one after routes changed. Pure.

/** Route lines between numbered devices, child first. x and y are pixels. */
export interface Drawing { x: Float64Array; y: Float64Array; routes: [number, number][] }

const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

/** Do the lines a-b and c-d cross or touch? */
function cross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  if ((ax < bx ? bx : ax) < (cx < dx ? cx : dx) || (cx < dx ? dx : cx) < (ax < bx ? ax : bx) || (ay < by ? by : ay) < (cy < dy ? cy : dy) || (cy < dy ? dy : cy) < (ay < by ? ay : by)) return false;
  return turn(ax, ay, bx, by, cx, cy) * turn(ax, ay, bx, by, dx, dy) <= 0 && turn(cx, cy, dx, dy, ax, ay) * turn(cx, cy, dx, dy, bx, by) <= 0;
}

/** From the line a-b to the point p: how far, and in which direction. */
function gap(ax: number, ay: number, bx: number, by: number, px: number, py: number): [number, number, number] {
  const ux = bx - ax, uy = by - ay;
  const t = Math.min(1, Math.max(0, ((px - ax) * ux + (py - ay) * uy) / (ux * ux + uy * uy || 1)));
  const gx = px - ax - t * ux, gy = py - ay - t * uy;
  return [Math.hypot(gx, gy), gx, gy];
}

/** Every branch in a sector of its own, one ring per step. `middle` is the device in the centre; next() lists the neighbours in the tree. */
export function radial(n: number, middle: number, next: (i: number) => number[]): { x: Float64Array; y: Float64Array } {
  const x = new Float64Array(n), y = new Float64Array(n), size = new Float64Array(n);
  const kids: number[][] = Array.from({ length: n }, () => []);
  const order = [middle], up = new Int32Array(n).fill(-1);
  for (let k = 0; k < order.length; k++) for (const j of next(order[k])) if (j !== up[order[k]]) { up[j] = order[k]; kids[order[k]].push(j); order.push(j); }
  for (let k = order.length - 1; k >= 0; k--) size[order[k]] = Math.max(1, kids[order[k]].reduce((s, j) => s + size[j], 0));
  const place = (i: number, ring: number, from: number, to: number) => {
    x[i] = Math.cos((from + to) / 2) * ring;
    y[i] = Math.sin((from + to) / 2) * ring;
    // Narrow enough that a straight line to the next ring stays outside this one, so it cannot reach another branch.
    const wide = ring ? Math.min(to - from, 2 * Math.acos(ring / (ring + 1)) * 0.95) : to - from;
    let at = (from + to - wide) / 2;
    for (const j of kids[i]) { const w = (wide * size[j]) / size[i]; place(j, ring + 1, at, at + w); at += w; }
  };
  place(middle, 0, -Math.PI, Math.PI);
  return { x, y };
}

/** Moves devices along push() for some rounds. A step that would cross two lines, or bring a device onto a line, is shortened or skipped. */
export function relax(D: Drawing, rounds: number, box: { x0: number; y0: number; x1: number; y1: number }, push: (fx: Float64Array, fy: Float64Array, round: number) => boolean, keep = 5): void {
  const { x, y, routes } = D, n = x.length, fx = new Float64Array(n), fy = new Float64Array(n);
  const at: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of routes) { at[a].push(b); at[b].push(a); }
  const free = (i: number, nx: number, ny: number): boolean => {
    for (const k of at[i]) {
      const kx = x[k], ky = y[k];
      for (const [a, b] of routes) if (a !== i && b !== i && a !== k && b !== k && cross(nx, ny, kx, ky, x[a], y[a], x[b], y[b])) return false;
      const l = Math.min(nx, kx) - keep, r = Math.max(nx, kx) + keep, t = Math.min(ny, ky) - keep, u = Math.max(ny, ky) + keep;
      for (let j = 0; j < n; j++) {
        if (j === i || j === k || x[j] < l || x[j] > r || y[j] < t || y[j] > u) continue;
        const d = gap(nx, ny, kx, ky, x[j], y[j])[0];
        if (d < keep && d <= gap(x[i], y[i], kx, ky, x[j], y[j])[0]) return false;
      }
    }
    for (const [a, b] of routes) {
      if (a === i || b === i) continue;
      if (Math.min(x[a], x[b]) - keep > nx || Math.max(x[a], x[b]) + keep < nx || Math.min(y[a], y[b]) - keep > ny || Math.max(y[a], y[b]) + keep < ny) continue;
      const d = gap(x[a], y[a], x[b], y[b], nx, ny)[0];
      if (d < keep && d <= gap(x[a], y[a], x[b], y[b], x[i], y[i])[0]) return false;
    }
    return true;
  };
  for (let t = 0; t < rounds; t++) {
    fx.fill(0); fy.fill(0);
    if (!push(fx, fy, t)) break;
    for (let i = 0; i < n; i++)
      for (let s = 1; s > 0.2; s /= 2) {
        const nx = Math.min(box.x1, Math.max(box.x0, x[i] + fx[i] * s)), ny = Math.min(box.y1, Math.max(box.y0, y[i] + fy[i] * s));
        if (Math.abs(nx - x[i]) + Math.abs(ny - y[i]) < 0.05) break;
        if (free(i, nx, ny)) { x[i] = nx; y[i] = ny; break; }
      }
  }
}

/** Adds a push that keeps lines `room` pixels away from devices they do not belong to. */
export function clearLines(D: Drawing, room: number, fx: Float64Array, fy: Float64Array, force = 0.5): boolean {
  const { x, y, routes } = D;
  let any = false;
  for (const [a, b] of routes) {
    const l = Math.min(x[a], x[b]) - room, r = Math.max(x[a], x[b]) + room, t = Math.min(y[a], y[b]) - room, u = Math.max(y[a], y[b]) + room;
    for (let j = 0; j < x.length; j++) {
      if (j === a || j === b || x[j] < l || x[j] > r || y[j] < t || y[j] > u) continue;
      const [d, gx, gy] = gap(x[a], y[a], x[b], y[b], x[j], y[j]);
      if (d >= room - 0.5) continue;
      any = true;
      const k = ((room - d) * force) / (d || 1), sx = d ? gx * k : k, sy = d ? gy * k : 0;
      fx[j] += sx; fy[j] += sy;
      fx[a] -= sx / 2; fy[a] -= sy / 2; fx[b] -= sx / 2; fy[b] -= sy / 2;
    }
  }
  return any;
}

/**
 * Mends a drawing whose routes changed: a branch with a crossing line moves next to its parent, smaller if it has to; the rest stays.
 * `fresh` devices have no place yet. False when no free spot was found: the drawing must then be made anew.
 */
export function reroute(D: Drawing, box: { w: number; h: number }, fresh: Set<number>): boolean {
  const { x, y, routes } = D, n = x.length;
  const kids: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of routes) kids[b].push(a);
  const branch = (i: number) => { const u = new Set([i]); for (const k of u) for (const j of kids[k]) u.add(j); return [...u]; };
  const waiting = new Set(fresh);
  const move = (a: number, b: number): boolean => {
    const U = branch(a).filter((i) => i === a || !waiting.has(i)), inU = new Set(U);
    const own = routes.filter(([c, d]) => inU.has(c) && inU.has(d)), rest = routes.filter(([c, d]) => !inU.has(c) && !inU.has(d) && !waiting.has(c) && !waiting.has(d));
    const still = [...x.keys()].filter((i) => !inU.has(i) && !waiting.has(i));
    const mx = U.reduce((s, i) => s + x[i] - x[a], 0), my = U.reduce((s, i) => s + y[i] - y[a], 0), lean = Math.atan2(my, mx);
    let best = Infinity, bx: number[] = [], by: number[] = [];
    for (const scale of U.length > 1 ? [1, 0.6, 0.35, 0.2, 0.1] : [1]) {
      for (const far of [70, 110, 45, 170, 28, 260])
        for (let k = 0; k < 24; k++) {
          const dir = (k * Math.PI) / 12, ax = x[b] + Math.cos(dir) * far, ay = y[b] + Math.sin(dir) * far * 0.7;
          const c = Math.cos(dir - lean) * scale, s = Math.sin(dir - lean) * scale;
          const px = U.map((i) => ax + (x[i] - x[a]) * c - (y[i] - y[a]) * s), py = U.map((i) => ay + (x[i] - x[a]) * s + (y[i] - y[a]) * c);
          if (px.some((v) => v < 0 || v > box.w) || py.some((v) => v < 0 || v > box.h)) continue;
          const X = new Map(U.map((i, j) => [i, j]));
          const lines = [[ax, ay, x[b], y[b]], ...own.map(([p, q]) => [px[X.get(p)!], py[X.get(p)!], px[X.get(q)!], py[X.get(q)!]])];
          if (lines.some(([p, q, r, t], j) => rest.some(([e, f]) => (j || (e !== b && f !== b)) && cross(p, q, r, t, x[e], y[e], x[f], y[f])))) continue;
          let room = 60;
          for (const i of still) for (const [p, q, r, t] of lines) if (i !== b) room = Math.min(room, gap(p, q, r, t, x[i], y[i])[0]);
          for (let j = 0; j < U.length; j++) for (const [e, f] of rest) room = Math.min(room, gap(x[e], y[e], x[f], y[f], px[j], py[j])[0]);
          if (room < 3) continue;
          const cost = -Math.min(room, 30) * 6 + far * 0.4 + (fresh.has(a) ? 0 : Math.hypot(ax - x[a], ay - y[a]) * 0.1);
          if (cost < best) { best = cost; bx = px; by = py; }
        }
      if (best < Infinity) break;
    }
    if (best === Infinity) return false;
    U.forEach((i, j) => { x[i] = bx[j]; y[i] = by[j]; });
    return true;
  };
  // Parents before their children.
  const above = (i: number, steps = 0): number => { const r = routes.find(([a]) => a === i); return r && steps < n ? above(r[1], steps + 1) : steps; };
  for (const i of [...fresh].sort((a, b) => above(a) - above(b))) {
    const r = routes.find(([a]) => a === i);
    if (r && !move(i, r[1])) return false;
    waiting.delete(i);
  }
  // Each move ends at least one crossing and makes none. The smallest branch that can move does.
  for (let t = 0; t <= routes.length * 4; t++) {
    const hits = new Int32Array(routes.length);
    for (let i = 0; i < routes.length; i++)
      for (let j = i + 1; j < routes.length; j++) {
        const [a, b] = routes[i], [c, d] = routes[j];
        if (a !== c && a !== d && b !== c && b !== d && cross(x[a], y[a], x[b], y[b], x[c], y[c], x[d], y[d])) { hits[i]++; hits[j]++; }
      }
    const bad = routes.filter((_, i) => hits[i]).sort((p, q) => branch(p[0]).length - branch(q[0]).length);
    if (!bad.length) return true;
    if (!bad.some(([a, b]) => move(a, b))) return false;
  }
  return false;
}
