// 1.12: language packs. English is in the card; every other language is a file next to it that the browser fetches when needed.
import { expect, test, type Page } from '@playwright/test';
import { cardText, inCard, load, settled } from './helpers';

/** The language files the page asked for. */
function packs(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => { const m = /mesh-network-card-(\w+)\.json\?v=(\d+\.\d+\.\d+)/.exec(r.url()); if (m) seen.push(m[1]); });
  return seen;
}
const legend = (page: Page) => inCard(page, '.topbar .lgbtn');
const wide = '&w=1280&h=800';
const setHass = (page: Page, language: string) => page.evaluate((l) => { const el = (window as any).el; el.hass = { ...el.hass, language: l, locale: { ...el.hass.locale, language: l } }; }, language);

test('only the language in use is fetched, once, also with two cards', async ({ page }) => {
  const seen = packs(page);
  const errors = await load(page, {}, wide + '&lang=fr');
  await page.evaluate(() => { const a = (window as any).el, b = document.createElement('mesh-network-card') as any; b.setConfig({ type: 'x' }); b.hass = a.hass; a.parentElement.append(b); });
  await settled(page);
  await expect(legend(page)).toHaveCount(2);
  await expect(legend(page).first()).toContainText('Légende');
  await expect(legend(page).last()).toContainText('Légende');
  expect(seen).toEqual(['fr']);
  expect(errors).toEqual([]);
});

test('English needs no file', async ({ page }) => {
  const seen = packs(page);
  await load(page, {}, wide + '&lang=en-GB');
  await settled(page);
  await expect(legend(page)).toContainText('Legend');
  expect(seen).toEqual([]);
});

test('a missing file: the card works in English', async ({ page }) => {
  await page.route('**/mesh-network-card-de.json*', (r) => r.fulfill({ status: 404, body: 'not found' }));
  const seen = packs(page);
  const errors = await load(page, {}, wide + '&lang=de');
  await settled(page);
  await expect(legend(page)).toContainText('Legend');
  expect(await cardText(page)).not.toMatch(/undefined|Legende/);
  await setHass(page, 'de');
  await page.waitForTimeout(200);
  expect(seen).toEqual(['de']);
  expect(errors).toEqual([]);
});

test('a slow file: English after a second, then the language', async ({ page }) => {
  let go = () => {};
  const gate = new Promise<void>((r) => (go = r));
  await page.route('**/mesh-network-card-it.json*', async (r) => { await gate; await r.continue(); });
  await load(page, {}, wide + '&lang=it');
  await expect(inCard(page, 'ha-card[aria-busy]')).toHaveCount(1);
  await expect(inCard(page, '.topbar')).toHaveCount(0);
  await expect(legend(page)).toContainText('Legend');
  go();
  await expect(legend(page)).toContainText('Legenda');
});

test('the card never starts in English when the file is there', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).texts = [];
    const tick = () => { const b = (window as any).el?.shadowRoot?.querySelector('.topbar .lgbtn')?.textContent.trim(); if (b && !(window as any).texts.includes(b)) (window as any).texts.push(b); requestAnimationFrame(tick); };
    tick();
  });
  await load(page, {}, wide + '&lang=sv');
  await settled(page);
  expect(await page.evaluate(() => (window as any).texts)).toEqual(['Förklaring']);
});

test('changing the profile language changes the card in place', async ({ page }) => {
  await load(page, {}, wide + '&lang=nl');
  await settled(page);
  await expect(legend(page)).toContainText('Legenda');
  await setHass(page, 'es');
  await expect(legend(page)).toContainText('Leyenda');
  await setHass(page, 'en');
  await expect(legend(page)).toContainText('Legend');
});

test("the card's own language wins over the profile, and the system language helps an unknown one", async ({ page }) => {
  await load(page, { language: 'pt' }, wide + '&lang=de');
  await settled(page);
  await expect(legend(page)).toContainText('Legenda');
  await load(page, {}, wide + '&lang=fi&syslang=el');
  await settled(page);
  await expect(legend(page)).toContainText('Υπόμνημα');
});

for (const lang of ['en', 'cs', 'de', 'el', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'sv'])
  test(`the counts in the side panel are not cut off: ${lang}`, async ({ page }) => {
    await load(page, { default_network: 'zigbee' }, wide + `&lang=${lang}`);
    await settled(page);
    const cut = await inCard(page, '.info .stats span').evaluateAll((e) => e.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent!.trim()));
    expect(await inCard(page, '.info .stats span').count()).toBeGreaterThan(3);
    expect(cut).toEqual([]);
  });
