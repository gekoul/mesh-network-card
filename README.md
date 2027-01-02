# Mesh Network Card

[![Install in Home Assistant](https://img.shields.io/badge/Install%20in-Home%20Assistant-41BDF5?style=for-the-badge&logo=homeassistant&logoColor=white)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gekoul&repository=mesh-network-card&category=plugin)

A Home Assistant dashboard card that shows your **Zigbee** (ZHA or Zigbee2MQTT), **Thread** (Matter) and **Z-Wave** (Z-Wave JS)
mesh networks in one place.

<img src="images/dark-all-circle.png" alt="All networks in Home Assistant's dark theme: Zigbee routers on the outer ring, Thread routers as hexagons on the middle ring, Z-Wave nodes as squares on the inner ring, the network overview with its counts on the right" width="720">

- [Five views](#views): **Tree**, **Columns**, **Circle**, **Web** and **Rooms**. Web and Columns show every device and every connection; Rooms shows each device in its room.
- A [starter guide](#starter-guide) that helps you build a healthy Zigbee mesh and checks most steps for you.
- Each router's real uplink: from the coordinator's route table on Zigbee, from each node's own route table on Thread, and from
  each node's last working route on Z-Wave (with the route before it as a backup). Inferred links are marked.
- Link quality on one colour scale per network, with the raw LQI or RSSI always shown, and the last 7 days of each uplink as a
  sparkline (kept in your browser).
- A warning when your Zigbee or Thread channel overlaps a busy 2.4 GHz Wi-Fi channel, with the channels that are clear of it.
- Matter device types on Thread nodes, and Matter devices on Wi-Fi or Ethernet listed apart from the mesh.
- Backup links, end devices per parent, devices without a parent.
- Offline devices turn grey as soon as Home Assistant marks them unavailable, with how long they have been gone.
- Search by name, model, area or floor. Routers that have reached their end-device limit are marked.
- Why a link is weak, what a router's failure would cut off, the single points of failure, and where another router would help.
- Device actions for administrators: Identify and Reconfigure (Zigbee), Ping and Re-interview (Matter), Ping and Rebuild routes
  (Z-Wave, per node or for the whole network), and a firmware-update badge.
- **Full screen** from any card size: a card in a narrow column opens over the whole window with the full layout.
- A **legend** that explains the lines, shapes, marks and numbers of the view you are looking at.
- A **summary for narrow cards**: in a dashboard column or on a phone, the state of each network, the devices that need attention
  and a button to full screen (`layout: auto`, set on new cards).
- A compact health tile for any dashboard that opens the full card.
- **Changed since yesterday:** uplinks that got worse and end devices that moved to another parent, marked in every view and
  listed in the overview. Devices that keep changing parent are listed as **unstable**, with their parents over 7 days.
- **Before and after:** save a baseline, change something (move a router, add one), then compare: what got better or worse and
  which devices have a new parent. The baseline is kept in Home Assistant, so every browser and user sees the same one
  (administrators save and clear it).
- **Low batteries** from each device's battery entity, marked and listed, and counted as a reason why a link may be weak.
- A note when Home Assistant knows only one Thread border router, and an [automation blueprint](#alert-when-a-device-goes-offline)
  that tells you when a device has been offline for a while.
- Weak-link and floor filters, and route tracing: select a node to see its path to the coordinator or border router.
- A warning when the Thread network may be split: online nodes with no link into the border router's partition.
- Thread routers that are not Matter devices, such as an ESPHome router: drawn from what their neighbours report, with an estimated
  or unknown uplink, because the card cannot read their own links.
- **All** networks at once. In the circle: one ring per network on the same floor sectors, Zigbee outside (circles), Thread inside it
  (hexagons), Z-Wave innermost (squares). With two networks the switch says **Both**.
- One row of controls: search, **Network** (Zigbee, Thread, Z-Wave, All), **View** and **Show** (floors, weak
  links, backup links). Filters that are on appear below it, each with its undo. Refresh and the scans are in the **⋮** menu.
- A side panel that opens each network with its routers, end devices, weak uplinks and offline devices. Where there is no room for
  it, one line counts the weak links and offline devices, and **Details** opens the same.
- Follows your theme, light and dark. Phone layout with the views as tabs at the bottom, and sheets. Keyboard navigation. In eleven languages: English, Czech, Dutch, French, German, Greek, Italian, Polish, Portuguese, Spanish and Swedish.
- Finds your networks by itself from the integrations you have loaded, and says what it needs when it finds none.
- Visual editor.

Z-Wave and Zigbee2MQTT are new in 1.4 and were built against test networks, not yet live ones. If either looks wrong on yours,
see [Report a wrong map](#report-a-wrong-map). What comes next is decided by votes: see [Ideas and suggestions](#ideas-and-suggestions).

## Views

Pick one from the **View** menu, or from the tabs at the bottom on a phone.

| View | What it shows | Use it to |
| --- | --- | --- |
| **Tree** | Every route as a list, step by step | read names, link values and battery marks |
| **Columns** | Every device and link, one column per hop | follow a route, and see how deep the network goes |
| **Circle** | All routers around a ring, by floor | see which links go from one floor to another |
| **Web** | Every device and link, good neighbours close together | see the shape of the mesh and its weak spots |
| **Rooms** | One floor at a time, every device in its room | see where a weak link is, and which room it goes to |

### Web

<img src="images/dark-web.png" alt="Dark theme, Zigbee web: devices that hear each other well sit close together, routes coloured by quality, all other links thin and grey, five devices without a connection along the bottom" width="720">

Devices that hear each other well pull together, so clusters stand out, and so do devices that hang on by a single link.

- **Route lines never cross.** Every router has its own devices around it, so you can follow any device back to the coordinator. The
  thin grey backup links do cross; switch them off with **Backup links** in the **Show** menu.
- **Devices keep their place.** The layout is kept in your browser, so a new scan does not rearrange the map. A new
  device, or one that changed its route, goes next to its parent. **Rearrange**, in the **Show** menu, works out all the places again.
- **Zoom and move.** Turn the mouse wheel, use the buttons or two fingers, and drag to move around. Names that do not fit at first
  appear as you zoom in. On a dashboard that scrolls, start with Ctrl + wheel or the buttons: until then the wheel scrolls the page.
- Devices without any connection wait in a row along the bottom.

### Columns

<img src="images/light-columns.png" alt="Light theme, Zigbee columns: the coordinator on the left, one column per hop, the selected router's own links and route in colour and the rest pale" width="720">

The coordinator or border router is on the left, then everything one hop away, then two, and so on. Every name is level and on its
own line. Read a route from right to left: each device is joined to the one that carries its messages. Devices without a known route
are listed below the columns.

### In Web and Columns

- **The coloured lines are the routes in use:** green is good, amber is fair, red with an exclamation mark is poor, and dashed is
  estimated, or the device is offline.
- **The thin grey lines are all the other links** the devices report, very weak ones included. The stronger the link, the clearer the
  line. **Backup links**, in the **Show** menu, switches them off.
- **Select a device** (or point at it) to light up its own links and its route, coloured by quality. Everything else fades.
- Floors, weak links, search, what-if and before and after work as in the other views.
- With several networks at once, Web gives each its own area and Columns puts them one below the other.

To open the card in one of them, set `default_view: web` or `default_view: columns`.

| Web on a phone | Web, zoomed in | Columns on a phone |
| --- | --- | --- |
| <img src="images/phone-web-dark.png" alt="Phone, dark theme: Zigbee web with the zoom buttons at the bottom left and five view tabs" width="230"> | <img src="images/phone-web-zoom-dark.png" alt="Phone, dark theme: the web enlarged around the coordinator, with more names" width="230"> | <img src="images/phone-columns-light.png" alt="Phone, light theme: the first columns, the rest a swipe to the left" width="230"> |

### Rooms

<img src="images/dark-rooms.png" alt="Dark theme, Zigbee rooms: one floor with its rooms as boxes, devices with their names, uplinks coloured by quality, small markers for uplinks that go to another floor, the list of rooms on the right" width="720">

Pick a floor above the map. Each box is a room, with its devices and how each one connects.

- **Nothing to set up.** The rooms are the areas and floors you already have in Home Assistant. Devices without an area are together in
  one box, and areas without a floor are under **No floor**. To move a device to another room, change its area in Home Assistant.
- **The card arranges the rooms**, with linked rooms close together, until you [arrange a floor yourself](#arrange-the-rooms-yourself).
- **A small marker such as ↓ L0** means that the device connects through another floor. Tap it to go to the device at the other end.
- **Select a device** to see its route and its best backup links. Its details name the device and the room it connects through.
- **The side panel** lists the rooms of the floor with their weak links and offline devices, and counts the links to other floors. Tap
  a room to highlight it. On a phone, **Details** opens the same.
- **Rooms keep their place** when a new scan comes in. **Rearrange**, in the **Show** menu, works out all the places again.

To open the card in it, set `default_view: map`.

#### Arrange the rooms yourself

<img src="images/dark-arrange.png" alt="Dark theme, Arrange mode: the rooms on a grid, one selected with handles on its sides and corners, Undo, Cancel and Save above, the instructions on the right" width="720">

Press **Arrange**, above the rooms, to make a floor look like your home.

- **Drag a room** to move it, or one of its handles to resize it. **Drag a device** to where it is in its room. With the keyboard, the
  arrow keys move, and Shift and the arrow keys resize.
- **Nothing changes until you press Save.** **Undo** (or Ctrl + Z) steps back, and **Cancel** leaves the floor as it was.
- **Snap to the grid** keeps the rooms wall to wall. Switch it off to place things freely.
- **The layout is kept in Home Assistant**, so every screen shows the same one. Each floor is saved on its own. This needs Home
  Assistant 2025.12 or newer; without it there is no **Arrange** button.
- **A new device** gets a free place in its room, and a new room appears below the others. What you placed stays where it is.
- **To go back to the automatic layout**, press **Arrange this floor for me**, then **Save**.
- On a phone you see the saved layout, and swipe sideways if it is larger than the screen. Arranging needs a wider card.

#### Your floor plan behind the rooms

<img src="images/dark-floor-plan.png" alt="Dark theme, a floor plan behind the rooms: walls, doors and furniture in thin grey lines, the devices with their names and links on top" width="720">

In **Arrange**, press **Add a picture** and choose a plan of the floor: a scan, a photo or a drawing. Then drag and resize the rooms until
they match it, and press **Save**.

- **Theme colours** draws only the lines of the picture, in the text colour of your theme, so a black and white plan reads well in dark and
  light. Switch it off to see the picture as it is. **Strength** and **Size** adjust it.
- With a picture the rooms have no boxes: its walls do that job.
- **PNG, JPEG, GIF, WebP and SVG** work. Of a PDF, save the page as a picture first.
- **The picture is kept in Home Assistant**, at most 2400 pixels long and without the place and camera data of a photo. The card deletes it
  there when you remove or replace it. Home Assistant shows an uploaded picture, without a login, to anyone who has its long random address.

| Rooms on a phone | A device selected |
| --- | --- |
| <img src="images/phone-rooms-light.png" alt="Phone, light theme: floor buttons above the rooms, five view tabs at the bottom" width="230"> | <img src="images/phone-rooms-device-dark.png" alt="Phone, dark theme: a router selected, its route and backup links in the rooms, its details in a sheet below" width="230"> |

## Starter guide

<img src="images/dark-guide.png" alt="Dark theme: a new Zigbee network with the starter guide beside the map; the step about the coordinator is open, with a drawing of a USB extension cable between the computer and the coordinator" width="720">

Nine short steps to a healthy Zigbee mesh, with ZHA or Zigbee2MQTT:

- **The card checks the steps with a round mark** from your real links and routes. Those with a square mark are yours to tick.
- **An amber mark needs attention.** Open the step to read what is wrong, and press **Show on the map** to see where.
- **With fewer than ten devices it opens by itself**, until you close it once. Otherwise start it from the **⋮** menu.
- **Closed, it is a small box** in the side panel, and one line above the map on a phone. **Skip** a step that does not apply to you, or
  **Stop the guide** when you are done.

The guide does not ask for a number of routers, because that depends on your home: it goes by your links and routes. It needs Home
Assistant 2025.12 or newer and an administrator; the ticks are kept in Home Assistant. Fill in `wifi_channels` so that it can check
your channel. To leave the guide out, use `hide: [guide]`.

| The guide on a phone | One line when it is closed |
| --- | --- |
| <img src="images/phone-guide-light.png" alt="Phone, light theme: the steps in a sheet over the map" width="230"> | <img src="images/phone-guide-line-dark.png" alt="Phone, dark theme: one line above the map with the next step and how many are done" width="230"> |

## Screenshots

*Rendered from the sanitised test fixtures (generic names; Z-Wave is a synthetic network), in Home Assistant's default themes.*

| Light theme · Zigbee tree, a router selected |
| --- |
| <img src="images/light-zigbee-tree.png" alt="Light theme, Zigbee tree with end devices under each router, uplink quality on the right, a selected router's path, link reports and backups in the side panel" width="720"> |

| Dark theme · what changed since yesterday, unstable devices, low batteries |
| --- |
| <img src="images/dark-changes.png" alt="Dark theme, Zigbee tree with an amber mark on devices that changed; the side panel lists the baseline button, two routers whose uplink got worse, two sensors with a new parent, one unstable sensor and two low batteries" width="720"> |

| Dark theme · the Show menu |
| --- |
| <img src="images/dark-show-menu.png" alt="The Show menu open over the circle view: all floors or one floor, weak links only with their count, backup links" width="720"> |

On a phone:

| Tree, a router selected | Thread circle | Both networks, tree |
| --- | --- | --- |
| <img src="images/phone-tree-light.png" alt="Phone, light theme: Zigbee tree with a router selected; why its link is weak, its path and link reports in a bottom sheet" width="230"> | <img src="images/phone-thread-circle-dark.png" alt="Phone, dark theme: Thread circle by floor" width="230"> | <img src="images/phone-all-tree-light.png" alt="Phone, light theme: network buttons, one line with the weak links and offline devices, the tree, and the views as tabs at the bottom" width="230"> |

## Requirements

- Home Assistant 2026.10 or later.
- An **administrator** account: Home Assistant only gives the Zigbee topology and the Thread diagnostics to administrators. Other users see a message instead.
- Zigbee: the ZHA integration, or Zigbee2MQTT with Home Assistant's MQTT integration. Thread: the Matter integration with the
  Matter Server app, plus the OpenThread Border Router app for the border router. Z-Wave: the Z-Wave JS integration.
- Zigbee2MQTT draws nothing until you press **Scan network** once: the network map makes the bridge query every router and
  takes a few minutes, so the card never asks for it by itself. The last map is kept in the browser.

The card needs no setup to find them: it looks at the integrations Home Assistant has loaded. With none it can draw, it shows what it needs instead of an error. A network whose integration is loaded but has no devices yet gets no tab, only a note. An integration added later is picked up without reloading the page.

See [COMPATIBILITY.md](COMPATIBILITY.md) for what each network can show.

## Installation

### Marketplace (Home Assistant 2026.11 and later)

[![Install in Home Assistant](https://img.shields.io/badge/Install%20in-Home%20Assistant-41BDF5?style=for-the-badge&logo=homeassistant&logoColor=white)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gekoul&repository=mesh-network-card&category=plugin)

The button opens the card in your Home Assistant's Marketplace and offers to add this repository as a custom repository if it
is not there yet. Press **Download**, then reload the browser. The resource is registered for you. The first time, My Home
Assistant asks for your Home Assistant address.

### HACS (before Home Assistant 2026.11)

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=gekoul&repository=mesh-network-card&category=plugin)

Or by hand: add `https://github.com/gekoul/mesh-network-card` as a custom repository, category **Dashboard** (plugin), install
**Mesh Network Card**, then reload the browser.

### Manual

Download `mesh-network-card.js` from the [latest release](https://github.com/gekoul/mesh-network-card/releases/latest), copy it to `/config/www/`, and add it under **Settings → Dashboards → Resources** as `/local/mesh-network-card.js` (JavaScript module).

For a language other than English, also copy its file from the same release, such as `mesh-network-card-de.json`, to the same folder, and
replace it with every update. Without the file the card shows English. HACS and the Marketplace install all languages for you.

## Configuration

The card has a visual editor. In YAML, the smallest config is:

```yaml
type: custom:mesh-network-card
```

It finds the networks you have and starts on the tree view. For a card in a dashboard column, add `layout: auto`. For a full-height panel view:

```yaml
type: custom:mesh-network-card
networks: [zigbee, thread, zwave]
default_network: all
default_view: circle
height: fill
```

`networks` can be left out here too: the card then shows every network it finds.

### Options

| Option | Default | Description |
| --- | --- | --- |
| `networks` | found automatically | Any of `zigbee`, `thread`, `zwave`. Leave it out to let the card find them (recommended). When you set it, networks with no devices show a message instead of being hidden. |
| `default_network` | `all` if two or more | Network shown first: `zigbee`, `thread`, `zwave`, or `all` for every network at once. `both`, the name before 1.5.1, still works and means the same. |
| `default_view` | `tree` | `tree`, `columns`, `circle`, `web` or `map` (the Rooms view). |
| `layout` | `full` | `auto`: a short summary when the card is narrower than 600 px, the full card when it is wider; new cards added from the card picker have it. `full`: always the full card. `compact`: a small health tile that opens the full card when tapped. |
| `tap_path` | none | With `layout: compact`, open this dashboard path (such as `/lovelace/mesh`) instead of a popup. |
| `height` | `fill` | `fill` (the rest of the screen, for panel views), `auto`, or a CSS length such as `600px`. |
| `refresh_interval` | `300` | Seconds between reloads while the card is visible (minimum 60). |
| `remember_state` | `true` | Remember the network, view and filters per dashboard in this browser. |
| `show_backups` | `false` | Start with backup links shown in the circle. |
| `backups_on_hover` | `3` | Backup links drawn when a node is focused. |
| `circle_max_labels` | `80` | Above this many routers on a ring, the circle labels only the focused node and the nodes linked to it. |
| `labels` | `{}` | Display names: keys are the device name, IEEE address, device id or Thread extended address. For a Thread router that is not in Matter: the address in its panel, or the full one. |
| `floor_colors` | `{}` | Colours by floor id, e.g. `ground_floor: '#26a69a'`. CSS colours only. |
| `hide` | `[]` | Parts to hide: `network_switch`, `view_switch`, `floor_filter`, `weak_filter`, `backups`, `collapse`, `rescan`, `legend`, `summary` (the line with weak links, offline devices and **Details**; shown only without the side panel), `info` (the side panel and a device's details), `notes` (the line about integrations without devices, the Wi-Fi overlap hint and the sample in the **⋮** menu), `search`, `changes` (changed since yesterday), `unstable`, `batteries`, `baseline` (save and compare), `border_router_note`, `full_screen` (its button; with `layout: auto` the card then stays full when narrow, as the summary needs it), `arrange` (the **Arrange** button of the Rooms view), `guide` (the starter guide). |
| `battery_low` | `20` | Battery level (%) at or below which a device is marked and listed as low. |
| `stability.min_changes` | `3` | Parent changes seen in 7 days from which an end device or Z-Wave node is listed as unstable. |
| `wifi_channels` | `[]` | Your 2.4 GHz Wi-Fi channels (1–14), for the overlap hint. The card also reads sensors named `sensor.*wifi_channel` or `sensor.*wi_fi_channel`, as ESPHome devices have. |
| `language` | automatic | `en`, `cs`, `de`, `el`, `es`, `fr`, `it`, `nl`, `pl`, `pt` or `sv`. Without it the card follows the language of each user's Home Assistant profile, then Home Assistant's own language, then English. In the visual editor: **Language**. |
| `zigbee.good_lqi` | `150` | LQI from which a link is good. |
| `zigbee.weak_lqi` | `80` | LQI below which a link is weak. |
| `zigbee.min_lqi` | `40` | Backup links below this LQI are not drawn in the tree and the circle. |
| `zigbee.rescan_delay` | `120` | Seconds to wait after **Rescan** before reloading. |
| `zigbee.max_children` | `16` | End devices a router takes before it is marked as at its limit. Check your routers' data sheets: many take fewer. |
| `zigbee.source` | `auto` | `zha`, `zigbee2mqtt`, or `auto`: ZHA if it is loaded, otherwise Zigbee2MQTT. |
| `zigbee.z2m_topic` | found | Zigbee2MQTT base topic, if it is not `zigbee2mqtt` and the card does not find it. |
| `thread.min_lqi` | `1` | Backup links below this link quality (0–3) are not drawn in the tree and the circle. |
| `thread.max_children` | `10` | End devices a Thread router takes before it is marked as at its limit (OpenThread's default). |
| `thread.border_router_name` | `Border router` | Name shown for the border router. |
| `thread.border_router_area` | none | Area id that places the border router on a floor. |
| `thread.border_router_extaddr` | detected | The border router's extended address, if it is not detected. |
| `zwave.good_rssi` | `-75` | RSSI (dBm) from which a link is good. |
| `zwave.weak_rssi` | `-88` | RSSI (dBm) below which a link is weak. |
| `zwave.min_rssi` | `-95` | Backup routes below this RSSI are not drawn in the tree and the circle. |
| `zwave.max_children` | `16` | Nodes behind a repeater before it is marked as busy. |
| `zwave.concurrency` | `4` | Nodes asked for their statistics at the same time while loading. |

Unknown options are ignored with a console warning.

## Alert when a device goes offline

The card shows offline devices while you look at it. To be told when you are not looking, import the **Mesh device offline**
blueprint:

[![Open your Home Assistant instance and show the blueprint import dialog with this blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fgekoul%2Fmesh-network-card%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmesh-device-offline.yaml)

Pick one entity per device you care about, how many minutes it must stay unavailable (15 by default), and what to do, for
example a notification. In the actions, `{{ device_name }}` is the device's name and `{{ minutes }}` the wait.

## Report a wrong map

Z-Wave and Zigbee2MQTT were built against test networks: Aida's Home, where the card is developed, has neither. If the map of
yours looks wrong, you can help in a minute:

1. With an administrator account, open **Map looks wrong? Send an anonymised sample** in the card's **⋮** menu.
2. Press **Download Z-Wave sample** or **Download Zigbee2MQTT sample**. For Zigbee2MQTT the card asks the bridge for a network
   map, which scans the mesh and can take a few minutes.
3. Open a [Network sample](https://github.com/gekoul/mesh-network-card/issues/new?template=network-sample.yml) issue and attach
   the file.

The sample holds device models, routes and repeaters, signal strength, link speed and message counters. Names, areas, floors,
IEEE addresses and the Z-Wave home id are removed or replaced by codes such as `D1`, `A1` and `Z1`. The card sends nothing
anywhere: the file is saved in your browser and you decide whether to share it.

## Ideas and suggestions

Ideas for the card live in [GitHub Discussions → Ideas](https://github.com/gekoul/mesh-network-card/discussions/categories/ideas), where anyone can upvote them. The most-voted ones are built
first. The roadmap is already there, one post per idea:

- [Place devices on a floor plan](https://github.com/gekoul/mesh-network-card/discussions/11),
  [Starter guide for a new mesh](https://github.com/gekoul/mesh-network-card/discussions/12)

Upvote the ones you want, or [start a new idea](https://github.com/gekoul/mesh-network-card/discussions/new?category=ideas).
Bugs go to [issues](https://github.com/gekoul/mesh-network-card/issues/new/choose).

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Languages

The card shows the language of your Home Assistant profile (your name at the bottom left → **Language**), so each user sees their own.
To fix one language for a card, choose it under **Language** in the visual editor. A browser downloads only the language it needs.

Technical words such as uplink, hop, router and parent stay in English in the newer translations. All translations except English
were written with the help of AI: if a text sounds wrong in your language, corrections are very welcome, see
[CONTRIBUTING.md](CONTRIBUTING.md#add-or-improve-a-language).

## Contributors

- [George Koulogiannis (@gekoul)](https://github.com/gekoul) maintains the card.
- [@chrisch4n](https://github.com/chrisch4n) contributed the German translation in [PR #38](https://github.com/gekoul/mesh-network-card/pull/38).

## License

[MIT](LICENSE)
