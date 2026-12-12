// Gallery (spec §11): every view × network × theme × width, plus a contact sheet, in test/out/gallery/.
// Frosted Glass themes are read from .local/themes/ (git-ignored; MIT theme by wessamlauf, not redistributed here):
//   .local/themes/Frosted Glass.yaml, Frosted Glass Light.yaml and the two background JPEGs from that theme's repo.
// Usage: npm run build && node scripts/gallery.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = 'test/out/gallery';
const PORT = 8792;
mkdirSync(OUT, { recursive: true });

/** Flat `key: value` lines of one theme block; block scalars (card-mod CSS) are skipped. */
function themeVars(file, pick) {
  const vars = {};
  const stack = [];
  let skipIndent = -1;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    if (skipIndent >= 0) { if (indent > skipIndent) continue; skipIndent = -1; }
    const m = line.trim().match(/^([A-Za-z0-9 _-]+):\s*(.*)$/);
    if (!m) continue;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    let [, key, value] = m;
    if (/^[|>]/.test(value)) { skipIndent = indent; continue; }
    if (value === '') { stack.push({ indent, key }); continue; }
    value = value.replace(/\s+#.*$/, '').trim().replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1');
    if (pick(stack.map((s) => s.key))) vars[key] = value;
  }
  return vars;
}

const T = '.local/themes';
const themes = {};
if (existsSync(`${T}/Frosted Glass.yaml`)) {
  themes.fg = themeVars(`${T}/Frosted Glass.yaml`, (p) => p.join('/') === 'Frosted Glass/modes/dark');
  themes.fgl = themeVars(`${T}/Frosted Glass Light.yaml`, (p) => ['Frosted Glass Light', 'Frosted Glass Light/modes/light'].includes(p.join('/')));
  for (const [k, m] of [['fg', 'dark'], ['fgl', 'light']]) {
    const bg = `${T}/frosted-glass-${m}-background.jpg`;
    if (existsSync(bg)) themes[k]['background-image'] = `center / cover no-repeat fixed url('/${bg}')`;
    writeFileSync(`${T}/${k}.json`, JSON.stringify(themes[k], null, 1));
  }
} else console.warn('No Frosted Glass themes in .local/themes; gallery uses the HA default themes only.');

const THEMES = [...(themes.fg ? ['fg', 'fgl'] : []), 'ha-dark', 'ha-light'];
const NAMES = { fg: 'Frosted Glass (dark)', fgl: 'Frosted Glass Light', 'ha-dark': 'HA default dark', 'ha-light': 'HA default light' };
const WIDTHS = [[1280, 900, 'desktop'], [390, 780, 'phone']];
const shots = [];
for (const theme of THEMES)
  for (const [w, h, wn] of WIDTHS) {
    for (const net of ['zigbee', 'thread', 'both'])
      for (const view of ['tree', 'circle']) shots.push({ theme, w, h, wn, net, view, pin: false });
    shots.push({ theme, w, h, wn, net: 'zigbee', view: 'tree', pin: true });
  }

const server = spawn(process.execPath, ['test/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const browser = await chromium.launch();
const errors = [];
try {
  for (const s of shots) {
    const page = await browser.newPage({ viewport: { width: s.w + 32, height: s.h + 32 } });
    page.on('pageerror', (e) => errors.push(`${s.theme}/${s.net}/${s.view}/${s.wn}: ${e}`));
    const cfg = { default_network: s.net, default_view: s.view };
    await page.goto(`http://localhost:${PORT}/test/harness.html?cfg=${encodeURIComponent(JSON.stringify(cfg))}&theme=${s.theme}&w=${s.w}&h=${s.h}`);
    await page.waitForFunction(() => { const r = window.el?.shadowRoot; return r && !r.querySelector('.banner.muted') && r.querySelector('.row, svg.circle .node'); });
    if (s.pin) await page.locator('mesh-network-card .tree .row').nth(3).click();
    await page.mouse.move(1, 1);
    await page.waitForTimeout(250);
    s.file = `${s.theme}-${s.wn}-${s.net}-${s.view}${s.pin ? '-pinned' : ''}.png`;
    await page.screenshot({ path: `${OUT}/${s.file}`, fullPage: false });
    await page.close();
  }
  // Contact sheet: one section per theme, desktop row then phone row.
  const cell = (s) => `<figure class="${s.wn}"><img src="${s.file}"><figcaption>${s.net} · ${s.view}${s.pin ? ' · pinned' : ''}</figcaption></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{font:13px system-ui;margin:16px;background:#f3f4f6;color:#111}h2{margin:22px 0 8px}
    .r{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start}figure{margin:0;background:#fff;padding:6px;border-radius:8px}
    figure.desktop img{width:330px}figure.phone img{width:120px}figcaption{margin-top:4px;color:#555}</style>
    <h1>mesh-network-card gallery</h1>${THEMES.map((t) => `<h2>${NAMES[t]}</h2>${WIDTHS.map(([, , wn]) => `<div class="r">${shots.filter((s) => s.theme === t && s.wn === wn).map(cell).join('')}</div>`).join('<br>')}`).join('')}`;
  writeFileSync(`${OUT}/index.html`, html);
  const sheet = await browser.newPage({ viewport: { width: 1450, height: 900 } });
  await sheet.goto(`http://localhost:${PORT}/${OUT}/index.html`);
  await sheet.waitForLoadState('networkidle');
  await sheet.screenshot({ path: `${OUT}/contact-sheet.png`, fullPage: true });
} finally {
  await browser.close();
  server.kill();
}
console.log(`${shots.length} shots in ${OUT}; contact sheet ${OUT}/contact-sheet.png`);
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
