import type { Page } from '@playwright/test';

/** Opens the harness with a card config; returns the page errors collected while it runs. */
export async function load(page: Page, cfg: Record<string, unknown> = {}, extra = '') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/test/harness.html?cfg=${encodeURIComponent(JSON.stringify(cfg))}${extra}`);
  await page.waitForFunction(() => (window as any).configError || (window as any).el?.shadowRoot?.querySelector('ha-card'));
  return errors;
}

/** Waits until no network is loading any more. */
export async function settled(page: Page) {
  await page.waitForFunction(() => {
    const r = (window as any).el?.shadowRoot;
    return r && !r.querySelector('.banner.muted, .sumnet .loading') && r.querySelector('.row, svg.circle .node, svg.web .node, svg.columns .node, svg.rooms .node, .banner.err, .emptystate, ha-card.compact .cline, .sumrow, .sumhead.ok');
  });
}

export const cardText = (page: Page) =>
  page.evaluate(() => ((window as any).el.shadowRoot.querySelector('ha-card') as HTMLElement).innerText);

/** Locator inside the card (Playwright CSS locators pierce the shadow root). */
export const inCard = (page: Page, sel: string) => page.locator(`mesh-network-card ${sel}`);

// 1.9: the top bar. Pull-downs on wide cards, sheets and bottom tabs on a phone.
export type Menu = 'net' | 'view' | 'show' | 'more' | 'details';

/** Opens a pull-down (or its sheet on a phone) unless it is open; returns it. */
export async function openMenu(page: Page, id: Menu) {
  const menu = inCard(page, `[data-for="${id}"]`);
  if (!(await menu.count())) await inCard(page, `[data-menu="${id}"]`).click();
  await menu.waitFor();
  return menu;
}

/** A row of a pull-down or sheet, by its label. */
export const menuRow = (page: Page, label: string | RegExp) =>
  inCard(page, '[data-for] .mr').filter({ has: page.locator('.g', { hasText: typeof label === 'string' ? new RegExp(`^\\s*${label}\\s*$`) : label }) });

export async function pick(page: Page, menu: Menu, label: string | RegExp) {
  await openMenu(page, menu);
  await menuRow(page, label).click();
}

export async function closeMenu(page: Page) {
  if (await inCard(page, '[data-for]').count()) await page.keyboard.press('Escape');
}
