import { expect, test, type Page } from '@playwright/test';
import { inCard, load, settled } from './helpers';

// 1.1.1: networks the card does not draw yet offer an anonymised sample download for a GitHub issue.

/** Clicks a sample button and returns the file the card saves, read in the page from its blob URL. */
async function download(page: Page, label: string) {
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.download) (window as any).saved = fetch(this.href).then((r) => r.text()).then((text) => ({ name: this.download, text }));
      else click.call(this);
    };
  });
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
  expect(text).not.toMatch(/Secret|4000000001|ws:\/\/zwave|zw-dev/);
  const nodes = json.networks[0].nodes;
  expect(nodes.map((n: any) => n.node_id)).toEqual([1, 5, 7]);
  expect(nodes[2].statistics.lwr).toMatchObject({ rssi: -81, repeaters: [5] });
  expect(nodes[0].statistics).toBeNull();
  await expect(inCard(page, '.smp-state')).toContainText(name);
  await expect(inCard(page, '.smp-state a')).toHaveAttribute('href', /issues\/new\?template=network-sample\.yml$/);
});

test('Zigbee2MQTT: the sample is the network map with IEEE addresses replaced', async ({ page }) => {
  await load(page, {}, '&components=zha,mqtt&states=binary_sensor.zigbee2mqtt_bridge_connection_state');
  await settled(page);
  await expect(inCard(page, '.sample')).toContainText('scans the mesh');
  const { json } = await download(page, 'Download Zigbee2MQTT sample');
  expect(JSON.stringify(json)).not.toMatch(/Secret|0x00124b|0x001788/);
  expect(json.networks[0].nodes.map((n: any) => n.ieeeAddr)).toEqual(['Z1', 'Z2']);
  expect(json.networks[0].links[0]).toMatchObject({ source: { ieeeAddr: 'Z2' }, target: { ieeeAddr: 'Z1' }, linkquality: 170 });
  expect(json.networks[0].bridge).toEqual({ version: '2.6.0', coordinator: { type: 'EmberZNet' }, coordinator_meta: {} });
  expect(await page.evaluate(() => (window as any).calls)).toContain('call_service');
});

test('a failed collection says why', async ({ page }) => {
  await load(page, {}, '&components=zwave_js&samplefail=1');
  await settled(page);
  await inCard(page, '.sample button').click();
  await expect(inCard(page, '.smp-state')).toHaveText('Could not collect the sample (Unauthorized).');
});

test('non-admins are told an administrator can do it; no button', async ({ page }) => {
  await load(page, {}, '&components=zwave_js&admin=0');
  await settled(page);
  await expect(inCard(page, '.sample')).toHaveText('An administrator can download an anonymised sample here to help bring Z-Wave to this card.');
  expect(await inCard(page, '.sample button').count()).toBe(0);
});

test('no sample offer when networks are set by hand or notes are hidden', async ({ page }) => {
  await load(page, { networks: ['zigbee'] }, '&components=zha,zwave_js');
  await settled(page);
  expect(await inCard(page, '.sample').count()).toBe(0);
  await load(page, { hide: ['notes'] }, '&components=zha,zwave_js');
  await settled(page);
  expect(await inCard(page, '.sample').count()).toBe(0);
});
