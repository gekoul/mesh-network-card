import type { Page } from '@playwright/test';

/** Opens the harness with a card config; returns the page errors collected while it runs. */
export async function load(page: Page, cfg: Record<string, unknown> = {}, extra = '') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`/test/harness.html?cfg=${encodeURIComponent(JSON.stringify(cfg))}${extra}`);
  await page.waitForFunction(() => (window as any).configError || (window as any).el?.shadowRoot?.querySelector('ha-card'));
  return errors;
}
export const cardText = (page: Page) =>
  page.evaluate(() => ((window as any).el.shadowRoot.querySelector('ha-card') as HTMLElement).innerText);
