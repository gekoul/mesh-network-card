// Verbatim copy of _compute from the private thread-mesh-circle-card 1.0.1 (same author, MIT), used only by the parity tests.
// Do not edit: the new adapters must reproduce what this computes. Rendering code and Home Assistant I/O are left out.
const FPAL = ["#378ADD", "#7F77DD", "#888780", "#D4537E", "#BA7517", "#639922"];
const COST = { 3: 1, 2: 2, 1: 4 };
const BR = "__br";
const SHORT = (s) => s.includes(" - ") ? s.split(" - ").slice(1).join(" - ").trim() : s;
const XKEY = (hex) => { try { return Number(BigInt("0x" + String(hex).replace(/[^0-9a-f]/gi, ""))); } catch (e) { return NaN; } };
const ROLE = { 0: "unspecified", 1: "unassigned", 2: "sleepy end device", 3: "end device", 4: "REED", 5: "router", 6: "leader" };
const self = { _config: { labels: {}, border_router_area: null, border_router_name: "Border router" }, _kind: () => "end" };
export const LEGACY_BR = BR;
export function compute(nodes, brs, areas, floors) {
  return _compute.call(self, nodes, brs, areas, floors);
}
function _compute(nodes, brs, areas, floors) {
      const c = this._config, A = {}; areas.forEach((a) => (A[a.area_id] = a));
      const fl = floors.slice().sort((a, b) => (b.level ?? 0) - (a.level ?? 0)).map((f, i) => ({ id: f.floor_id, name: f.name, color: FPAL[i % FPAL.length] }));
      const FC = {}; fl.forEach((f) => (FC[f.id] = f));
      const N = {}, byX = new Map(), E = {}, V = {}, childOf = {}, key = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
      const brArea = c.border_router_area && A[c.border_router_area] ? A[c.border_router_area] : null;
      N[BR] = { ieee: BR, name: c.border_router_name, label: c.border_router_name, type: "Coordinator", kind: "coord", area: brArea ? brArea.name : "No area", floor: brArea && FC[brArea.floor_id] ? FC[brArea.floor_id] : null, avail: true, role: "border router" };
      brs.forEach((x) => byX.set(XKEY(x), BR));
      nodes.forEach((o) => {
        const d = o.dev, name = d.name_by_user || d.name || "Matter device", a = A[d.area_id], id = d.id;
        N[id] = { ieee: id, name, label: c.labels[name] || SHORT(name), area: a ? a.name : "No area", floor: a && FC[a.floor_id] ? FC[a.floor_id] : null, avail: !!o.available, kind: this._kind(id),
          ntype: o.nd ? o.nd.node_type : null, role: o.role != null ? ROLE[o.role] || String(o.role) : (o.nd ? String(o.nd.node_type).replace(/_/g, " ") : "unknown"), hasTable: Array.isArray(o.nbrs) };
        if (o.nd && o.nd.mac_address) byX.set(XKEY(o.nd.mac_address), id);
      });
      let unknown = 0; const ftd = new Set(), isChild = new Set();
      nodes.forEach((o) => (o.nbrs || []).forEach((nb) => {
        const b = byX.get(Number(nb["0"])), a = o.dev.id; if (!b) { unknown++; return; }
        if (b === a) return;
        const q = +nb["5"], k = key(a, b);
        E[k] = Math.max(E[k] == null ? -1 : E[k], q);
        (V[k] = V[k] || []).push({ from: a, to: b, q, rssi: nb["6"] });
        if (nb["13"]) { isChild.add(b); (childOf[b] = childOf[b] || []).push([a, q]); }
        else if (nb["11"]) ftd.add(b);
      }));
      Object.values(N).forEach((n) => {
        if (n.ieee === BR) return;
        const r = n.role;
        if (isChild.has(n.ieee)) n.type = "EndDevice";
        else if (ftd.has(n.ieee) || r === "router" || r === "leader" || r === "REED") n.type = "Router";
        else n.type = /end_device$/.test(n.ntype || "") && n.ntype !== "routing_end_device" ? "EndDevice" : "Router";
      });
      nodes.forEach((o) => { const a = o.dev.id; if (N[a].type !== "EndDevice" || childOf[a]) return; (o.nbrs || []).forEach((nb) => { const b = byX.get(Number(nb["0"])); if (b && N[b] && N[b].type !== "EndDevice") (childOf[a] = childOf[a] || []).push([b, +nb["5"]]); }); });
      const L = (a, b) => { const v = E[key(a, b)]; return v == null ? -1 : v; };
      const nbr = {}; Object.keys(E).forEach((k) => { const [a, b] = k.split("|"); (nbr[a] = nbr[a] || []).push(b); (nbr[b] = nbr[b] || []).push(a); });
      const isR = (k) => N[k] && N[k].type !== "EndDevice";
      const best = { [BR]: [0, 0] }, parent = {}, done = new Set();
      for (let g = 0; g < 500; g++) {
        let u = null;
        Object.keys(best).forEach((k) => { if (!done.has(k) && (u === null || best[k][0] < best[u][0] || (best[k][0] === best[u][0] && best[k][1] < best[u][1]))) u = k; });
        if (u === null) break; done.add(u);
        (nbr[u] || []).forEach((v) => { if (!isR(v) || done.has(v)) return; const w = COST[L(u, v)]; if (!w) return;
          const cc = [best[u][0] + w, best[u][1] + 1]; if (!best[v] || cc[0] < best[v][0] || (cc[0] === best[v][0] && cc[1] < best[v][1])) { best[v] = cc; parent[v] = u; } });
      }
      Object.keys(N).filter((k) => N[k].type === "EndDevice").forEach((k) => { const cl = (childOf[k] || []).slice().sort((a, b) => b[1] - a[1]); if (cl.length) parent[k] = cl[0][0]; });
      const kids = {}, sens = {}, orphans = [], hidden = [];
      Object.values(N).forEach((n) => {
        n.parent = parent[n.ieee] || null; n.plqi = n.parent ? L(n.ieee, n.parent) : -1;
        n.hops = n.ieee === BR ? 0 : n.type === "EndDevice" ? (n.parent && best[n.parent] ? best[n.parent][1] + 1 : null) : (best[n.ieee] ? best[n.ieee][1] : null);
        if (n.type === "EndDevice") { if (n.parent) (sens[n.parent] = sens[n.parent] || []).push(n); else orphans.push(n); }
        else if (n.ieee !== BR) { if (n.parent) (kids[n.parent] = kids[n.parent] || []).push(n.ieee); else hidden.push(n); }
      });
      Object.values(sens).forEach((l) => l.sort((a, b) => a.name.localeCompare(b.name)));
      const bk = {};
      Object.entries(E).forEach(([k, q]) => { const [a, b] = k.split("|"); if (!isR(a) || !isR(b) || parent[a] === b || parent[b] === a) return; (bk[a] = bk[a] || []).push({ o: b, q }); (bk[b] = bk[b] || []).push({ o: a, q }); });
      Object.values(bk).forEach((l) => l.sort((x, y) => y.q - x.q));
      return { N, E, V, kids, sens, orphans, hidden, bk, fl, unknown };
}
