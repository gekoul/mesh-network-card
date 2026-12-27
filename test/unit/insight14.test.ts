import { describe, expect, it, beforeEach } from 'vitest';
import { channelHint, overlaps, wifiChannels } from '../../src/channels';
import { HISTORY_KEY, linkHistory, recordHistory, resetHistoryCache } from '../../src/history';
import { matterTypes, transportOf, normaliseThread } from '../../src/adapters/thread';
import { normaliseConfig } from '../../src/config';
import { buildRegistries } from '../../src/registries';
import type { MeshGraph } from '../../src/model';
import { cfg, reg, threadRaw } from '../helpers';

describe('Wi-Fi overlap (1.4)', () => {
  it('knows which Zigbee channels a Wi-Fi channel covers', () => {
    expect([11, 12, 13, 14, 15].map((z) => overlaps(z, 1))).toEqual([true, true, true, true, false]);
    expect([15, 16, 19, 20].map((z) => overlaps(z, 6))).toEqual([false, true, true, false]);
    expect([12, 13, 16, 17].map((z) => overlaps(z, 3))).toEqual([false, true, true, false]);
    expect(overlaps(25, 11)).toBe(false);
    expect(overlaps(26, 13)).toBe(true); // 2480 vs 2472 MHz
    expect(overlaps(26, 11)).toBe(false);
  });

  it('names the overlapping Wi-Fi channels and suggests clear ones', () => {
    const h = channelHint(15, [{ ch: 3, from: 'ESPSomfy1 Wi-Fi channel' }, { ch: 6 }]);
    expect(h).toEqual({ channel: 15, overlap: [{ ch: 3, from: 'ESPSomfy1 Wi-Fi channel' }], clear: [20, 25, 26] });
    expect(channelHint(20, [{ ch: 1 }, { ch: 11 }])).toBeNull();
    expect(channelHint(undefined, [{ ch: 1 }])).toBeNull();
    expect(channelHint(15, [])).toBeNull();
  });

  it('reads Wi-Fi channels from config and from *wifi_channel sensors', () => {
    const states = {
      'sensor.espsomfy1_wi_fi_channel': { entity_id: '', state: '3', attributes: { friendly_name: 'ESPSomfy1 Wi-Fi channel' } },
      'sensor.plug_wifi_channel': { entity_id: '', state: 'unavailable', attributes: {} },
      'sensor.tv_channels': { entity_id: '', state: '6', attributes: {} },
    };
    expect(wifiChannels({ wifi_channels: [11] }, states)).toEqual([{ ch: 3, from: 'ESPSomfy1 Wi-Fi channel' }, { ch: 11 }]);
  });

  it('validates wifi_channels and zigbee.source in the config', () => {
    const r = normaliseConfig({ type: 'x', wifi_channels: [1, 6, 99] });
    expect(r.config.wifi_channels).toEqual([1, 6]);
    expect(r.warnings.join()).toMatch(/99/);
    expect(() => normaliseConfig({ type: 'x', zigbee: { source: 'deconz' } })).toThrow(/zigbee.source/);
    expect(normaliseConfig({ type: 'x', networks: ['zwave'] }).config.networks).toEqual(['zwave']);
    expect(normaliseConfig({ type: 'x' }).config.zwave).toMatchObject({ good_rssi: -75, weak_rssi: -88, min_rssi: -95 });
  });
});

describe('link-quality history (1.4)', () => {
  const store = new Map<string, string>();
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const g = (raw: number): MeshGraph => ({ protocol: 'zigbee', rootIds: [], nodes: new Map(), routes: [], childOf: new Map(), unknownNeighbours: 0, fetchedAt: new Date(), warnings: [],
    links: [{ a: 'x', b: 'y', raw, quality: 'good', views: [] }, { a: 'x', b: 'z', raw: -1, quality: 'unknown', views: [] }] });
  const day = 86_400_000, t0 = Date.UTC(2026, 11, 16, 12);
  beforeEach(() => { store.clear(); resetHistoryCache(); });

  it('keeps one daily average per link for seven days', () => {
    recordHistory(g(100), t0 - 3 * day, s);
    recordHistory(g(200), t0, s);
    recordHistory(g(100), t0 + 1000, s);
    expect(linkHistory('zigbee', 'y', 'x', t0, s)).toEqual([null, null, null, 100, null, null, 150]);
    expect(linkHistory('zigbee', 'x', 'z', t0, s).every((v) => v === null)).toBe(true);
    recordHistory(g(50), t0 + 6 * day, s);
    expect(linkHistory('zigbee', 'x', 'y', t0 + 6 * day, s)).toEqual([150, null, null, null, null, null, 50]);
    expect(JSON.parse(store.get(HISTORY_KEY)!).zigbee['x|y']).toHaveLength(2);
  });

  it('survives broken storage', () => {
    store.set(HISTORY_KEY, '{nope');
    expect(() => recordHistory(g(1), t0, s)).not.toThrow();
    expect(linkHistory('zigbee', 'x', 'y', t0, s)[6]).toBe(1);
  });
});

describe('Matter names and transports (1.4)', () => {
  it('names device types from every endpoint, leaving out the root node', () => {
    expect(matterTypes({ '0/29/0': [{ '0': 22, '1': 1 }], '1/29/0': [{ '0': 269, '1': 4 }], '2/29/0': [{ '0': 263, '1': 1 }] }))
      .toEqual(['Extended colour light', 'Occupancy sensor']);
    expect(matterTypes({})).toEqual([]);
  });

  it('tells Thread from Wi-Fi and Ethernet', () => {
    expect(transportOf({ available: true, attributes: {}, networkType: 'wifi' })).toBe('wifi');
    expect(transportOf({ available: true, attributes: { '0/55/0': 1 } })).toBe('ethernet');
    expect(transportOf({ available: true, attributes: { '0/53/0': 15 } })).toBe('thread');
    expect(transportOf(null)).toBe('unknown');
  });

  it('lists Wi-Fi and Ethernet Matter devices apart from the Thread mesh', () => {
    const raw = threadRaw();
    const wifi = { ...raw.devices[0], id: 'wifi-dev', name: 'Kitchen - Plug', name_by_user: null };
    raw.devices = [...raw.devices, wifi];
    raw.nodes['wifi-dev'] = { available: true, attributes: { '0/54/0': 'x', '1/29/0': [{ '0': 266 }] }, networkType: 'wifi' };
    const g = normaliseThread(raw, buildRegistries(reg.areas, reg.floors), cfg);
    expect(g.nodes.has('thread:wifi-dev')).toBe(false);
    expect(g.others).toEqual([expect.objectContaining({ id: 'thread:wifi-dev', label: 'Plug', transport: 'wifi', matterTypes: ['On/off plug'] })]);
  });
});
