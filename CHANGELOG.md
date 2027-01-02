# Changelog

## 1.16.0 (2027-01-02)

### Starter guide: build a healthy Zigbee mesh, step by step
- **A guide beside the map**, in nine short steps: start right, build the backbone, add the rest. It works with ZHA and Zigbee2MQTT.
- **The card checks seven steps for you** from your real links and routes, and ticks them off as your mesh grows. Two are yours to
  tick: where the coordinator stands, and pairing battery devices last.
- **When something needs attention, it says what and where**: a router that others depend on alone, a floor with poor links and no
  router, a channel that overlaps your Wi-Fi. **Show on the map** takes you there.
- **New to Zigbee?** With fewer than ten devices the guide opens by itself, even when you only have a coordinator. Close it once and it
  stays closed.
- **Already have ten devices or more?** Nothing changes on your card. Start the guide from the **⋮** menu when you want a check-up.
- **Out of the way when you close it**: a small box in the side panel shows how far you are and the step to look at. On a phone it is one
  line above the map.
- **Skip** what does not apply to you, and **Stop the guide** when you are done.
- In all eleven languages.

### Good to know
- The guide never asks for a number of routers. How many you need depends on your home, so it looks at your links and routes instead.
- To check your channel, the card has to know your Wi-Fi channels: fill in **Wi-Fi channels in use** in the card's editor.
- Your ticks are kept in Home Assistant, the same in every browser. This needs Home Assistant 2025.12 or newer, and only administrators
  see the guide.
- To leave it out completely, add `guide` to `hide`.

## 1.15.0 (2026-12-30)

### Rooms: see your mesh room by room
- **The new Rooms view shows every device in its room**, one floor at a time, with its connection coloured by quality. There is nothing
  to set up: it uses the areas and floors you already have in Home Assistant.
- **Links to another floor** have a small marker, such as ↓ L0. Tap it to go to the device at the other end.
- **Select a device** to see its route and best backup links, and the device and room it connects through.
- **The side panel lists the rooms of the floor**, with their weak links and offline devices. Tap a room to highlight it.
- **Rooms keep their place** when a new scan comes in. **Rearrange**, in the **Show** menu, works out the places again.
- Works on phones too, and in all eleven languages.

### Arrange the rooms like your home
- **Press Arrange**, above the rooms, and drag: a room to move it, its handles to resize it, a device to where it really is in its room.
- **Undo** steps back, **Cancel** leaves everything as it was, and nothing changes until you press **Save**.
- **Saved in Home Assistant**, so your computer, tablet and phone all show the same layout. Each floor is saved on its own.
- **New devices find a free place** in their room, and new rooms appear below the others. What you placed stays where it is.
- **Changed your mind?** **Arrange this floor for me**, then **Save**, brings the automatic layout back.
- Works with the mouse, by touch and with the keyboard. It needs Home Assistant 2025.12 or newer and a card wider than a phone; a phone
  shows the saved layout, and you swipe sideways to see the rest of a large floor.

### Your floor plan behind the rooms
- **Add a picture of each floor**: press **Arrange**, then **Add a picture**, and drag the rooms over it. A scan, a photo or a drawing will do.
- **It takes the colours of your theme**, so a black and white plan reads well in dark and light. Switch **Theme colours** off to see the
  picture as it is, and set how strongly it shows.
- **The rooms lose their boxes** once a picture is there: its walls do that job. Names, devices and links stay on top.
- **It is kept in Home Assistant**, made smaller if it is large, and without what a photo says about where it was taken. The card deletes
  it there when you remove or replace it.

### Good to know
- **Rooms replaces the Areas view**, which only showed a coloured tile per room. If your card opens in it (`default_view: map`), it now
  opens in Rooms; you do not need to change anything.
- Until you arrange a floor yourself, the card decides where its rooms go and keeps linked rooms close together.
- There was no version 1.14.0: Rooms, Arrange and floor plans come together.
- PDF plans cannot be used as they are: save the page as a picture, or take a screenshot.
- Home Assistant shows an uploaded picture, without a login, to anyone who has its long random address. That is so for every picture you
  upload to it.
- A device in the wrong room? Change its area in Home Assistant.

## 1.13.0 (2026-12-28)

### Polish and Czech
- **Two new languages: Polish and Czech.** The card follows the language of your Home Assistant profile, or choose one under
  **Language** in the visual editor. That makes eleven languages.
- **Counts read correctly** in both: 1 router, 2 routery, 5 routerów in Polish and 5 routerů in Czech.
- As in the other new languages, technical words such as uplink, hop, router and parent stay in English. The texts were written with the
  help of AI, so [corrections are welcome](https://github.com/gekoul/mesh-network-card/blob/main/CONTRIBUTING.md#add-or-improve-a-language).
- If you install the card by hand, also copy `mesh-network-card-pl.json` or `mesh-network-card-cs.json` next to `mesh-network-card.js`.

## 1.12.0 (2026-12-28)

### Six new languages
- **French, Spanish, Italian, Dutch, Portuguese and Swedish**, next to English, German and Greek. The card follows the language of each
  user's Home Assistant profile, so there is nothing to set.
- **Choose a language for one card**: the visual editor has a new **Language** list. Automatic is the default.
- Technical words such as uplink, hop, router and parent stay in English in the new languages.
- The new translations were written with the help of AI. If a text sounds wrong in your language, please
  [tell us or correct it](https://github.com/gekoul/mesh-network-card/blob/main/CONTRIBUTING.md#add-or-improve-a-language).

### Smaller download
- **Each language is now a file of its own**, and your browser downloads only the one it needs. HACS and the Marketplace install
  them all with the card.
- **If you install the card by hand** and do not use English, also copy your language's file, such as `mesh-network-card-de.json`, next to
  `mesh-network-card.js`. Without it the card shows English.

### Fixed
- With `language` set on a card, dates and times now follow that language too, not the profile's.
- Greek: the word for routers in the side panel's counts is no longer cut off.

## 1.11.0 (2026-12-27)

### The card speaks German
- **German translation**, next to English and Greek. The card uses the language of your Home Assistant profile, so there is nothing to
  set. Thanks to @chrisch4n for [contributing it](https://github.com/gekoul/mesh-network-card/pull/38).
- Does a text sound wrong, or is your language missing? [CONTRIBUTING](https://github.com/gekoul/mesh-network-card/blob/main/CONTRIBUTING.md)
  shows how to change or add one.

## 1.10.2 (2026-12-25)

### Web view: the mouse wheel zooms
- **Once you have zoomed in, the wheel zooms in and out** around the mouse pointer. It used to move the map up and down. To move the
  map, drag it.
- **In full screen, and on a dashboard with nothing to scroll**, the wheel zooms from the first turn.
- **On a dashboard that scrolls**, the wheel still scrolls the page while the whole map is in view, so you can get past the card. A
  short hint shows that Ctrl + wheel zooms.
- Zooming out stops at the whole map. The page scrolls only after the wheel has rested for a moment.
- On a touchpad, two fingers up or down also zoom once the map is zoomed in.

## 1.10.1 (2026-12-25)

### Web view: route lines no longer cross
- **The coloured lines, the routes in use, never cross each other**, so you can follow any device back to the coordinator. Each
  router has its own devices around it, and lines keep clear of devices they do not belong to.
- **It stays that way.** When a scan finds that a device changed its route, only that device and the ones behind it move, next to
  their new parent. The rest keep their place. A new device appears next to its parent.
- The map is laid out again once, the first time you open Web after this update.
- The thin grey backup links still cross: every router hears many others, and no layout can avoid that. **Backup links** in the Show
  menu switches them off.
- Names at the edge of a phone are no longer cut off, and devices stay clear of the zoom buttons.

## 1.10.0 (2026-12-25)

### Two new views with every device and every connection
- **Web:** devices that hear each other well sit close together, so you see the shape of the mesh: its clusters, and the devices
  that hang on by one link.
  - Each device keeps its place in this browser, so a new scan does not rearrange the map. **Rearrange** in the Show menu works the
    places out again.
  - Zoom with the buttons, with Ctrl and the mouse wheel, or with two fingers, and drag to move around. More names appear as you
    zoom in.
- **Columns:** one column per hop, from the coordinator on the left, with every name level and readable. Follow a route from right
  to left. Devices without a known route are listed below.
- In both, the route each device uses is coloured by its quality, and all other links are thin grey lines, very weak ones included.
  Select a device to light up its own links and its route.
- **Backup links** in the Show menu switches the grey lines off. Floors, weak links, search, what-if and before and after work as in the
  other views.
- With several networks, Web gives each its own area and Columns puts them one below the other.

The View menu and the tabs on a phone now have five views: Tree, Columns, Circle, Web and Areas. To start with a new one, set
`default_view` to `web` or `columns`, or pick it in the visual editor.

## 1.9.0 (2026-12-24)

### A new top bar
- **One row of controls instead of three.** **Network**, **View** and **Show** are pull-downs that say what is chosen now, and the
  View menu says what each view is for. The map gets the freed space.
- **Show** holds everything that narrows the map: floors, weak links only (with their count), backup links in the circle and
  Collapse all in the tree. While a filter is on, a second row shows it, with one tap to undo it.
- **The ⋮ menu** holds what you rarely need: Refresh with the time of the last update, Rescan or Scan network, Rebuild routes for
  Z-Wave, and the sample for a wrong map. A dot on it means that a scan is running or that the data is old.

### On a phone
- **Tree, Circle and Areas are tabs at the bottom**, in reach of your thumb.
- **One line instead of the block of text above the map:** how many weak links and offline devices there are. Tap it for all the
  details, with the Wi-Fi note.
- Search, Show and ⋮ are buttons next to the networks; Show opens from the bottom. The Legend button floats above the tabs. Full
  screen is in the ⋮ menu.
- Cards between a phone and a wide card (600 to 899 px) get the same line, with the pull-downs.

Your settings keep working, including every `hide` option. The rows of facts, the notes and the colour strip that narrow cards had
above the map are in **Details** and **Legend** now.

## 1.8.3 (2026-12-24)

### More room for the map, part two
- **The Wi-Fi overlap note is in the side panel**, under **Network**, next to the channel it is about.
- **No colour strip above the map on wide cards.** The **Legend** button explains the colours, lines and shapes. Narrower cards and
  phones keep both the note and the strip above the map.

## 1.8.2 (2026-12-24)

### More room for the map
- **The summary rows at the top are gone when the side panel is open.** The panel already said most of it; what only the rows had
  (direct links, deepest route, uplinks across floors, routers at their limit, unknown neighbours) is now there too, under
  **Routes**. Cards without the side panel, such as on a phone, keep the rows.
- **Devices without a parent are listed by name in the side panel**, and so are routers that cannot be reached. The circle does not
  draw end devices without a parent, so until now it only showed how many there were. Tap one for its details.

## 1.8.1 (2026-12-24)

### Fixes
- **Thread no longer waits for slow devices.** Some Matter devices take a minute to answer Home Assistant, and the card showed
  "Loading…" until the last one had. It now waits at most 5 seconds for a device and 10 for all of them, and takes the same details
  from what Home Assistant already holds.
- **On a phone, the details no longer cover the device's own row** when you open a device from the summary or find it with the search
  box in the tree. You can also scroll the last rows above the details.

## 1.8.0 (2026-12-24)

### A summary for narrow cards
- **`layout: auto`:** in a narrow place (under 600 px: a dashboard column, a phone) the card shows a short summary instead of a
  cramped map: how each network is doing, the devices that need attention (offline, no route, poor link), and an **Open full
  screen** button. Tap a device to open full screen on it. In a wide place it is the full card, as before.
- **Cards you add from now on use it. Existing cards keep their layout;** to switch one, choose **Automatic** under Layout in the
  visual editor or set `layout: auto`.

### Fixes
- The legend and the other panels over the map have a solid background in themes with a see-through card colour, such as
  Frosted Glass. Before, the map showed through the text.

## 1.7.0 (2026-12-24)

### Full screen and a legend
- **Full screen:** a button in the top bar opens the card over the whole window, above Home Assistant's header and sidebar. A card in a
  narrow dashboard column gets the full layout there, with the names on the circle. Close it with the button or Escape; the card
  keeps its place on the dashboard. Also in the compact layout's popup.
- **Legend:** a button in the top bar explains the lines, shapes, marks and numbers with drawn samples. It lists only what the current
  view shows, with your own thresholds. In the side panel on wide cards, a sheet on phones.
- **Dashed now means one thing:** an estimated route, or the last known one of an offline router. Poor links used to be dashed too; they
  are now solid, with a "!" in the circle. Backup links are dotted.
- New `hide` key: `full_screen`. `legend` also hides the new button.

## 1.6.1 (2026-12-21)

### Fixes
- **Thread routers that are not Matter devices** (an ESPHome router, another border router) are now drawn, as "Thread router (not
  in Matter)", with their devices under them. Before, those devices were listed under "No parent" (#24). The card knows such a
  router only from its neighbours' reports and cannot read its own links: its uplink is dashed (an estimate), or the router is
  listed under "Uplink not known". Name it with `labels`, using the extended address shown in its panel.
- **No false split warning** when the partitions have the same leader: that is one network reported at different times.

## 1.6.0 (2026-12-20)

### What changed, and before and after
- **Changed since yesterday:** uplinks that dropped a band (good to fair, fair to poor) and end devices or Z-Wave nodes that moved
  to another parent since the last earlier day the card was opened. Marked with an amber ▼ in the tree, circle and chips, listed
  in the overview ("Changed since yesterday"), and explained in the device panel. Zigbee and Thread routers changing parent are
  normal and not counted. Parents are kept in the browser for 7 days, like the link history.
- **Unstable devices:** end devices and Z-Wave nodes seen changing parent 3 or more times in 7 days (`stability.min_changes`),
  listed with their parent timeline.
- **Baseline:** administrators save a snapshot of each network and later compare against it: weak and offline counts then and
  now, which uplinks got better (▲) or worse (▼), which devices have a new parent (○). Kept in Home Assistant, the same for every
  browser and user. Needs Home Assistant 2025.12 or later; hidden otherwise. Escape leaves compare mode.
- **Low batteries:** from each device's battery sensor (or battery-low binary sensor), at or below `battery_low` (20 %). Marked,
  listed lowest first, shown in the device panel, and given as a reason in "Why is this link weak?".
- **One border router:** the Thread overview says so when Home Assistant knows only one.
- **Blueprint "Mesh device offline":** runs your actions when a watched device has been unavailable for a set time. Import badge
  in the README.
- New `hide` keys: `changes`, `unstable`, `batteries`, `baseline`, `border_router_note`. The visual editor has `battery_low`.

### Changes
- History days are now the browser's local days (they were UTC days), so a reading just after midnight counts for the new day.

## 1.5.1 (2026-12-17)

### Fixes
- **Circle with all three networks:** Z-Wave now has its own ring, inside Thread's. Before, with Zigbee, Thread and Z-Wave shown
  together, the Z-Wave nodes had no ring and were drawn in the corner of the view.
- **`default_network: all`** shows every network at once. `both`, the name from when there were two networks, still works and
  means the same. The visual editor writes `all`, labelled **All** with three networks and **Both** with two, and leaves an
  existing `both` as it is.

### Docs
- README: the example config uses three networks and `all`; the feature list describes the rings and the new top bar and side
  panel; new screenshots (all networks in the circle, the phone tree with all networks) replace the 1.0 ones.

## 1.5.0 (2026-12-16)

### Clearer top bar and side panel
- **Network and view are told apart.** The network switch is a filled block labelled **Network**, each network marked with its
  node shape (circle Zigbee, hexagon Thread, square Z-Wave); the view switch is an outlined bar labelled **View**, with icons for
  Tree, Circle and Areas. A divider sits between them. On phones the labels and divider are left out.
- With three networks, **Both** is called **All**.
- **Side panel as tiles:** each network opens with four counts (routers, end devices, weak, offline; weak and offline marked with
  an amber or red bar). Section headings are in text colour with an accent mark, rows are separated by hairlines, numbers line up.
  The device panel uses the same tile.
- Checked in Home Assistant's light and dark themes and in Frosted Glass and Frosted Glass Light; axe finds no contrast issues.

## 1.4.1 (2026-12-16)

### Fix
- **No more false Thread split warning.** The partition ids the card reads are the Matter server's cached values, often from a
  node's last interview. On Aida's Home the card warned of 3 to 5 partitions while the border router (`ot-ctl partitionid`,
  `leaderdata`) led a single one. Thread nodes only keep neighbour links inside their own partition, so a node linked to the
  border router or to a node of its partition is now counted in that partition, whatever its cached id says. Offline nodes are
  left out. The warning remains for online nodes with no link into the border router's partition.
- The Thread overview counts the corrected nodes as **Old partition reports**.
- Tests: the fixture (whose cache shows 3 partitions) now gives one; a cut-off island of online nodes still gives the warning.

## 1.4.0 (2026-12-16)

Z-Wave and Zigbee2MQTT are drawn, Matter devices are named, and two new hints: the last 7 days of each uplink and a Wi-Fi
channel overlap check. Z-Wave and Zigbee2MQTT were built and tested against test networks, not yet live ones: if a map looks
wrong, the anonymised sample is still one click away.

### New networks
- **Z-Wave (Z-Wave JS):** each node's last working route, from the controller out through its repeaters, with the route before it
  as a backup link. Link quality is the RSSI in dBm on a scale of its own (good −75, weak −88, configurable under `zwave`); the
  device panel shows the node id, link speed (9.6, 40 or 100 kbit/s), Long Range, the route before the last one, and where the last
  route failed. Long Range nodes sit directly under the controller. Dead nodes are offline; nodes with no route statistics yet are
  counted. Nodes are squares in the circle view.
- **Rebuild routes** for administrators: for the whole network from the toolbar (tap twice to confirm) and per node from the
  device panel (with confirmation). **Ping** per node.
- **Zigbee2MQTT:** drawn like ZHA from the bridge's raw network map. The map is asked for only when you press **Scan network**
  (it makes the bridge query every router and takes minutes), never on load, and the last one is kept in the browser for the
  next visit. `zigbee.source` (`auto`, `zha`, `zigbee2mqtt`) and `zigbee.z2m_topic` choose and find it. Reconfigure is not
  offered for Zigbee2MQTT devices.
- The "planned" note and the empty state for Z-Wave and Zigbee2MQTT are gone. The sample download stays, folded under
  **Map looks wrong? Send an anonymised sample**.

### Matter
- Thread nodes show their Matter device types (from the Descriptor cluster), which also pick the node's kind.
- Matter devices on Wi-Fi or Ethernet are no longer mixed into the Thread mesh: the Thread overview lists them apart, with their
  transport and types, each linking to its device page.

### Hints
- **Link history:** the card keeps a daily average of every link's quality in the browser (7 days, at most 1.5 MB). The device
  panel shows the uplink's last 7 days as a sparkline with the change from the first day to the last.
- **Wi-Fi overlap:** when the Zigbee channel overlaps a 2.4 GHz Wi-Fi channel, a note under the summary names it and the Zigbee
  channels clear of your Wi-Fi. Wi-Fi channels come from `wifi_channels` and from `sensor.*wifi_channel` sensors (ESPHome).
  The Zigbee overview shows the source and channel.

### Upkeep
- Releases take their notes from this file instead of GitHub's generated list.
- Tests: a synthetic Z-Wave network, a Zigbee2MQTT map built from the ZHA fixture (it gives the same tree), unit tests for
  channels, history, Matter types and the new options, e2e tests for each feature, accessibility checks for Z-Wave and the
  overlap note.

## 1.3.0 (2026-12-16)

Ideas planned for 1.3 and 1.4, released together and checked on a live Home Assistant before release.

### Fix a weak mesh
- **Why is this link weak?** For a fair or poor uplink, the device panel lists the likely causes, each with a tip: parent offline; strong signal but poor quality (interference, Zigbee, RSSI −70 dBm or better); crossing floors; 4 or more hops; the two ends disagree (LQI differs by more than 60, Thread by more than 1); parent at its end-device limit; inferred uplink; a stronger neighbour it has not moved to (not one of its own descendants).
- **What if this router fails?** A button in a router's panel. Routers with no other path to the root over links at or above `min_lqi` are marked cut off (with their end devices), the others as finding another route; the router's own end devices move if another parent is known, otherwise they must find one. Marked in the tree and circle; Escape clears.
- **Single points of failure:** routers whose failure would cut other routers off, listed in the overview with what they would cut (tap to see it), and counted in the summary. Computed once per load.
- **Where to add a router:** up to three areas, ranked by weak uplinks, devices behind a single point of failure and full parents, with the reasons. Tapping one filters the tree to that area. A suggestion from the links the card sees.

### Dashboards and actions
- **Areas view:** a third view next to Tree and Circle. Floors as bands, areas as tiles tinted by the best uplink in the area, with device, router, weak and offline counts. A tile opens the tree filtered to that area; the filter shows as a pill that clears it. `default_view: map`.
- **Compact health tile:** `layout: compact` shows a status dot and one line per network (routers, offline, weak, at risk). Tapping it opens the full card in a popup, or `tap_path` (a dashboard path such as `/lovelace/mesh`). Escape closes the popup.
- **Device actions,** for administrators: Identify (ZHA's identify button) and Reconfigure on Zigbee; Ping and Re-interview on Matter. Reconfigure and Re-interview ask for confirmation. Nothing that removes, re-pairs or rebuilds routes. Everyone sees a **Firmware update available** badge when the device's update entity is on.
- Tests: unit tests for the analysis, tiles, actions and options; e2e tests for each feature; accessibility checks for the areas view and the compact tile. The harness mocks Matter ping and interview, ZHA reconfigure, identify buttons and an update entity.

## 1.2.0 (2026-12-14)
Everyday use: what is offline right now, for how long, where a device is, and which routers are full.
- **Live availability.** A device turns grey as soon as Home Assistant marks all of its entities unavailable, and back when they return; the offline count follows. No reload and no extra calls: the card compares availability on each state update. The integration's own answer at load time stands for devices whose entities already disagreed with it.
- **Offline for.** Offline devices say how long they have been gone: a tooltip in the tree, a line in the device panel. With nothing selected, the side panel lists the offline devices, longest gone first. Zigbee counts from ZHA's last seen; Thread from when the device's entities became unavailable (this resets when Home Assistant restarts).
- **Search.** A search box before the floor filter (in the Filters sheet on a phone) finds the text as typed in names, models, areas and floors, ignoring case and accents. Matches stay bright, the rest dims; Enter selects the first match, opens its branch and shows its route; Escape clears. `hide: [search]` removes it.
- **Router load.** Each router's panel shows its end devices against a limit, as a bar. Routers at the limit get a mark such as 3/3 in the tree, a note in the panel, and a count in the summary. Limits: `zigbee.max_children` (16) and `thread.max_children` (10), also in the visual editor. Coordinators and border routers have no limit here.
- Tests: unit tests for availability, durations, search and load; e2e tests for each feature; the harness has Home Assistant's entity registry and states and can switch a device off and on.

## 1.1.1 (2026-12-13)
Help bring Z-Wave and Zigbee2MQTT to the card.
- When the card finds Z-Wave JS or Zigbee2MQTT, an administrator can press **Download … sample**: an anonymised JSON file of what Home Assistant reports about that mesh (Z-Wave: nodes, last working routes with repeaters, RSSI, link speed and counters; Zigbee2MQTT: the raw network map with routes). Names, areas, floors, IEEE addresses and the Z-Wave home id are dropped or replaced by codes. The file stays in the browser; a link opens a **Network sample** issue to attach it.
- Other users see that an administrator can do it. Hidden with `hide: [notes]` and when `networks` is set by hand.
- COMPATIBILITY.md lists Z-Wave JS and the planned Zigbee2MQTT support as they stand.
- Ideas now live in GitHub Discussions → Ideas, one upvotable post per roadmap item; README section and issue-chooser links.

## 1.1.0 (2026-12-13)
The card finds your networks by itself and explains what it needs.
- One detection module reads the loaded integrations: ZHA for Zigbee, Matter for Thread. It also notices Z-Wave JS, Zigbee2MQTT (MQTT plus a bridge entity) and a Thread border router without Matter, and says what each means.
- No supported integration: a short explanation with a link to the requirements, instead of an error or an empty Zigbee tab. Also for users who are not administrators.
- A detected integration with no devices yet gets no tab, only a note. Networks set with `networks:` still show their message.
- Integrations added or removed while the dashboard is open are picked up without a reload.
- A network counts as empty when it has only its coordinator or border router.
- Editor: a "Found:" line; leaving Networks empty means automatic. New cards start with an empty config.
- `hide: [notes]` hides the notes line.
- Tests: unit tests for every combination, e2e scenarios for each state.

## 1.0.1 (2026-12-13)
Light-theme readability, found checking the card in Frosted Glass Light.
- Link-quality numbers and section headings are readable in light themes with pale quality colours and a tinted background: in light mode (`hass.themes.darkMode` false) they take 20% of the quality colour instead of 55% (WCAG AA, 4.5:1). Themes can set `--mesh-ink` to change the share.
- Both + Tree: the Zigbee and Thread headings sit outside the tree, which may hold only tree items (screen readers; axe `aria-required-children`).
- Tests: a tinted light theme in the harness and an accessibility check on it.

## 1.0.0 (2026-12-12)
First stable release: ZHA and Thread (Matter), as 0.9.1. Checked on a live install side by side with the three cards it replaces.
- README: installation, the full option list, screenshots of the real card.
- One render fewer after each load (0.9.1 re-rendered the whole card once more when the data arrived).

## 0.9.1 (2026-12-12) · pre-release
Fixes from the first days of the soak in Aida's Home.
- Each network is drawn as soon as its data arrives: a slow Matter server no longer holds back Zigbee (it took about a minute on a live install).
- The weak-uplinks count covers routers and end devices; the summary now also gives the routers among them, and a tooltip says what is counted.
- Phone layout: hop counts stay on one line.
- Section headings ("Not reachable", "No parent") use the readable quality text colour in light themes.

## 0.9.0 (2026-12-12) · pre-release
First pre-release, for installation tests. Zigbee (ZHA) and Thread (Matter) in one card: tree and circle views, Both mode as a dual ring, info panel, phone layout, visual editor, English and Greek.
- Gallery script (`npm run gallery`) for all views, networks, four themes and two widths.
- Quality colours as text are mixed with the theme text colour, so pale theme colours stay readable on light backgrounds.
- `floor_colors` accepts CSS colours only; saved state is validated; the device link navigates inside Home Assistant.
- Faster on large meshes: no forced layouts per render, off-screen rows skip layout.
- Visual editor on ha-form: networks, start network and view, height, refresh, backups, labels limit, Zigbee and Thread thresholds, border router name and area, hide list. Writes only the options you change. Labels and floor colours stay YAML-only.
- Accessibility: tree semantics for rows and end devices; warning, error and offline text stay readable in light themes; axe checks in CI.
- Views: toolbar (network, view, updated time, refresh, ZHA rescan with countdown), summary line per network, legend, floor and weak-only filters, backups toggle, collapse/expand. Tree view with quality-coloured connectors, end-device chips, "not reachable" and "no parent" sections, backup arcs on focus. Circle view by floor; Both mode is the dual ring (Zigbee circles outside, Thread hexagons inside, shared floor arcs). Info panel: network overview (uplinks by floor, Thread name, channel, border routers, partitions) or the focused node (path to root with floor crossings, link reports, backups, end devices, warnings, device link). Right panel on wide cards, overlay on medium, bottom sheets and a Filters sheet on phones. Keyboard: arrows move, Enter pins, Esc clears. Banners for loading, missing integration, non-admin user, timeout and failure. English and Greek. Theme variables only.
- Data layer: normalised mesh model; ZHA and Thread (Matter) adapters with typed errors, timeouts and a 6-request limit for Thread; shared topology (parents, hops, children, backups, orphans, hidden routers, stats). Thread uplinks come from the routers' route tables inside the border router's partition, otherwise inferred; a possible partition split is reported. Parity tests against the private 3.0.0 Zigbee and 1.0.1 Thread cards on the fixtures.
- Repository scaffold: build, tests, CI, release workflow, sanitised fixtures of a 66-device ZHA and 17-node Thread network.
