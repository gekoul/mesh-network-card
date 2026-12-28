# Mesh Network Card (Claude Code context)

Public HACS card `custom:mesh-network-card`: Zigbee (ZHA or Zigbee2MQTT), Thread (Matter) and Z-Wave (Z-Wave JS) mesh topology
in one card, TypeScript + Lit, built with Rollup to `dist/mesh-network-card.js`. It replaces three private cards of the maintainer's own Home Assistant
(zigbee-mesh-map-card 3.0.0, zigbee-mesh-circle-card, thread-mesh-circle-card 1.0.1). The design spec and the phase plan live in
the maintainer's private Home Assistant repository; this file carries what work here needs.

## Rules

- **Never commit raw captures** of a live Home Assistant (names, rooms, IEEE/extended addresses, fabric ids). Fixtures come only
  from `scripts/sanitise-fixtures.mjs`, which keeps an allowlist of fields and aborts if a real value remains. `.gitignore`
  blocks `*.raw.json`, `fixtures-raw/` and `.local/`.
- `dist/` is committed and must match the source: run `npm run build` before committing (CI fails otherwise).
- Languages: English is in the card, every other `src/translations/<code>.json` is built to `dist/mesh-network-card-<code>.json`
  (a release asset, installed by HACS next to the card) and fetched when needed. A new text goes into every language. Technical
  words (uplink, hop, router, parent, coordinator, border router, LQI, RSSI) stay in English in new translations.
- Release = bump `version` in `package.json` on main; the release workflow tags and publishes. `-dev` versions never release.
- Test-first for adapters and topology: fixture tests before code. Parity with the legacy cards' `_compute` on the house-a
  fixtures (same parents, hops, backups) is a release gate.
- Unknown config keys warn, never throw. Polling stops when the card is disconnected or hidden.
- Colours come from the active theme's variables; the card must read well in dark and light themes.
- Commit messages and PR descriptions without attribution lines.

## Data facts (verified on HA 2026.12)

- ZHA: WS `zha/devices` (admin) gives devices with `neighbors[] {ieee, nwk, lqi, relationship, depth}` and
  `routes[] {dest_nwk, next_hop, route_status}`; `zha/topology/update` (admin) rescans. LQI 0–255.
- Thread via Matter: `0/53/1` RoutingRole (2 sleepy end device, 3 end device, 4 REED, 5 router, 6 leader), `0/53/7`
  NeighborTable (0 extAddr, 2 rloc16, 5 LQI 0–3, 6 avgRssi, 11 FTD, 13 isChild), `0/53/8` RouteTable (0 ext, 1 rloc16, 2 routerId,
  3 nextHop with 63 = none, 4 pathCost, 5 LQIIn, 6 LQIOut, 7 age, 8 allocated, 9 linkEstablished), `0/53/9` PartitionId, `0/53/13`
  LeaderRouterId (`0/53/11` is DataVersion, not the leader), `0/53/0` channel. A node's own extended address: `0/51/0[0]["4"]`
  (base64).
- 64-bit extended addresses in the tables arrive as JSON numbers and lose precision: match Thread nodes by RLOC16
  (router id = `rloc16 >> 10`).
- Admin-only: `zha/devices`, `zha/topology/update`, `otbr/info`, the config-entry diagnostics REST view. Not admin:
  `matter/node_diagnostics`, `config_entries/get`, `config/device_registry/list`.

## Fixtures (`test/fixtures/`)

`*-house-a.json`: a real 3-floor house, sanitised. ZHA: 66 devices (37 routers, 28 end devices), 310 routes, 3 neighbours not
in the device list. Thread: 17 Matter nodes, one border router (`otbr.extended_address`), three reported partition ids (stale
data: a real-world case for the partition warning).
