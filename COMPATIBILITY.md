# Compatibility

The card reads what Home Assistant already knows: the ZHA integration's topology, and the Thread diagnostics that Matter devices
report through the Matter Server. How much it can show depends on the integration and on what the devices report.

| Network | Integration | Topology source | Status |
| --- | --- | --- | --- |
| Zigbee | ZHA | coordinator route table, neighbour tables | Supported since v1.0; tested on a 66-device network (ZBT-2) |
| Zigbee | Zigbee2MQTT | network map with routes | Planned. Detected since v1.1; anonymised sample download since v1.1.1 |
| Thread | Matter (Matter Server app) + OpenThread Border Router app | each node's Thread Network Diagnostics: neighbour and route tables | Supported since v1.0; tested on 17 nodes, one border router |
| Thread | Devices commissioned to Apple or Google only | not visible to Home Assistant | Not supported |
| Z-Wave | Z-Wave JS | each node's last working route and the one before it (repeaters, RSSI, link speed) | Planned. Detected since v1.1; anonymised sample download since v1.1.1 |

Notes:

- Thread devices that do not report their route table fall back to the strongest neighbour link; the card marks those links as
  inferred.
- The Thread attributes are the Matter Server's cached values, so some can be stale. A partition warning is shown as *possible*,
  not certain.
- Both networks need an administrator account in Home Assistant.

Tried it with other hardware? Please open a **Compatibility report** issue. Running Z-Wave JS or Zigbee2MQTT? A
**Network sample** issue helps most (see the README).
