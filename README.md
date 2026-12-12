# Mesh Network Card

**Status: in development, not ready to install.** The first release (v1.0) is planned with ZHA and Thread; Zigbee2MQTT follows in v1.1.

<img src="images/dark-both-dual-ring.png" alt="Both mode in a dark theme: Zigbee routers on the outer ring, Thread routers on the inner ring, one router selected with its route, backups and end devices" width="720">

A Home Assistant dashboard card that shows your **Zigbee** (ZHA) and **Thread** (Matter) mesh networks in one place:

- **Tree** and **circle** views, by floor and area.
- Each router's real uplink: from the coordinator's route table on Zigbee and from each node's own route table on Thread. Inferred links are marked.
- Link quality on one colour scale, with the raw LQI and RSSI always shown.
- Backup links, end devices per parent, offline devices, devices without a parent.
- Weak-link and floor filters, and route tracing: select a node to see its path to the coordinator or border router.
- A warning when Thread routers report different partitions.
- **Both** mode: Zigbee on the outer ring, Thread on the inner, on the same floor sectors.
- Follows your theme, light and dark. English and Greek.

## Screenshots

*Design mockups, drawn from a fictional house: made-up rooms, devices and mesh. The released card will look close to this, not identical.*

| Dark theme · Both mode, a router selected | Light theme · Zigbee tree |
| --- | --- |
| <img src="images/dark-both-dual-ring.png" alt="Dark theme, Both mode dual ring with a router selected" width="420"> | <img src="images/light-zigbee-tree.png" alt="Light theme, Zigbee tree with end devices under each router and uplink quality on the right" width="420"> |

On a phone (390 px):

| Tree, a device selected | Thread circle | Filters |
| --- | --- | --- |
| <img src="images/phone-tree-light.png" alt="Phone, light theme: Zigbee tree with an offline smoke sensor selected and its route in a bottom sheet" width="230"> | <img src="images/phone-circle-dark.png" alt="Phone, dark theme: Thread circle by floor" width="230"> | <img src="images/phone-filters-light.png" alt="Phone, light theme: filter sheet with floor and weak-link filters" width="230"> |

## Requirements

- Home Assistant 2026.10 or later.
- An **administrator** account: Home Assistant only gives the Zigbee topology and the Thread diagnostics to administrators.
- Zigbee: the ZHA integration. Thread: the Matter integration with the Matter Server app, plus the OpenThread Border Router app for the border router.

## Installation

Not yet. Once released: HACS → custom repository `gekoul/mesh-network-card`, category **Dashboard**.

## Configuration (planned)

```yaml
type: custom:mesh-network-card
networks: [zigbee, thread]    # default: those detected
default_view: circle          # tree | circle
default_network: both         # zigbee | thread | both
```

The full option list comes with v1.0.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
