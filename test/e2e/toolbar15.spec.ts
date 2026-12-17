import { expect, test } from '@playwright/test';
import { inCard, load, settled } from './helpers';

// 1.5: the network switch and the view switch are labelled groups that look different; the overview opens with counts.

test('network and view switches are separate, labelled groups', async ({ page }) => {
  await load(page, {}, '&components=zha,matter,zwave_js');
  await settled(page);
  await expect(inCard(page, '.grp .cap')).toHaveText(['Network', 'View']);
  await expect(inCard(page, '.seg.net button')).toHaveText(['Zigbee', 'Thread', 'Z-Wave', 'All']);
  await expect(inCard(page, '.seg.vw button')).toHaveText(['Tree', 'Circle', 'Areas']);
  expect(await inCard(page, '.seg.net button svg.nshape').count()).toBe(4);
  expect(await inCard(page, '.vsep').count()).toBe(1);
  const style = (sel: string) => inCard(page, sel).evaluate((e) => getComputedStyle(e).borderRadius);
  expect(await style('.seg.net')).not.toBe(await style('.seg.vw'));
});

test('two networks keep "Both"; hidden switches drop their label and the divider', async ({ page }) => {
  await load(page, {}, '&components=zha,matter');
  await settled(page);
  await expect(inCard(page, '.seg.net button').last()).toHaveText('Both');
  await load(page, { hide: ['view_switch'] }, '&components=zha,matter');
  await settled(page);
  await expect(inCard(page, '.grp .cap')).toHaveText(['Network']);
  expect(await inCard(page, '.vsep').count()).toBe(0);
});

test('the overview opens each network with routers, end devices, weak and offline', async ({ page }) => {
  await load(page, {}, '&components=zha,matter,zwave_js');
  await settled(page);
  const z = inCard(page, '.side .info.overview > section').nth(2);
  await expect(z.locator('h4')).toHaveText('Z-Wave');
  await expect(z.locator('.stats b')).toHaveText(['4', '4', '3', '1']);
  await expect(z.locator('.stats span')).toHaveText(['routers', 'end devices', 'weak', 'offline']);
  await expect(z.locator('.stats .warnv')).toHaveCount(1);
  await expect(z.locator('.stats .badv')).toHaveCount(1);
});

test('circle with all three networks: a ring each, Z-Wave innermost (1.5.1)', async ({ page }) => {
  await load(page, { default_network: 'all', default_view: 'circle' }, '&components=zha,matter,zwave_js');
  await settled(page);
  expect(await inCard(page, 'svg.circle circle.guide').count()).toBe(3);
  const r = await inCard(page, 'svg.circle').evaluate((svg) => {
    const g = [...svg.querySelectorAll('circle.guide')].map((c) => Number(c.getAttribute('r')));
    const cx = Number(svg.querySelector('circle.guide')!.getAttribute('cx')), cy = Number(svg.querySelector('circle.guide')!.getAttribute('cy'));
    const sq = [...svg.querySelectorAll('.node rect.shape')].map((n) => {
      const b = (n as SVGGraphicsElement).getBBox();
      return Math.hypot(b.x + b.width / 2 - cx, b.y + b.height / 2 - cy);
    });
    return { g, sq };
  });
  expect(r.sq.length).toBeGreaterThan(2);
  for (const d of r.sq) expect(Math.abs(d - Math.min(...r.g))).toBeLessThan(2);
});
