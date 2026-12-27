import { expect, test } from '@playwright/test';
import { cardText, inCard, load, openMenu, settled } from './helpers';

// 1.1: the card finds its networks from the loaded integrations and explains what it cannot draw.

const calls = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).calls as string[]);
const netSwitch = (page: import('@playwright/test').Page) => inCard(page, '[data-menu="net"]');
const nets = async (page: import('@playwright/test').Page) => (await openMenu(page, 'net')).locator('.g');

test('no supported integration: an explanation, not an error', async ({ page }) => {
  const errors = await load(page, {}, '&components=light,sun');
  await settled(page);
  expect(errors).toEqual([]);
  await expect(inCard(page, '.emptystate h3')).toHaveText('No mesh network found');
  await expect(inCard(page, '.emptystate a.pill')).toHaveAttribute('href', /#requirements$/);
  expect(await inCard(page, '.banner.err').count()).toBe(0);
  expect(await calls(page)).not.toContain('zha/devices');
});

test('Z-Wave only: the card draws it (1.4)', async ({ page }) => {
  await load(page, {}, '&components=zwave_js');
  await settled(page);
  expect(await inCard(page, '.emptystate').count()).toBe(0);
  await expect(inCard(page, '.row').first()).toBeVisible();
});

test('non-admin with nothing to draw sees the empty state, not an admin error', async ({ page }) => {
  await load(page, {}, '&components=light&admin=0');
  await settled(page);
  await expect(inCard(page, '.emptystate')).toBeVisible();
  expect(await cardText(page)).not.toContain('administrator');
});

test('Thread without Matter is noted under the summary; Z-Wave gets a tab (1.4)', async ({ page }) => {
  await load(page, {}, '&components=zha,zwave_js,mqtt,otbr&states=binary_sensor.zigbee2mqtt_bridge_connection_state');
  await settled(page);
  const notes = inCard(page, '.notes');
  await expect(notes).toContainText('Matter integration is not');
  await expect(notes).not.toContainText('planned');
  await expect(await nets(page)).toHaveText(['Zigbee', 'Z-Wave', 'Both']);
});

test('hide: notes removes the notes line', async ({ page }) => {
  await load(page, { hide: ['notes'] }, '&components=zha,otbr');
  await settled(page);
  expect(await inCard(page, '.notes').count()).toBe(0);
});

test('a detected integration with no devices gets no tab, only a note', async ({ page }) => {
  await load(page, {}, '&empty=thread');
  await settled(page);
  await expect(inCard(page, '.notes')).toContainText('Thread is set up but has no devices yet.');
  expect(await netSwitch(page).count()).toBe(0);
  expect(await cardText(page)).toContain('Direct to coordinator');
});

test('a configured network with no devices still shows its error', async ({ page }) => {
  await load(page, { networks: ['zigbee', 'thread'], default_network: 'both' }, '&empty=thread');
  await settled(page);
  await page.waitForFunction(() => (window as any).el.shadowRoot.querySelector('.banner.err'));
  await expect(inCard(page, '.banner.err')).toHaveText('No Thread devices found.');
  await expect(await nets(page)).toHaveText(['Zigbee', 'Thread', 'Both']);
});

test('all detected integrations empty: the empty state lists them', async ({ page }) => {
  await load(page, {}, '&empty=zigbee,thread');
  await page.waitForFunction(() => (window as any).el.shadowRoot.querySelector('.emptystate'));
  await expect(inCard(page, '.emptystate li')).toHaveText(['Zigbee is set up but has no devices yet.', 'Thread is set up but has no devices yet.']);
});

test('an integration added while the card is open is picked up without a reload', async ({ page }) => {
  await load(page, {}, '&components=zha');
  await settled(page);
  expect(await netSwitch(page).count()).toBe(0);
  await page.evaluate(() => { const w = window as any; w.el.hass = { ...w.hass, config: { components: ['zha', 'matter'] } }; });
  await expect(await nets(page)).toHaveText(['Zigbee', 'Thread', 'Both']);
});

test('without a list of integrations every network is tried, as in 1.0', async ({ page }) => {
  await load(page, {}, '&nocomponents=1');
  await settled(page);
  await expect(await nets(page)).toHaveText(['Zigbee', 'Thread', 'Both']);
});

test('the editor says what it found', async ({ page }) => {
  await load(page, {}, '&components=zha,matter,zwave_js');
  const text = await page.evaluate(async () => {
    const ed = document.createElement('mesh-network-card-editor') as any;
    ed.hass = (window as any).hass;
    ed.setConfig({});
    document.body.appendChild(ed);
    await ed.updateComplete;
    return ed.shadowRoot.querySelector('p.found')?.textContent;
  });
  expect(text).toBe('Found: Zigbee, Thread, Z-Wave');
});
