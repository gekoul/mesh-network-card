import { expect, test } from '@playwright/test';
import { cardText, inCard, load, settled } from './helpers';

// 1.4: Z-Wave and Zigbee2MQTT drawn, the Wi-Fi overlap hint and the 7-day link history.

const row = (page: import('@playwright/test').Page, id: string) => inCard(page, `.row[data-id="${id}"]`);
const lastAction = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).lastAction);

test('Z-Wave: tree from the last working routes, signal in dBm', async ({ page }) => {
  const errors = await load(page, {}, '&components=zwave_js');
  await settled(page);
  expect(errors).toEqual([]);
  await expect(row(page, 'zwave:1')).toContainText('Controller');
  await expect(row(page, 'zwave:4')).toHaveAttribute('aria-level', '3');
  await expect(row(page, 'zwave:2').locator('.num.lqi')).toHaveText('-58');
  await expect(inCard(page, '.side')).toContainText('Direct to controller');
  await row(page, 'zwave:3').click();
  const info = inCard(page, '.info.node');
  await expect(info).toContainText('-82 dBm');
  await expect(info).toContainText('Route before');
  await expect(info).toContainText('100 kbit/s');
  await inCard(page, '.chip:has-text("Motion 07")').click();
  await expect(info).toContainText('The last route failed between Dimmer 03 and Motion 07.');
  await inCard(page, '.chip:has-text("Lock 300")').click();
  await expect(info).toContainText('Long Range');
});

test('Z-Wave: offline and missing statistics are said, and Siren 06 is not reachable', async ({ page }) => {
  await load(page, {}, '&components=zwave_js');
  await settled(page);
  const text = await cardText(page);
  expect(text).toContain('1 Z-Wave node has no route statistics yet');
  await expect(inCard(page, '.side .stats b').last()).toHaveText('1');
  await expect(inCard(page, '.side')).toContainText('Routers not reachable (1)');
});

test('Z-Wave: rebuild routes asks first, then starts; a node rebuild confirms too', async ({ page }) => {
  await load(page, {}, '&components=zwave_js');
  await settled(page);
  const btn = inCard(page, '.tb button.pill:has-text("Rebuild routes")');
  await btn.click();
  await expect(inCard(page, '.tb button.pill.on')).toHaveText('Rebuild all routes? Tap again');
  expect(await lastAction(page)).toBeUndefined();
  await inCard(page, '.tb button.pill.on').click();
  await expect.poll(() => lastAction(page)).toMatchObject({ type: 'zwave_js/begin_rebuilding_routes', entry_id: 'zw1' });
  await row(page, 'zwave:4').click();
  await inCard(page, '.acts button:has-text("Rebuild routes")').click();
  await expect(inCard(page, '.confirm')).toContainText('Rebuild routes for Switch 04?');
  await inCard(page, '.confirm button:has-text("Confirm")').click();
  await expect.poll(() => lastAction(page)).toMatchObject({ type: 'zwave_js/rebuild_node_routes', device_id: 'zw-dev-4' });
  await expect(inCard(page, '.info .smp-state')).toHaveText('Routes rebuilt.');
});

test('Z-Wave: square nodes in the circle view', async ({ page }) => {
  await load(page, { default_view: 'circle' }, '&components=zwave_js');
  await settled(page);
  // Routers and the controller are drawn as nodes; end devices as dots around them.
  expect(await inCard(page, 'svg.circle .node rect.shape').count()).toBeGreaterThan(2);
  expect(await inCard(page, 'svg.circle .node circle.shape, svg.circle .node path.shape').count()).toBe(0);
});

test('Zigbee2MQTT: no map until a scan; the scan draws the mesh and is kept for next time', async ({ page }) => {
  const errors = await load(page, {}, '&components=mqtt&states=binary_sensor.zigbee2mqtt_bridge_connection_state');
  await page.waitForSelector('mesh-network-card >> .banner.scan');
  expect(await page.evaluate(() => (window as any).calls)).not.toContain('call_service');
  await inCard(page, '.banner.scan button').click();
  await settled(page);
  expect(await inCard(page, '.row').count()).toBeGreaterThan(30);
  expect(await lastAction(page)).toMatchObject({ domain: 'mqtt', service: 'publish', service_data: { topic: 'zigbee2mqtt/bridge/request/networkmap' } });
  await expect(inCard(page, '.tb button.pill:has-text("Scan network")')).toBeVisible();
  await inCard(page, '.view').click({ position: { x: 5, y: 5 } });
  await expect(inCard(page, '.info.overview')).toContainText('Zigbee2MQTT');
  await expect(inCard(page, '.info.overview')).toContainText('20');
  expect(errors).toEqual([]);

  await load(page, {}, '&components=mqtt&states=binary_sensor.zigbee2mqtt_bridge_connection_state&z2mcache=1');
  await settled(page);
  expect(await inCard(page, '.row').count()).toBeGreaterThan(30);
  expect(await page.evaluate(() => (window as any).calls)).not.toContain('call_service');
});

test('Zigbee2MQTT: the scan button counts down while the bridge works', async ({ page }) => {
  await load(page, {}, '&components=mqtt&states=binary_sensor.zigbee2mqtt_bridge_connection_state&z2mdelay=3000');
  await page.waitForSelector('mesh-network-card >> .banner.scan');
  await inCard(page, '.banner.scan button').click();
  await expect(inCard(page, '.tb button.pill:has-text("Scanning")')).toBeVisible();
  await settled(page);
  await expect(inCard(page, '.tb button.pill:has-text("Scan network")')).toBeEnabled();
});

test('Z-Wave: the colour strip has its dBm scale', async ({ page }) => {
  await load(page, {}, '&components=zwave_js&w=800');
  await settled(page);
  await expect(inCard(page, '.legend')).toContainText('good ≥ -75 dBm');
});

test('Wi-Fi overlap: the Zigbee channel against a Wi-Fi channel sensor, with clear channels', async ({ page }) => {
  await load(page, {}, '&components=zha&wifi=3&zchannel=15');
  await settled(page);
  await expect(inCard(page, '.side .ch-note')).toHaveText('Zigbee channel 15 overlaps Wi-Fi channel 3 (ESPSomfy1 Wi-Fi channel). Channels clear of your Wi-Fi: 20, 25, 26.');
  await load(page, {}, '&components=zha&wifi=11&zchannel=15');
  await settled(page);
  expect(await inCard(page, '.ch-note').count()).toBe(0);
  await load(page, { wifi_channels: [1] }, '&components=zha&zchannel=11');
  await settled(page);
  await expect(inCard(page, '.side .ch-note')).toContainText('Zigbee channel 11 overlaps Wi-Fi channel 1.');
});

test('link history: a 7-day sparkline under the uplink once there are two days', async ({ page }) => {
  await page.addInitScript(() => {
    const day = Math.floor(Date.now() / 86_400_000);
    localStorage.setItem('mesh-network-card:history:v1', JSON.stringify({ zwave: { 'zwave:2|zwave:4': [[day - 5, 50, 3], [day - 2, 44, 2]] } }));
  });
  await load(page, {}, '&components=zwave_js&keephistory=1');
  await settled(page);
  await row(page, 'zwave:4').click();
  const h = inCard(page, '.info.node .kv.hist');
  await expect(h).toContainText('Last 7 days');
  await expect(h.locator('svg.spark path')).toHaveCount(1);
  await expect(h.locator('svg.spark')).toHaveAttribute('aria-label', 'Daily average, -60 dBm to -70 dBm, over 7 days');
  await expect(h.locator('b')).toHaveText('▼ 10 dB');
  await row(page, 'zwave:2').click();
  expect(await inCard(page, '.info.node .kv.hist').count()).toBe(0);
});

test('Thread: stale partition reports are counted in the overview, with no split warning (1.4.1)', async ({ page }) => {
  await load(page, { default_network: 'thread' });
  await settled(page);
  expect(await cardText(page)).not.toContain('may be split');
  await expect(inCard(page, '.info.overview')).toContainText('Old partition reports');
  await expect(inCard(page, '.info.overview .kv[title]').filter({ hasText: 'Old partition reports' }).locator('b')).toHaveText('8');
});
