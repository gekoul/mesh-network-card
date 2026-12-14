# Mesh Network Card

A Home Assistant dashboard card that shows your **Zigbee** (ZHA) and **Thread** (Matter) mesh networks in one place.

<img src="images/dark-both-circle.png" alt="Both mode in Home Assistant's dark theme: Zigbee routers on the outer ring, Thread routers as hexagons on the inner ring, network overview on the right" width="720">

- **Tree**, **circle** and **areas** views, by floor and area.
- Each router's real uplink: from the coordinator's route table on Zigbee and from each node's own route table on Thread. Inferred links are marked.
- Link quality on one colour scale, with the raw LQI and RSSI always shown.
- Backup links, end devices per parent, devices without a parent.
- Offline devices turn grey as soon as Home Assistant marks them unavailable, with how long they have been gone.
- Search by name, model, area or floor. Routers that have reached their end-device limit are marked.
- Why a link is weak, what a router's failure would cut off, the single points of failure, and where another router would help.
- Device actions for administrators: Identify and Reconfigure (Zigbee), Ping and Re-interview (Matter), and a firmware-update badge.
- A compact health tile for any dashboard that opens the full card.
- Weak-link and floor filters, and route tracing: select a node to see its path to the coordinator or border router.
- A warning when Thread routers report different partitions.
- **Both** mode: Zigbee on the outer ring, Thread on the inner, on the same floor sectors.
- Follows your theme, light and dark. Phone layout with bottom sheets. Keyboard navigation. English and Greek.
- Finds your networks by itself from the integrations you have loaded, and says what it needs when it finds none.
- Visual editor.

Z-Wave (Z-Wave JS) and Zigbee2MQTT are planned. The card already notices them, and you can help: see [Help add Z-Wave and Zigbee2MQTT](#help-add-z-wave-and-zigbee2mqtt).
What comes next is decided by votes: see [Ideas and suggestions](#ideas-and-suggestions).

## Screenshots

*Rendered from the sanitised test fixtures (generic names), in Home Assistant's default themes.*

| Light theme · Zigbee tree, a router selected |
| --- |
| <img src="images/light-zigbee-tree.png" alt="Light theme, Zigbee tree with end devices under each router, uplink quality on the right, a selected router's path, link reports and backups in the side panel" width="720"> |

On a phone:

| Tree, a router selected | Thread circle | Both networks, tree |
| --- | --- | --- |
| <img src="images/phone-tree-light.png" alt="Phone, light theme: Zigbee tree with a router selected and its details in a bottom sheet" width="230"> | <img src="images/phone-thread-circle-dark.png" alt="Phone, dark theme: Thread circle by floor" width="230"> | <img src="images/phone-both-tree-light.png" alt="Phone, light theme: Zigbee and Thread summaries and the tree" width="230"> |

## Requirements

- Home Assistant 2026.10 or later.
- An **administrator** account: Home Assistant only gives the Zigbee topology and the Thread diagnostics to administrators. Other users see a message instead.
- Zigbee: the ZHA integration. Thread: the Matter integration with the Matter Server app, plus the OpenThread Border Router app for the border router.

The card needs no setup to find them: it looks at the integrations Home Assistant has loaded. With none it can draw, it shows what it needs instead of an error. A network whose integration is loaded but has no devices yet gets no tab, only a note. An integration added later is picked up without reloading the page.

See [COMPATIBILITY.md](COMPATIBILITY.md) for what each network can show.

## Installation

**Marketplace (Home Assistant 2026.11 and later) or HACS:** add `https://github.com/gekoul/mesh-network-card` as a custom repository, category **Dashboard** (plugin), install **Mesh Network Card**, then reload the browser. The resource is registered for you.

**Manual:** download `mesh-network-card.js` from the [latest release](https://github.com/gekoul/mesh-network-card/releases/latest), copy it to `/config/www/`, and add it under **Settings → Dashboards → Resources** as `/local/mesh-network-card.js` (JavaScript module).

## Configuration

The card has a visual editor. In YAML, the smallest config is:

```yaml
type: custom:mesh-network-card
```

It finds the networks you have and starts on the tree view. For a full-height panel view:

```yaml
type: custom:mesh-network-card
networks: [zigbee, thread]
default_network: both
default_view: circle
height: fill
```

### Options

| Option | Default | Description |
| --- | --- | --- |
| `networks` | found automatically | `zigbee`, `thread` or both. Leave it out to let the card find them (recommended). When you set it, networks with no devices show a message instead of being hidden. |
| `default_network` | `both` if two | Network shown first: `zigbee`, `thread` or `both`. |
| `default_view` | `tree` | `tree`, `circle` or `map` (the areas view). |
| `layout` | `full` | `full`, or `compact`: a small health tile that opens the full card when tapped. |
| `tap_path` | none | With `layout: compact`, open this dashboard path (such as `/lovelace/mesh`) instead of a popup. |
| `height` | `fill` | `fill` (the rest of the screen, for panel views), `auto`, or a CSS length such as `600px`. |
| `refresh_interval` | `300` | Seconds between reloads while the card is visible (minimum 60). |
| `remember_state` | `true` | Remember the network, view and filters per dashboard in this browser. |
| `show_backups` | `false` | Start with backup links shown. |
| `backups_on_hover` | `3` | Backup links drawn when a node is focused. |
| `circle_max_labels` | `80` | Above this many routers on a ring, the circle labels only the focused node and the nodes linked to it. |
| `labels` | `{}` | Display names: keys are the device name, IEEE address, device id or Thread extended address. |
| `floor_colors` | `{}` | Colours by floor id, e.g. `ground_floor: '#26a69a'`. CSS colours only. |
| `hide` | `[]` | Parts to hide: `network_switch`, `view_switch`, `floor_filter`, `weak_filter`, `backups`, `collapse`, `rescan`, `legend`, `summary`, `info`, `notes` (the line about planned networks and integrations without devices, and the sample button), `search`. |
| `language` | user's | `en` or `el`. |
| `zigbee.good_lqi` | `150` | LQI from which a link is good. |
| `zigbee.weak_lqi` | `80` | LQI below which a link is weak. |
| `zigbee.min_lqi` | `40` | Backup links below this LQI are not drawn. |
| `zigbee.rescan_delay` | `120` | Seconds to wait after **Rescan** before reloading. |
| `zigbee.max_children` | `16` | End devices a router takes before it is marked as at its limit. Check your routers' data sheets: many take fewer. |
| `thread.min_lqi` | `1` | Backup links below this link quality (0–3) are not drawn. |
| `thread.max_children` | `10` | End devices a Thread router takes before it is marked as at its limit (OpenThread's default). |
| `thread.border_router_name` | `Border router` | Name shown for the border router. |
| `thread.border_router_area` | none | Area id that places the border router on a floor. |
| `thread.border_router_extaddr` | detected | The border router's extended address, if it is not detected. |

Unknown options are ignored with a console warning.

## Help add Z-Wave and Zigbee2MQTT

Support for these networks will be built and tested against real networks, and Aida's Home, where the card is developed, has
neither. If you run Z-Wave JS or Zigbee2MQTT, you can help in a minute:

1. Add the card with an administrator account and leave **Networks** empty, so it finds your networks itself.
2. Under the summary (or in the card's message if you have no ZHA or Matter), press **Download Z-Wave sample** or
   **Download Zigbee2MQTT sample**. For Zigbee2MQTT the card asks the bridge for a network map, which scans the mesh and can take
   a few minutes.
3. Open a [Network sample](https://github.com/gekoul/mesh-network-card/issues/new?template=network-sample.yml) issue and attach
   the file.

The sample holds device models, routes and repeaters, signal strength, link speed and message counters. Names, areas, floors,
IEEE addresses and the Z-Wave home id are removed or replaced by codes such as `D1`, `A1` and `Z1`. The card sends nothing
anywhere: the file is saved in your browser and you decide whether to share it.

## Ideas and suggestions

Ideas for the card live in [GitHub Discussions → Ideas](https://github.com/gekoul/mesh-network-card/discussions/categories/ideas), where anyone can upvote them. The most-voted ones are built
first. The roadmap is already there, one post per idea:

- [Z-Wave support](https://github.com/gekoul/mesh-network-card/discussions/5) and
  [Zigbee2MQTT support](https://github.com/gekoul/mesh-network-card/discussions/6)
- [Network health summary and single points of failure](https://github.com/gekoul/mesh-network-card/discussions/7)
- [Matter names on Thread nodes, and Matter devices on Wi-Fi or Ethernet](https://github.com/gekoul/mesh-network-card/discussions/8)
- [Link-quality history](https://github.com/gekoul/mesh-network-card/discussions/9),
  [Wi-Fi and Zigbee channel overlap check](https://github.com/gekoul/mesh-network-card/discussions/10),
  [Place devices on a floor plan](https://github.com/gekoul/mesh-network-card/discussions/11),
  [Starter guide for a new mesh](https://github.com/gekoul/mesh-network-card/discussions/12)

Upvote the ones you want, or [start a new idea](https://github.com/gekoul/mesh-network-card/discussions/new?category=ideas).
Bugs go to [issues](https://github.com/gekoul/mesh-network-card/issues/new/choose).

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
