import { expect, test } from '@playwright/test';
import { inCard, load, openMenu, settled } from './helpers';

// 1.5: the overview opens with counts. The switches became pull-downs in 1.9 (topbar19.spec.ts).

test('two networks say "Both", three say "All", each with its shape', async ({ page }) => {
  await load(page, {}, '&components=zha,matter,zwave_js');
  await settled(page);
  let menu = await openMenu(page, 'net');
  await expect(menu.locator('.g')).toHaveText(['Zigbee', 'Thread', 'Z-Wave', 'All']);
  await expect(menu.locator('svg.nshape')).toHaveCount(4);
  await load(page, {}, '&components=zha,matter');
  await settled(page);
  menu = await openMenu(page, 'net');
  await expect(menu.locator('.g').last()).toHaveText('Both');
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
