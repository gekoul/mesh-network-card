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
    return r && !r.querySelector('.banner.muted, .sumnet .loading') && r.querySelector('.row, svg.circle .node, .banner.err, .emptystate, .tile, ha-card.compact .cline, .sumrow, .sumhead.ok');
  });
}

export const cardText = (page: Page) =>
  page.evaluate(() => ((window as any).el.shadowRoot.querySelector('ha-card') as HTMLElement).innerText);

/** Locator inside the card (Playwright CSS locators pierce the shadow root). */
export const inCard = (page: Page, sel: string) => page.locator(`mesh-network-card ${sel}`);
