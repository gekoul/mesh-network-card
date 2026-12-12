# Changelog

## Unreleased
- Data layer: normalised mesh model; ZHA and Thread (Matter) adapters with typed errors, timeouts and a 6-request limit for Thread; shared topology (parents, hops, children, backups, orphans, hidden routers, stats). Thread uplinks come from the routers' route tables inside the border router's partition, otherwise inferred; a possible partition split is reported. Parity tests against the private 3.0.0 Zigbee and 1.0.1 Thread cards on the fixtures.
- Repository scaffold: build, tests, CI, release workflow, sanitised fixtures of a 66-device ZHA and 17-node Thread network.
