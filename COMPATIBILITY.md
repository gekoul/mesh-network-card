# Compatibility

The card reads what Home Assistant already knows: the ZHA integration's topology, and the Thread diagnostics that Matter devices
report through the Matter Server. How much it can show depends on the integration and on what the devices report.

| Network | Integration | Topology source | Status |
| --- | --- | --- | --- |
| Zigbee | ZHA | coordinator route table, neighbour tables | Supported since v1.0; tested on a 66-device network (ZBT-2) |
| Zigbee | Zigbee2MQTT | the bridge's raw network map with routes, asked for on **Scan** only and kept in the browser | Supported since v1.4; tested against a map built from a real ZHA network, not yet on a live Zigbee2MQTT install |
| Thread | Matter (Matter Server app) + OpenThread Border Router app | each node's Thread Network Diagnostics: neighbour and route tables | Supported since v1.0; tested on 17 nodes, one border router |
| Thread | Devices commissioned to Apple or Google only | not visible to Home Assistant | Not supported |
| Z-Wave | Z-Wave JS | each node's last working route and the one before it (repeaters, RSSI, link speed) | Supported since v1.4; tested on a synthetic network, not yet on a live one |
| Matter over Wi-Fi or Ethernet | Matter (Matter Server app) | none (not a mesh) | Listed in the Thread overview since v1.4, with their Matter device types |

Notes:

- Thread devices that do not report their route table fall back to the strongest neighbour link; the card marks those links as
  inferred.
- The Thread attributes are the Matter Server's cached values, so some can be stale. A node whose cached partition id differs
  from its neighbours' is counted in their partition (Thread only keeps links inside one partition) and shown as an old report
  in the overview; offline nodes are left out. A partition warning is shown only for online nodes with no link into the border
  router's partition, and as *possible*, not certain.
- Z-Wave: a route is what the controller last saw work, not a routing table. Nodes that have not talked since Z-Wave JS started
  have no route yet; the card says how many. Long Range nodes talk to the controller directly and are drawn that way.
- Zigbee2MQTT: the network map makes the bridge query every router, which takes minutes and loads the mesh. The card never asks
  for it on its own; press **Scan network**. The map is kept in the browser until the next scan.
- All networks need an administrator account in Home Assistant.
- The before-and-after baseline (1.6) is kept in Home Assistant's system-wide frontend store, which needs Home Assistant 2025.12
  or later. On older versions the baseline block is not shown; the rest of the card works as before. Changes since yesterday and
  parent history are kept in the browser, like the 7-day link history.
- Batteries (1.6) come from each device's battery entity: a percentage sensor, or a battery-low binary sensor.

Tried it with other hardware? Please open a **Compatibility report** issue. Running Z-Wave JS or Zigbee2MQTT and the map looks
wrong? A **Network sample** issue helps most (see the README).
