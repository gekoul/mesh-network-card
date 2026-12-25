import { expect, test, type Page } from '@playwright/test';
import { inCard, load, openMenu, settled } from './helpers';

// 1.1.1, changed in 1.4: Z-Wave and Zigbee2MQTT are drawn now; the anonymised sample stays, folded away, to report a
// map that looks wrong.

/** Opens the folded sample block, clicks a sample button and returns the file the card saves. */
async function download(page: Page, label: string) {
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.download) (window as any).saved = fetch(this.href).then((r) => r.text()).then((text) => ({ name: this.download, text }));
      else click.call(this);
    };
  });
  await openMenu(page, 'more');
  await inCard(page, 'details.sample-wrap').evaluate((d) => ((d as HTMLDetailsElement).open = true));
  await inCard(page, `.sample button:has-text("${label}")`).click();
  await page.waitForFunction(() => (window as any).saved, null, { timeout: 15000 });
  const { name, text } = await page.evaluate(() => (window as any).saved);
  return { name: name as string, json: JSON.parse(text) };
}

test('Z-Wave: the sample keeps routes and drops names and the home id', async ({ page }) => {
  const errors = await load(page, {}, '&components=zwave_js');
  await settled(page);
  const { name, json } = await download(page, 'Download Z-Wave sample');
  expect(errors).toEqual([]);
  expect(name).toMatch(/^mesh-sample-zwave-\d{4}-\d{2}-\d{2}\.json$/);
  expect(json).toMatchObject({ format: 'mesh-network-card/sample', format_version: 1, kind: 'zwave' });
  const text = JSON.stringify(json);
  expect(text).not.toMatch(/Group 0|Plug 02|4000000001|ws:\/\/zwave|zw-dev|room_/);
  const nodes = json.networks[0].nodes;
  expect(nodes.map((n: any) => n.node_id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 300]);
  expect(nodes.find((n: any) => n.node_id === 5).statistics.lwr).toMatchObject({ rssi: -61, repeaters: [2, 4] });
  expect(nodes[0].statistics).toBeNull();
  await expect(inCard(page, '.smp-state')).toContainText(name);
  await expect(inCard(page, '.smp-state a')).toHaveAttribute('href', /issues\/new\?template=network-sample\.yml$/);
});

test('Zigbee2MQTT: the sample is the network map with IEEE addresses replaced', async ({ page }) => {
  await load(page, {}, '&components=mqtt&states=binary_sensor.zigbee2mqtt_bridge_connection_state&z2mcache=0');
  await page.waitForSelector('mesh-network-card >> .banner.scan');
  await openMenu(page, 'more');
  await inCard(page, 'details.sample-wrap > summary').click();
  await expect(inCard(page, '.sample')).toContainText('scans the mesh');
  const { json } = await download(page, 'Download Zigbee2MQTT sample');
  expect(JSON.stringify(json)).not.toMatch(/0xf00d|Router \d|Sensor \d/);
  expect(json.networks[0].nodes[0].ieeeAddr).toBe('Z1');
  expect(json.networks[0].bridge).toEqual({ version: '2.6.0', coordinator: { type: 'EmberZNet' }, coordinator_meta: {} });
  expect(await page.evaluate(() => (window as any).calls)).toContain('call_service');
});

test('a failed collection says why', async ({ page }) => {
  await load(page, {}, '&components=zwave_js&samplefail=1');
  await settled(page);
  await openMenu(page, 'more');
  await inCard(page, 'details.sample-wrap > summary').click();
  await inCard(page, '.sample button').click();
  await expect(inCard(page, '.smp-state')).toHaveText('Could not collect the sample (Unauthorized).');
});

test('non-admins are told an administrator can do it; no button', async ({ page }) => {
  await load(page, {}, '&components=zwave_js&admin=0');
  await settled(page);
  await openMenu(page, 'more');
  await inCard(page, 'details.sample-wrap > summary').click();
  await expect(inCard(page, '.sample')).toHaveText('An administrator can download an anonymised sample of Z-Wave here to report a wrong map.');
  expect(await inCard(page, '.sample button').count()).toBe(0);
});

test('no sample offer for ZHA and Thread, or when notes are hidden', async ({ page }) => {
  await load(page, {}, '&components=zha,matter');
  await settled(page);
  await openMenu(page, 'more');
  expect(await inCard(page, 'details.sample-wrap').count()).toBe(0);
  await load(page, { hide: ['notes'] }, '&components=zha,zwave_js');
  await settled(page);
  await openMenu(page, 'more');
  expect(await inCard(page, 'details.sample-wrap').count()).toBe(0);
});
