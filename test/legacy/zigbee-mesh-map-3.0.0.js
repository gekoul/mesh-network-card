// Verbatim copy of _compute from the private zigbee-mesh-map-card 3.0.0 (same author, MIT), used only by the parity tests.
// Do not edit: the new adapters must reproduce what this computes. Rendering code and Home Assistant I/O are left out.
const NUM = (v) => typeof v === "number" ? v : parseInt(String(v), 16);
const FPAL = ["#378ADD", "#7F77DD", "#888780", "#D4537E", "#BA7517", "#639922"];
const SHORT = (s) => s.includes(" - ") ? s.split(" - ").slice(1).join(" - ").trim() : s;
const PRE = (s) => s.includes(" - ") ? s.split(" - ")[0].trim() : "";
const self = { _config: { labels: {} }, _kind: () => "end" };
export function compute(devs, areas, floors) {
  return _compute.call(self, devs, areas, floors);
}
function _compute(devs, areas, floors) {
    const N = {}, byNwk = {}, E = {}, childOf = {}, key = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
    const A = {}; areas.forEach((a) => (A[a.area_id] = a));
    const fl = floors.slice().sort((a, b) => (b.level ?? 0) - (a.level ?? 0)).map((f, i) => ({ id: f.floor_id, name: f.name, color: FPAL[i % FPAL.length] }));
    const FC = {}; fl.forEach((f) => (FC[f.id] = f));
    devs.forEach((d) => {
      const name = d.device_type === "Coordinator" ? "Coordinator" : (d.user_given_name || d.name), a = A[d.area_id];
      N[d.ieee] = { ieee: d.ieee, nwk: NUM(d.nwk), name, type: d.device_type, area: a ? a.name : "No area", floor: a && FC[a.floor_id] ? FC[a.floor_id] : null, avail: d.available, model: d.model, mfr: d.manufacturer, kind: this._kind(d),
        label: this._config.labels[name] || this._config.labels[d.ieee] || SHORT(name), pre: d.device_type === "Coordinator" ? (d.user_given_name || d.name) : PRE(name) };
      byNwk[N[d.ieee].nwk] = d.ieee;
    });
    let unknown = 0;
    devs.forEach((d) => (d.neighbors || []).forEach((nb) => {
      if (!N[nb.ieee]) { unknown++; return; }
      const k = key(d.ieee, nb.ieee), q = +nb.lqi;
      E[k] = Math.max(E[k] == null ? -1 : E[k], q);
      if (nb.relationship === "Child") (childOf[nb.ieee] = childOf[nb.ieee] || []).push([d.ieee, q]);
      if (nb.relationship === "Parent") (childOf[d.ieee] = childOf[d.ieee] || []).push([nb.ieee, q]);
    }));
    const L = (a, b) => { const v = E[key(a, b)]; return v == null ? -1 : v; };
    const nbr = {};
    Object.keys(E).forEach((k) => { const [a, b] = k.split("|"); (nbr[a] = nbr[a] || []).push(b); (nbr[b] = nbr[b] || []).push(a); });
    const isR = (k) => N[k] && (N[k].type === "Router" || N[k].type === "Coordinator");
    const cd = devs.find((d) => d.device_type === "Coordinator"), coord = cd ? cd.ieee : null;
    const nh = {};
    if (cd) (cd.routes || []).forEach((r) => { if (r.route_status === "Active") nh[NUM(r.dest_nwk)] = NUM(r.next_hop); });
    const parent = {}, inferred = new Set(), groups = {};
    Object.keys(N).filter((k) => N[k].type === "Router").forEach((k) => {
      const h = nh[N[k].nwk];
      if (h === N[k].nwk) parent[k] = coord;
      else if (h != null && byNwk[h]) (groups[byNwk[h]] = groups[byNwk[h]] || []).push(k);
    });
    Object.entries(groups).forEach(([H, members]) => {
      if (!isR(H)) return;
      if (!parent[H]) parent[H] = coord;
      const mem = new Set(members), best = { [H]: 0 }, done = new Set();
      for (let g = 0; g < 400; g++) {
        let u = null;
        Object.keys(best).forEach((k) => { if (!done.has(k) && (u === null || best[k] < best[u])) u = k; });
        if (u === null) break;
        done.add(u);
        (nbr[u] || []).forEach((v) => { if (!mem.has(v) || v === H) return; const c = best[u] + 1000 - Math.max(0, L(u, v)); if (best[v] == null || c < best[v]) { best[v] = c; parent[v] = u; } });
      }
    });
    const depth = (k) => { let d = 0, c = k; while (c && c !== coord) { c = parent[c]; d++; if (d > 25) return null; } return c === coord ? d : null; };
    for (let p = 0; p < 10; p++) {
      let ch = false;
      Object.keys(N).filter((k) => N[k].type === "Router" && depth(k) == null).forEach((k) => {
        const c = (nbr[k] || []).filter((m) => isR(m) && depth(m) != null);
        if (c.length) { c.sort((a, b) => L(k, b) - L(k, a)); parent[k] = c[0]; inferred.add(k); ch = true; }
      });
      if (!ch) break;
    }
    Object.keys(N).filter((k) => N[k].type === "EndDevice").forEach((k) => { const c = (childOf[k] || []).slice().sort((a, b) => b[1] - a[1]); if (c.length) parent[k] = c[0][0]; });
    const kids = {}, sens = {}, orphans = [];
    Object.values(N).forEach((n) => {
      n.parent = parent[n.ieee] || null; n.hops = n.ieee === coord ? 0 : n.parent ? depth(n.ieee) : null; n.inferred = inferred.has(n.ieee); n.plqi = n.parent ? L(n.ieee, n.parent) : -1;
      if (n.type === "EndDevice") { if (n.parent) (sens[n.parent] = sens[n.parent] || []).push(n); else orphans.push(n); }
      else if (n.parent && n.hops != null) (kids[n.parent] = kids[n.parent] || []).push(n.ieee);
    });
    const fidx = (n) => (n.floor ? fl.indexOf(n.floor) : 99);
    const size = {}; const sz = (k) => (size[k] = 1 + (kids[k] || []).reduce((s, c) => s + sz(c), 0));
    if (coord) sz(coord);
    Object.values(kids).forEach((l) => l.sort((a, b) => fidx(N[a]) - fidx(N[b]) || size[b] - size[a] || N[a].name.localeCompare(N[b].name)));
    Object.values(sens).forEach((l) => l.sort((a, b) => a.name.localeCompare(b.name)));
    const bk = {};
    Object.entries(E).forEach(([k, q]) => { const [a, b] = k.split("|"); if (!isR(a) || !isR(b) || parent[a] === b || parent[b] === a) return; (bk[a] = bk[a] || []).push({ o: b, q }); (bk[b] = bk[b] || []).push({ o: a, q }); });
    Object.values(bk).forEach((l) => l.sort((x, y) => y.q - x.q));
    const order = []; const dfs = (k) => { order.push(k); (kids[k] || []).forEach(dfs); }; if (coord) dfs(coord);
    return { N, coord, kids, sens, orphans, bk, fl, unknown, order };
}
