import { describe, expect, it } from 'vitest';
import { anonymiseZ2m, anonymiseZwave, sampleFileName, zwaveNodeId } from '../../src/sample';

// Synthetic data in the shapes Home Assistant's zwave_js API and Zigbee2MQTT's network map use.
const ctx = {
  devices: [
    { id: 'dev-ctrl', identifiers: [['zwave_js', '3245146787-1']], config_entries: ['e1'], area_id: null, manufacturer: 'Zooz', model: 'ZST39' },
    { id: 'dev-plug', identifiers: [['zwave_js', '3245146787-5']], config_entries: ['e1'], area_id: 'kitchen', manufacturer: 'Zooz', model: 'ZEN04', name_by_user: 'Coffee machine' },
    { id: 'dev-plug-ep', identifiers: [['zwave_js', '3245146787-5-1']], config_entries: ['e1'], area_id: 'kitchen' },
    { id: 'dev-lock', identifiers: [['zwave_js', '3245146787-7']], config_entries: ['e1'], area_id: 'hall', manufacturer: 'Yale', model: 'YRD256' },
    { id: 'dev-lr', identifiers: [['zwave_js', '3245146787-257']], config_entries: ['e1'], area_id: 'garden', manufacturer: 'Zooz', model: 'ZSE70' },
    { id: 'dev-zha', identifiers: [['zha', '00:11']], config_entries: ['e2'], area_id: 'kitchen' },
  ],
  areas: {
    kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'ground' },
    hall: { area_id: 'hall', name: 'Hall', floor_id: 'ground' },
    garden: { area_id: 'garden', name: 'Garden', floor_id: null },
  },
  floors: { ground: { floor_id: 'ground', name: 'Ground floor', level: 0 } },
};

const status = {
  client: { ws_server_url: 'ws://core-zwave-js:3000', state: 'connected', driver_version: '15.0.0', server_version: '3.0.0' },
  controller: {
    home_id: 3245146787, sdk_version: '7.22.1', type: 1, own_node_id: 1, is_suc: true, supports_long_range: true, rf_region: 1,
    nodes: [
      { node_id: 1, is_controller_node: true, status: 4, ready: true, is_routing: true },
      { node_id: 5, is_controller_node: false, status: 4, ready: true, is_routing: true, is_secure: false },
      { node_id: 7, is_controller_node: false, status: 1, ready: true, is_routing: false, is_secure: true, highest_security_class: 2 },
      { node_id: 257, is_controller_node: false, status: 4, ready: true, is_routing: false },
    ],
  },
};

describe('zwaveNodeId', () => {
  it('reads the node id from the device identifier and skips endpoints and other integrations', () => {
    expect(zwaveNodeId(ctx.devices[1])).toBe(5);
    expect(zwaveNodeId(ctx.devices[2])).toBeNull();
    expect(zwaveNodeId(ctx.devices[5])).toBeNull();
    expect(zwaveNodeId({ id: 'p', identifiers: [['zwave_js', 'provision_ABC']] })).toBeNull();
  });
});

describe('anonymiseZwave', () => {
  const [net] = anonymiseZwave([{
    entry_id: 'e1', status,
    controllerStats: { messages_tx: 10, nak: 0, secret: 'x' },
    nodeStats: {
      5: { commands_tx: 100, rssi: -60, rtt: 30, lwr: { protocol_data_rate: 3, rssi: -60, repeater_rssi: [], repeaters: [], route_failed_between: null }, nlwr: null },
      7: { commands_tx: 20, rssi: -80, lwr: { protocol_data_rate: 2, rssi: -82, repeater_rssi: [-70], repeaters: ['dev-plug'], route_failed_between: ['dev-plug', 'dev-gone'] } },
      257: null,
    },
  }], ctx) as any[];
  const text = JSON.stringify(net);

  it('drops the home id, names, areas and the server address', () => {
    expect(text).not.toMatch(/3245146787|Kitchen|Hall|Garden|Ground floor|Coffee|core-zwave-js|kitchen|secret/);
    expect(net.controller).not.toHaveProperty('home_id');
    expect(net.client).toEqual({ driver_version: '15.0.0', server_version: '3.0.0' });
  });

  it('keeps routes, with repeaters as node ids and unknown devices as pseudonyms', () => {
    const lock = net.nodes.find((n: any) => n.node_id === 7);
    expect(lock.statistics.lwr).toEqual({ protocol_data_rate: 2, rssi: -82, repeater_rssi: [-70], repeaters: [5], route_failed_between: [5, 'D1'] });
    expect(lock.device).toEqual({ manufacturer: 'Yale', model: 'YRD256', firmware: null, area: 'A2', floor: 'F1', floor_level: 0 });
  });

  it('marks Long Range nodes and nodes that sent no statistics', () => {
    const lr = net.nodes.find((n: any) => n.node_id === 257);
    expect(lr.long_range).toBe(true);
    expect(lr.statistics).toBeNull();
    expect(lr.device.floor).toBeNull();
    expect(net.nodes.find((n: any) => n.node_id === 5).long_range).toBe(false);
  });

  it('keeps only the known controller statistics', () => {
    expect(net.controller_statistics).toEqual({ messages_tx: 10, nak: 0 });
  });
});

describe('anonymiseZ2m', () => {
  const now = Date.UTC(2026, 11, 13, 12);
  const map = {
    data: {
      type: 'raw', routes: true,
      value: {
        nodes: [
          { ieeeAddr: '0x00124b0012345678', friendlyName: 'Coordinator', type: 'Coordinator', networkAddress: 0 },
          { ieeeAddr: '0x0017880100abcdef', friendlyName: 'Living room lamp', type: 'Router', networkAddress: 4660, manufacturerName: 'Signify', modelID: 'LCT015',
            definition: { model: '9290012573A', vendor: 'Philips', description: 'Hue white and color', exposes: [] }, lastSeen: now - 60000 },
        ],
        links: [{
          source: { ieeeAddr: '0x0017880100abcdef', networkAddress: 4660 }, target: { ieeeAddr: '0x00124b0012345678', networkAddress: 0 },
          linkquality: 180, lqi: 180, depth: 1, relationship: 0, routes: [{ destinationAddress: 0, status: 'ACTIVE', nextHop: 0, extra: 1 }],
        }],
      },
    },
    status: 'ok',
  };
  const info = { version: '2.6.0', coordinator: { ieee_address: '0x00124b0012345678', type: 'EmberZNet', meta: { revision: '7.4.4' } }, config: { advanced: { network_key: [1, 2, 3] } } };
  const out = anonymiseZ2m(map, info, now) as any;
  const text = JSON.stringify(out);

  it('replaces IEEE addresses consistently and drops names and the network key', () => {
    expect(text).not.toMatch(/0x00124b|0x001788|Living room|network_key/);
    expect(out.links[0].source.ieeeAddr).toBe(out.nodes[1].ieeeAddr);
    expect(out.links[0].target.ieeeAddr).toBe('Z1');
  });

  it('keeps types, models, link quality and routes', () => {
    expect(out.nodes[1]).toEqual({ ieeeAddr: 'Z2', type: 'Router', networkAddress: 4660, manufacturerName: 'Signify', modelID: 'LCT015',
      definition: { model: '9290012573A', vendor: 'Philips' }, last_seen_s: 60 });
    expect(out.links[0]).toMatchObject({ linkquality: 180, depth: 1, routes: [{ destinationAddress: 0, status: 'ACTIVE', nextHop: 0 }] });
    expect(out.bridge).toEqual({ version: '2.6.0', coordinator: { type: 'EmberZNet' }, coordinator_meta: { revision: '7.4.4' } });
  });
});

it('names the file by kind and date', () => {
  expect(sampleFileName('zwave', new Date(Date.UTC(2026, 11, 13)))).toBe('mesh-sample-zwave-2026-12-13.json');
});
