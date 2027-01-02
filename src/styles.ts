import { css } from 'lit';

/** Theme variables only, so Frosted Glass, Frosted Glass Light and the HA defaults all read well (spec §6.7). */
export const styles = css`
  :host { display: block; --mesh-good: var(--success-color, #1d9e75); --mesh-fair: var(--warning-color, #ef9f27); --mesh-poor: var(--error-color, #e24b4a); --mesh-ink: 55%; }
  /* Light themes: pale quality colours need far more of the text colour to stay readable as text (WCAG AA on tinted backgrounds). */
  :host([light]) { --mesh-ink: 20%; }
  ha-card { display: flex; flex-direction: column; min-height: 420px; overflow: hidden; position: relative; color: var(--primary-text-color); font-size: 13px; }
  .top { padding: 10px 14px 8px; border-bottom: 1px solid var(--divider-color); display: flex; flex-direction: column; gap: 6px; }
  .tb { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .sp { flex: 1; }
  .seg { display: inline-flex; flex-wrap: wrap; gap: 4px; }
  button { font: inherit; color: inherit; cursor: pointer; }
  .seg button, .pill { font-size: 12px; padding: 4px 11px; border-radius: 999px; border: 1px solid var(--divider-color); background: transparent; color: var(--secondary-text-color); display: inline-flex; align-items: center; gap: 5px; }
  .seg button.on, .pill.on { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .pill[disabled] { opacity: 0.6; cursor: default; }
  /* 1.9: the top bar. Pull-downs on wide cards; on a phone network buttons, icons, sheets, and the views as tabs at the bottom. */
  ha-card { --mesh-solid: linear-gradient(var(--card-background-color, transparent), var(--card-background-color, transparent)), var(--primary-background-color, #fff);
    --mesh-line: color-mix(in srgb, var(--primary-text-color) 22%, transparent); --mesh-pick: color-mix(in srgb, var(--primary-color) 18%, transparent); }
  .mi, .nshape { flex: none; }
  .nshape { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.4; opacity: .8; margin: 0 2px; }
  .topbar { flex-wrap: nowrap; }
  .nb { height: 32px; box-sizing: border-box; padding: 0 10px; border-radius: 10px; border: 1px solid var(--mesh-line); background: transparent; color: var(--primary-text-color); font-size: 13px;
    display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; position: relative; }
  .nb small { font-size: 12px; color: var(--secondary-text-color); }
  .nb .val { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .nb.sq { width: 32px; padding: 0; justify-content: center; flex: none; }
  .nb:hover, .mr:hover { background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
  .nb.open { border-color: var(--primary-color); background: var(--mesh-pick); }
  .nb.open small, .mr.on em { color: var(--primary-text-color); }
  .nb:focus-visible, .mr:focus-visible, .stat:focus-visible, .vtabs button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
  .cnt { min-width: 17px; height: 17px; box-sizing: border-box; padding: 0 4px; border-radius: 9px; background: var(--primary-text-color); color: var(--primary-background-color, #fff); font-size: 11px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
  .nb .dot { position: absolute; top: 4px; right: 4px; width: 8px; height: 8px; border-radius: 50%; background: var(--mesh-fair); }
  .dd { position: relative; flex: none; }
  .menu { position: absolute; z-index: 6; top: calc(100% + 6px); left: 0; width: max-content; min-width: 230px; max-width: 340px; box-sizing: border-box; padding: 8px; overflow-y: auto; border-radius: 14px;
    border: 1px solid var(--divider-color); background: var(--mesh-solid); box-shadow: 0 10px 34px rgba(0, 0, 0, .35); color: var(--primary-text-color); }
  .dd.sq .menu, .mid .dd .menu { left: auto; right: 0; }
  .menu h5, .msheet h5 { margin: 6px 10px 4px; font-size: 11.5px; font-weight: 600; color: var(--secondary-text-color); }
  .mr { width: 100%; box-sizing: border-box; display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 10px; border: none; border-radius: 9px; background: transparent; color: var(--primary-text-color); font-size: 13.5px; text-align: left; }
  .mr.on { background: var(--mesh-pick); }
  .mr[disabled] { cursor: default; }
  .mr .g { flex: 1; white-space: nowrap; }
  .mr em { font-style: normal; font-size: 12.5px; color: var(--secondary-text-color); text-align: right; }
  .tg { width: 34px; height: 20px; border-radius: 10px; background: color-mix(in srgb, var(--primary-text-color) 30%, transparent); position: relative; flex: none; }
  .tg::after { content: ''; position: absolute; left: 2px; top: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .15s; }
  .tg.on { background: var(--primary-color); } .tg.on::after { left: 16px; }
  .hr { height: 1px; background: var(--divider-color); margin: 6px 10px; }
  .menu .sample-wrap, .msheet .sample-wrap { padding: 6px 10px; }
  .mhead { display: flex; align-items: center; min-height: 34px; position: relative; padding-left: 14px; }
  .mhead h4 { margin: 0; font-size: 15px; font-weight: 600; color: var(--primary-text-color); }
  [data-for="details"] > .notes { padding: 4px 14px 0; }
  .chips .pill span { white-space: nowrap; }
  .stat { width: 100%; box-sizing: border-box; display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 0 10px 0 12px; border: none; border-radius: 10px; font-size: 13px; text-align: left; color: var(--primary-text-color); background: color-mix(in srgb, var(--mesh-fair) 14%, transparent); }
  .stat.ok { background: color-mix(in srgb, var(--mesh-good) 14%, transparent); }
  .stat b { flex: 1; font-weight: 600; min-width: 0; }
  .fld { display: flex; align-items: center; gap: 7px; height: 32px; box-sizing: border-box; padding: 0 10px; min-width: 104px; flex: 0 1 200px; border: 1px solid var(--mesh-line); border-radius: 10px; color: var(--secondary-text-color); }
  .fld:focus-within { border-color: var(--primary-color); }
  /* Between a phone and a card with the side panel: no captions, icon buttons. */
  .mid .nb small, .mid .topbar .txt { display: none; }
  .mid .topbar .lgbtn, .mid .topbar .fsbtn { width: 32px; padding: 0; justify-content: center; }
  .phone .top { padding: 8px 12px; gap: 8px; }
  .phone .topbar { gap: 4px; }
  .phone .topbar .nb { height: 44px; font-size: 14px; }
  .phone .topbar .nb.sq { width: 44px; border-color: transparent; }
  .phone .topbar .dd.grow { flex: 1; min-width: 0; }
  .phone .topbar .nb.grow { width: 100%; } .phone .nb.grow .val { flex: 1; }
  .phone .topbar .nb.grow small { display: none; }
  .phone .topbar .cnt { position: absolute; top: 3px; right: 1px; }
  .phone .topbar .fld { flex: 1; height: 44px; } .phone .topbar input.search { font-size: 16px; }
  .phone .stat { min-height: 44px; border-radius: 12px; font-size: 13.5px; }
  .phone .chips .pill { min-height: 32px; }
  .phone .seg.net { flex: 1; min-width: 0; flex-wrap: nowrap; gap: 2px; padding: 2px; border-radius: 12px; background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
  .phone .seg.net button { flex: 1 1 auto; justify-content: center; height: 40px; padding: 0 4px; border: none; border-radius: 10px; font-size: 13.5px; white-space: nowrap; color: var(--primary-text-color); }
  .phone .seg.net button.on { background: var(--card-background-color, #fff); font-weight: 600; box-shadow: 0 1px 4px rgba(0, 0, 0, .18); }
  .vtabs { flex: none; height: 62px; box-sizing: border-box; display: flex; border-top: 1px solid var(--divider-color); }
  .vtabs button { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border: none; background: transparent; font-size: 12px; color: var(--secondary-text-color); }
  .vtabs .cur { color: var(--primary-text-color); font-weight: 600; } .vtabs .cur .mi { color: var(--primary-color); }
  .lgbtn.float { position: absolute; right: 12px; bottom: 12px; z-index: 2; height: 44px; padding: 0 16px; border-radius: 22px; font-size: 14px; background: var(--mesh-solid); box-shadow: 0 2px 10px rgba(0, 0, 0, .2); }
  /* The last rows can be scrolled clear of the floating Legend button. */
  .phone.haslg .treewrap { padding-bottom: 68px; }
  .scrim { position: absolute; inset: 0; z-index: 4; background: rgba(0, 0, 0, .4); }
  .msheet { padding: 8px 12px 16px; max-height: 78%; border-radius: 18px 18px 0 0; }
  .msheet .mr { min-height: 46px; font-size: 15px; }
  .msheet .mhead { min-height: 44px; padding-left: 10px; } .msheet .mhead h4 { font-size: 17px; }
  .msheet .mhead .x { top: 0; right: 0; width: 44px; height: 44px; font-size: 16px; }
  .msheet[data-for="details"] { padding: 8px 0 16px; } .msheet[data-for="details"] .mhead { padding-left: 14px; }
  /* 1.2: search, busy routers, load bar, search hits */
  input.search { font: inherit; font-size: 13px; width: 100%; min-width: 0; padding: 0; border: none; background: transparent; color: var(--primary-text-color); outline: none; }
  input.search::placeholder { color: var(--secondary-text-color); }
  .busy { margin-left: 6px; font-size: 10.5px; padding: 0 6px; border-radius: 999px; color: var(--primary-text-color); background: color-mix(in srgb, var(--mesh-fair) 22%, transparent); border: 1px solid color-mix(in srgb, var(--mesh-fair) 55%, transparent); white-space: nowrap; }
  .loadbar { height: 5px; margin: 3px 0 4px; border-radius: 3px; background: var(--divider-color); overflow: hidden; }
  .loadbar i { display: block; height: 100%; border-radius: 3px; }
  .kv.hist { align-items: center; }
  .kv.hist .spark { flex: none; margin-left: auto; margin-right: 8px; overflow: visible; }
  .kv.hist .spark path { fill: none; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .info a.kv.other { color: inherit; text-decoration: none; }
  .sub.mtype { font-style: italic; }
  .row.hit .lbl, .chip.hit { font-weight: 600; color: var(--primary-text-color); }
  .row.hit { box-shadow: inset 3px 0 0 color-mix(in srgb, var(--primary-color) 60%, transparent); }
  .row.hit.sel { box-shadow: inset 3px 0 0 var(--primary-color); }
  .chip.hit { border-color: color-mix(in srgb, var(--primary-color) 60%, transparent); }
  /* 1.3: why a link is weak, what if a router fails, where to add one */
  .info ul.why { list-style: none; margin: 2px 0 4px; padding: 0; display: grid; gap: 6px; }
  .info ul.why li { border-left: 3px solid var(--mesh-fair); padding-left: 7px; }
  .info ul.why b { display: block; font-weight: 600; color: var(--primary-text-color); }
  .info ul.why span { display: block; color: var(--secondary-text-color); font-size: 12px; }
  .info .wi-btn { margin-top: 8px; }
  .info section.wi { margin-top: 8px; padding: 8px; border-radius: 8px; background: color-mix(in srgb, var(--mesh-poor) 8%, transparent); }
  .info .k.wi-cut, .info a.wi-cut { color: color-mix(in srgb, var(--mesh-poor) var(--mesh-ink), var(--primary-text-color)); }
  .info .k.wi-rejoin, .info a.wi-rejoin, .info .k.wi-move, .info a.wi-move { color: color-mix(in srgb, var(--mesh-fair) var(--mesh-ink), var(--primary-text-color)); }
  .row.wi-fail { box-shadow: inset 3px 0 0 var(--mesh-poor); background: color-mix(in srgb, var(--mesh-poor) 12%, transparent); }
  .row.wi-fail .lbl { text-decoration: line-through; }
  .row.wi-cut { background: color-mix(in srgb, var(--mesh-poor) 14%, transparent); box-shadow: inset 3px 0 0 var(--mesh-poor); }
  .row.wi-move { background: color-mix(in srgb, var(--mesh-fair) 12%, transparent); box-shadow: inset 3px 0 0 var(--mesh-fair); }
  .chip.wi-cut { border: 1.5px solid var(--mesh-poor); background: color-mix(in srgb, var(--mesh-poor) 14%, transparent); }
  .chip.wi-move, .chip.wi-rejoin { border: 1.5px solid var(--mesh-fair); background: color-mix(in srgb, var(--mesh-fair) 12%, transparent); }
  .chip.wi-rejoin { border-style: dashed; }
  svg.mesh g.node.wi-fail .shape { stroke-dasharray: 2 2; }
  svg.mesh g.node.wi-cut .shape { fill: var(--mesh-poor); }
  svg.mesh g.node.wi-move .shape { fill: var(--mesh-fair); }
  svg.mesh .dot.wi-cut { stroke: var(--mesh-poor); stroke-width: 2.5; }
  svg.mesh .dot.wi-move, svg.mesh .dot.wi-rejoin { stroke: var(--mesh-fair); stroke-width: 2.5; }
  .info .adv { padding: 5px 0; cursor: pointer; border-bottom: 1px solid var(--divider-color); }
  .info .adv:hover b, .info .adv:focus-visible b { color: var(--primary-color); }
  .info .hint { margin-top: 4px; font-size: 11.5px; }
  /* 1.4: compact health tile and its popup */
  ha-card.compact { display: flex; align-items: center; gap: 12px; padding: 12px 16px; cursor: pointer; height: 100%; box-sizing: border-box; }
  ha-card.compact:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .cdot { flex: none; width: 14px; height: 14px; border-radius: 50%; background: var(--disabled-text-color, #888); }
  .cdot.ok { background: var(--mesh-good); } .cdot.warn { background: var(--mesh-fair); } .cdot.bad { background: var(--mesh-poor); }
  .cdot.loading { background: transparent; border: 2px dashed var(--secondary-text-color); width: 10px; height: 10px; }
  .ctext { min-width: 0; font-size: 13px; color: var(--primary-text-color); }
  .ctext .cstate { color: var(--secondary-text-color); font-size: 12px; }
  .ctext .cline { color: var(--secondary-text-color); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .popup { position: fixed; inset: 0; z-index: 8; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; padding: 12px; }
  .pop { position: relative; width: min(1200px, 100%); background: var(--primary-background-color, #fafafa); border-radius: var(--ha-card-border-radius, 12px); }
  .pop > ha-card { box-shadow: 0 10px 40px rgba(0,0,0,.4); }
  .pop > button.x.popx { position: absolute; top: -6px; right: -6px; z-index: 9; background: var(--card-background-color, #222); border-radius: 50%; width: 28px; height: 28px; }
  /* 1.4: device actions and the update badge */
  .info .acts { margin-top: 2px; }
  .info .confirm { margin-top: 6px; padding: 8px; border-radius: 8px; border: 1px solid var(--mesh-fair); background: color-mix(in srgb, var(--mesh-fair) 10%, transparent); color: var(--primary-text-color); }
  .info .upd-badge { margin-top: 6px; display: inline-block; font-size: 12px; padding: 2px 9px; border-radius: 999px; color: var(--primary-text-color); background: color-mix(in srgb, var(--primary-color) 18%, transparent); border: 1px solid color-mix(in srgb, var(--primary-color) 50%, transparent); }
  .upd { font-size: 12px; color: var(--secondary-text-color); }
  .upd.stale { color: var(--primary-text-color); font-weight: 600; box-shadow: inset 0 -2px 0 var(--mesh-fair); }
  .fdot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .notes { font-size: 12px; color: var(--secondary-text-color); line-height: 1.5; }
  .sample { font-size: 12px; color: var(--secondary-text-color); line-height: 1.5; display: grid; gap: 6px; }
  .emptystate .sample { margin: 0 0 12px; font-size: 13px; }
  .smp-state a { color: var(--primary-color); }
  details.sample-wrap { font-size: 12px; color: var(--secondary-text-color); }
  details.sample-wrap > summary { cursor: pointer; width: fit-content; }
  details.sample-wrap > .sample { margin-top: 6px; }
  a.pill { text-decoration: none; }
  .emptystate { padding: 20px 22px; color: var(--primary-text-color); }
  .emptystate h3 { margin: 0 0 6px; font-size: 16px; font-weight: 500; }
  .emptystate p, .emptystate ul { margin: 0 0 12px; font-size: 13px; color: var(--secondary-text-color); line-height: 1.5; }
  .emptystate ul { padding-left: 18px; }
  .err { color: var(--primary-text-color); box-shadow: inset 0 -2px 0 var(--mesh-poor); }
  /* Warnings: text colour stays readable in light themes; the quality colour marks it. */
  .warnc { color: var(--primary-text-color); box-shadow: inset 0 -2px 0 var(--mesh-fair); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .d { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
  .d.good { background: var(--mesh-good); } .d.fair { background: var(--mesh-fair); } .d.poor { background: var(--mesh-poor); }
  .d.off { border: 1.5px dashed var(--mesh-poor); width: 7px; height: 7px; }
  .d.shape-z { border: 1.5px solid var(--secondary-text-color); width: 7px; height: 7px; }
  .d.shape-t { border: 1.5px solid var(--secondary-text-color); border-radius: 2px; transform: rotate(45deg); width: 6px; height: 6px; }
  .d.shape-w { border: 1.5px solid var(--secondary-text-color); border-radius: 2px; width: 7px; height: 7px; }

  .main { flex: 1; min-height: 0; display: flex; position: relative; }
  .view { flex: 1; min-width: 0; position: relative; overflow: hidden; }
  .view.tree { overflow-y: auto; }
  /* Phone, details open over the tree (1.8.1): room to scroll the last rows above them, and a strip that stays free for the row. */
  .view.tree.under::after { content: ''; display: block; height: 100%; }
  .main > .sheet { max-height: min(calc(100% - 64px), 520px); } .map.under ~ .sheet { max-height: 52%; }
  .side { width: 316px; flex: none; overflow-y: auto; padding: 10px 10px 10px 2px; box-sizing: border-box; }
  /* Panels over the map are solid: some themes have a see-through card colour, so it is laid over the page colour (1.8). */
  .overlay { position: absolute; left: 12px; bottom: 12px; width: min(360px, calc(100% - 24px)); max-height: 55%; overflow-y: auto; z-index: 3;
    background: linear-gradient(var(--card-background-color, transparent), var(--card-background-color, transparent)), var(--primary-background-color, #fff); border: 1px solid var(--divider-color); border-radius: var(--ha-card-border-radius, 12px); box-shadow: 0 4px 18px rgba(0,0,0,.18); }
  .sheet { position: absolute; left: 0; right: 0; bottom: 0; max-height: 62%; overflow-y: auto; z-index: 4;
    background: linear-gradient(var(--card-background-color, transparent), var(--card-background-color, transparent)), var(--primary-background-color, #fff); border-top: 1px solid var(--divider-color); border-radius: 16px 16px 0 0; box-shadow: 0 -6px 20px rgba(0,0,0,.22); }
  .banner { margin: 10px 14px 0; padding: 8px 12px; border-radius: 10px; font-size: 12.5px; }
  .banner.err { background: color-mix(in srgb, var(--mesh-poor) 14%, transparent); color: var(--primary-text-color); border: 1px solid color-mix(in srgb, var(--mesh-poor) 40%, transparent); }
  .banner.muted { color: var(--secondary-text-color); }
  .empty { padding: 18px; color: var(--secondary-text-color); }
  .empty.floating { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: var(--card-background-color); border-radius: 12px; border: 1px solid var(--divider-color); }

  /* info */
  .info { padding: 12px 14px; position: relative; font-size: 12.5px; line-height: 1.55; color: var(--secondary-text-color); }
  .info h4 { margin: 0 24px 2px 0; font-size: 14px; font-weight: 600; color: var(--primary-text-color); }
  .info .sub { margin-bottom: 2px; }
  .info .k { margin: 12px 0 3px; font-size: 12px; font-weight: 600; color: var(--primary-text-color); display: flex; align-items: center; gap: 6px; }
  .info .k::before { content: ''; flex: none; width: 3px; height: 12px; border-radius: 2px; background: var(--primary-color); }
  .info .kv { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; border-bottom: 1px solid color-mix(in srgb, var(--divider-color) 70%, transparent); }
  .info .kv:last-child, .info .kv:has(+ :not(.kv)) { border-bottom: none; }
  .info .kv b { color: var(--primary-text-color); font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
  /* 1.5: the side panel as tiles, each network opening with its four counts */
  .side .info.overview { padding: 0; }
  .side .info.overview > section, .side .info.node, .side .info.lgp, .side .info.guidep { border: 1px solid var(--divider-color); border-radius: 14px; padding: 10px 12px 8px;
    background: var(--card-background-color, transparent); }
  .side .info.overview > section + section { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--divider-color); }
  .info .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 6px 0 2px; }
  .info .stats div { border-radius: 10px; padding: 6px 2px 5px; text-align: center; background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); min-width: 0; }
  .info .stats b { display: block; font-size: 17px; line-height: 1.2; font-weight: 600; color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
  .info .stats span { display: block; font-size: 10.5px; color: var(--primary-text-color); opacity: .85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* Weak and offline are marked by a coloured bar under the tile, so the numbers keep the text colour's contrast. */
  .info .stats .warnv { box-shadow: inset 0 -3px 0 var(--mesh-fair); }
  .info .stats .badv { box-shadow: inset 0 -3px 0 var(--mesh-poor); }
  .info .kv.link, .info .list a { cursor: pointer; }
  .info .kv.link:hover span, .info .list a:hover { color: var(--primary-color); }
  .info .list { display: flex; flex-wrap: wrap; gap: 2px 10px; }
  .info .route { color: var(--primary-text-color); }
  .info .route i { color: var(--secondary-text-color); font-style: normal; }
  /* 1.6 marks: text in the theme's ink mix so it reads on light and dark backgrounds. */
  .mk { margin-left: 5px; font-size: 10px; line-height: 1; font-weight: 600; }
  .mk-chg, .mk-down { color: color-mix(in srgb, var(--mesh-fair) var(--mesh-ink, 55%), var(--primary-text-color, #888)); }
  .mk-down { color: color-mix(in srgb, var(--mesh-poor) var(--mesh-ink, 55%), var(--primary-text-color, #888)); }
  .mk-up { color: color-mix(in srgb, var(--mesh-good) var(--mesh-ink, 55%), var(--primary-text-color, #888)); }
  .mk-moved { color: var(--primary-text-color); }
  ha-icon.mk-bat { --mdc-icon-size: 14px; margin-left: 4px; color: color-mix(in srgb, var(--mesh-fair) var(--mesh-ink, 55%), var(--primary-text-color, #888)); vertical-align: -2px; }
  svg.mesh text.mk { font-size: 10px; fill: currentColor; pointer-events: none; }
  svg.mesh .dot.mk-chg, svg.mesh .dot.mk-bat { stroke: var(--mesh-fair); stroke-width: 1.6; }
  svg.mesh .dot.mk-down { stroke: var(--mesh-poor); stroke-width: 1.6; }
  svg.mesh .dot.mk-up { stroke: var(--mesh-good); stroke-width: 1.6; }
  svg.mesh .dot.mk-moved { stroke: var(--primary-text-color); stroke-width: 1.2; }
  .info .note { margin-top: 6px; font-size: 12px; color: var(--primary-text-color); border-left: 3px solid var(--mesh-fair); padding-left: 7px; line-height: 1.45; }
  .info .timeline b { font-weight: 500; text-align: right; }
  .info .chgline { color: var(--primary-text-color); }
  .info .warn { margin-top: 6px; color: var(--primary-text-color); border-left: 3px solid var(--mesh-fair); padding-left: 7px; }
  .info .open { display: inline-block; margin-top: 10px; color: var(--primary-color); text-decoration: none; font-weight: 500; }
  .info section + section { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--divider-color); }
  .x { position: absolute; top: 8px; right: 8px; border: none; background: transparent; color: var(--secondary-text-color); font-size: 14px; }
  .offtxt { color: var(--secondary-text-color) !important; text-decoration: underline dashed var(--mesh-poor); text-underline-offset: 3px; }

  /* tree */
  .treewrap { position: relative; padding: 6px 0 20px; }
  svg.arcs { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; }
  .tarc { fill: none; stroke-width: 2.4; stroke-dasharray: .1 5; stroke-linecap: round; }
  .treehead { margin: 10px 14px 4px; font-size: 13px; font-weight: 600; }
  .section { margin: 14px 14px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: color-mix(in srgb, var(--mesh-poor) var(--mesh-ink), var(--primary-text-color)); }
  .row { display: grid; grid-template-columns: calc(var(--depth) * var(--ind) + 6px) 18px 26px minmax(0, 1fr) 54px 40px 70px; align-items: center;
    gap: 6px; padding: 3px 14px 3px 8px; min-height: 30px; cursor: pointer; outline: none; transition: opacity .12s, background .12s; }
  .row:hover, .row:focus-visible, .row.sel { background: var(--secondary-background-color, rgba(127,127,127,.08)); }
  .row.sel { box-shadow: inset 3px 0 0 var(--primary-color); }
  .row.dim { opacity: .38; }
  .row.ctx { opacity: .5; }
  .lead { position: relative; height: 100%; }
  .conn { position: absolute; right: 0; top: -50%; height: 100%; width: calc(var(--ind) - 8px); border-left: 2px solid var(--q); border-bottom: 2px solid var(--q); border-bottom-left-radius: 6px; }
  .conn.off, .conn.inferred { border-left-style: dashed; border-bottom-style: dashed; }
  .tog { width: 18px; height: 18px; border: none; background: transparent; color: var(--secondary-text-color); padding: 0; font-size: 12px; }
  .badge { width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--divider-color); display: flex; align-items: center; justify-content: center; box-sizing: border-box; --mdc-icon-size: 14px; color: var(--secondary-text-color); }
  .badge.thread { border-radius: 7px; }
  .badge.root { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .badge.off { border-style: dashed; border-color: var(--mesh-poor); }
  .name { min-width: 0; display: flex; gap: 8px; align-items: baseline; overflow: hidden; white-space: nowrap; }
  .lbl { color: var(--primary-text-color); overflow: hidden; text-overflow: ellipsis; }
  .meta { color: var(--secondary-text-color); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; font-size: 12px; color: var(--secondary-text-color); }
  .num.lqi { font-weight: 600; }
  .bar { height: 5px; border-radius: 3px; background: var(--divider-color); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 3px; }
  /* Off-screen rows skip layout and paint: large meshes render in one frame. */
  .tree .row, .tree .chips { content-visibility: auto; contain-intrinsic-size: auto 36px; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px 6px; padding: 1px 14px 5px calc(var(--depth) * var(--ind, 36px) + 64px); }
  .chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; padding: 1px 8px 1px 5px; border: 1px solid var(--divider-color); border-radius: 999px; color: var(--secondary-text-color); cursor: pointer; --mdc-icon-size: 13px; }
  .chip b { font-weight: 600; margin-left: 2px; }
  .chip.off { border-style: dashed; border-color: var(--mesh-poor); }
  .chip.sel, .chip:focus-visible { border-color: var(--primary-color); outline: none; }

  /* circle */
  svg.circle { display: block; position: absolute; inset: 0; }
  .guide { fill: none; stroke: var(--divider-color); stroke-width: 1; }
  .floorarc { fill: none; stroke-width: 3; stroke-linecap: round; opacity: .85; }
  .floorname { font-size: 11px; font-weight: 600; text-anchor: middle; dominant-baseline: middle; }
  .uplink { fill: none; stroke-width: 1.4; opacity: .75; }
  .uplink.off, .uplink.inferred { stroke-dasharray: 4 3; }
  .bangdot { fill: var(--mesh-poor); }
  .bang { font-size: 8px; font-weight: 700; fill: #fff; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
  .uplink.hot { stroke-width: 2.6; opacity: 1; }
  .backup { fill: none; stroke-width: 1.6; stroke-dasharray: .1 4; stroke-linecap: round; opacity: .55; }
  .backup.hot { stroke-width: 2.4; opacity: .95; }
  .dot { stroke: none; cursor: pointer; }
  .dot.off { fill: none; stroke: var(--mesh-poor); stroke-width: 1.2; stroke-dasharray: 2 1.5; }
  .dot.sel { stroke: var(--primary-color); stroke-width: 2; }
  .more { font-size: 9px; fill: var(--secondary-text-color); dominant-baseline: middle; text-anchor: middle; }
  .label { font-size: 11px; fill: var(--primary-text-color); dominant-baseline: middle; pointer-events: none; }
  .label.focus { font-weight: 600; }
  .label.offtxt { fill: var(--mesh-poor); }
  .node { cursor: pointer; outline: none; }
  .node .shape { fill: var(--card-background-color, #fff); stroke: var(--stroke); stroke-width: 2; }
  .node.root .shape { fill: var(--primary-color); stroke: var(--primary-color); }
  .node.off .shape { stroke-dasharray: 3 2; }
  .node.focus .shape, .node:focus-visible .shape { stroke-width: 3; }
  .halo { fill: none; stroke: var(--primary-color); stroke-width: 2; }
  /* 1.10: Web and Columns. Routes carry the colour; the other links stay thin and grey until their device is selected. */
  .view.web, .view.columns { overflow: auto; } .view.columns { overscroll-behavior: contain; }
  .view.web { touch-action: pan-x pan-y; scrollbar-width: none; } .view.web.zoomed { cursor: grab; overscroll-behavior: contain; } .view.web.zoomed:active { cursor: grabbing; }
  svg.web { display: block; position: absolute; left: 0; top: 0; user-select: none; } svg.columns { display: block; }
  svg.web .uplink, svg.columns .uplink { stroke-width: 2.2; opacity: .9; } svg.web .uplink.hot, svg.columns .uplink.hot { stroke-width: 3.2; opacity: 1; }
  svg.web .backup, svg.columns .backup { stroke: var(--secondary-text-color); stroke-width: 1; stroke-dasharray: none; opacity: 1; }
  svg.web .backup.hot, svg.columns .backup.hot { stroke-width: 1.8; }
  svg.web .dim, svg.columns .dim { opacity: .12; } svg.web :is(.node, .label).dim, svg.columns :is(.node, .label).dim { opacity: .3; }
  svg.web .label { font-size: 10.5px; } svg.columns .label { font-size: 11.5px; }
  svg.web .label, svg.columns .label { pointer-events: auto; paint-order: stroke; stroke: var(--card-background-color, transparent); stroke-width: 2px; stroke-linejoin: round; cursor: pointer; }
  :host([light]) svg.web .backup:not(.hot, .dim), :host([light]) svg.columns .backup:not(.hot, .dim) { opacity: .55; }
  .hit { fill: transparent; stroke: none; }
  /* 1.14: Rooms. The gutter is kept, or the scrollbar's coming and going would change the layout that decides about it. */
  .view.map { overflow: hidden auto; scrollbar-gutter: stable; scrollbar-width: thin; } .phone .view.map { scrollbar-gutter: auto; scrollbar-width: none; }
  .view.map.under::after { content: ''; display: block; height: 100%; }
  .phone.haslg svg.rooms { padding-bottom: 64px; }
  .floors { display: flex; gap: 8px; padding: 10px 14px; box-sizing: border-box; align-items: center; } .flist { display: flex; gap: 8px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
  .floors .sp { flex: 1; } .phone .flist { flex: 1; }
  /* 1.15: a floor arranged by hand keeps its shape, and may be larger than the card; the buttons stay in sight. */
  .view.map.planned { overflow: auto; } .planned .floors { position: sticky; left: 0; }
  .arrbar { flex-wrap: wrap; } .acts { display: flex; gap: 8px; margin-left: auto; } .floors .nb[disabled] { opacity: .55; cursor: default; } .floors .nb.open[disabled] { opacity: 1; }
  .floors.arrbar .nb:not(.open) { color: var(--primary-text-color); } .arrname { font-size: 14px; }
  .arrbar .mr { width: auto; min-height: 32px; } .top[inert] { opacity: .45; }
  svg.arranging { touch-action: none; } svg.arranging .label { pointer-events: none; }
  .griddot { fill: var(--primary-text-color); opacity: .28; } .grid { pointer-events: none; }
  .arranging .room { cursor: move; stroke-dasharray: 5 4; outline: none; } .arranging .room.on { stroke-dasharray: none; } .arranging .room:focus-visible { stroke: var(--primary-color); stroke-width: 3; stroke-dasharray: none; }
  .arranging .links { opacity: .35; pointer-events: none; } .arranging .rname { pointer-events: none; } .arranging .node { cursor: grab; }
  .picked { fill: none; stroke: var(--primary-color); stroke-width: 2; pointer-events: none; }
  .gripbox { fill: var(--primary-background-color, #fff); stroke: var(--primary-color); stroke-width: 2; }
  .grip:is(.n, .s) { cursor: ns-resize; } .grip:is(.e, .w) { cursor: ew-resize; } .grip:is(.nw, .se) { cursor: nwse-resize; } .grip:is(.ne, .sw) { cursor: nesw-resize; }
  .info.arrange p { margin: 6px 0 0; font-size: 13px; line-height: 1.45; } .info.arrange .mr { padding: 0; margin-bottom: 4px; }
  /* The picture behind a floor: its walls stand for the boxes, and names keep clear of its lines. */
  .floorpic { pointer-events: none; } .ink { flood-color: var(--primary-text-color); }
  .haspic .room:not(.on) { fill: none; } .haspic:not(.arranging) .room:not(.on) { stroke: none; }
  .haspic :is(.rname, .label) { paint-order: stroke; stroke: var(--primary-background-color, #fff); stroke-width: 3px; stroke-linejoin: round; }
  .haspic.arranging .room { fill: color-mix(in srgb, var(--primary-color) 7%, transparent); } .haspic.arranging .room.on { fill: color-mix(in srgb, var(--primary-color) 20%, transparent); }
  .slide { display: flex; align-items: center; gap: 10px; font-size: 13px; min-height: 32px; } .slide input { flex: 1; min-width: 80px; accent-color: var(--primary-color); margin: 0; }
  .picrows .slide span { flex: 0 0 40%; } .picrows .acts { margin: 6px 0 0; } .picrows .nb { color: var(--primary-text-color); } .picrows > .nb.pick { margin-top: 8px; }
  .picbar { flex-wrap: wrap; padding-top: 0; gap: 8px 16px; } .floors.picbar .nb:not(.open) { color: var(--primary-text-color); } .picbar .mr { width: auto; min-height: 32px; } .picbar .slide input { width: 90px; }
  .floors .nb { flex: none; } .floors .nb:not(.open) { color: var(--secondary-text-color); } .floors .nb.open { font-weight: 600; }
  .phone .floors { padding: 8px 10px; } .phone .floors .nb { height: 44px; flex: 1 0 auto; justify-content: center; border-radius: 12px; font-size: 13.5px; }
  svg.rooms { display: block; user-select: none; }
  .room { fill: color-mix(in srgb, var(--primary-text-color) 4%, transparent); stroke: var(--mesh-line); }
  .room.on { fill: var(--mesh-pick); stroke: var(--primary-color); stroke-width: 2; }
  .rname { font-size: 12.5px; font-weight: 600; fill: var(--primary-text-color); dominant-baseline: middle; }
  .rname tspan { font-weight: 400; fill: var(--secondary-text-color); }
  svg.rooms .uplink { stroke-width: 2; opacity: .9; } svg.rooms .uplink.hot { stroke-width: 3.2; opacity: 1; }
  svg.rooms .backup.hot { stroke-width: 2.4; }
  svg.rooms .dim { opacity: .14; } svg.rooms :is(.node, .label, .away).dim { opacity: .38; }
  svg.rooms .label { font-size: 11.5px; pointer-events: auto; cursor: pointer; }
  svg.rooms .label, .rname { paint-order: stroke; stroke: var(--card-background-color, transparent); stroke-width: 3px; stroke-linejoin: round; }
  .away { cursor: pointer; outline: none; }
  .away .pillbox { fill: var(--primary-background-color, #fff); stroke: var(--stroke); stroke-width: 1.5; } .away.off .pillbox { stroke-dasharray: 3 2; }
  .away text { font-size: 11px; font-weight: 600; fill: var(--primary-text-color); text-anchor: middle; dominant-baseline: central; }
  .away:is(:hover, :focus-visible) .pillbox { stroke-width: 2.5; }
  .info .roomrow b { color: color-mix(in srgb, var(--mesh-poor) var(--mesh-ink), var(--primary-text-color)); } .info .roomrow.fine b { font-weight: 400; color: var(--secondary-text-color); }
  .info .roomrow.on span { color: var(--primary-text-color); font-weight: 600; }
  .info .whole { margin-top: 14px; } .info .whole > summary { cursor: pointer; font-weight: 600; padding: 6px 0; }
  .node .hit { fill: transparent; stroke: none; }
  .node.end .shape { fill: var(--stroke); stroke: none; } .node.end.off .shape { fill: none; stroke: var(--mesh-poor); stroke-width: 1.4; }
  .node.end.mk-chg .shape, .node.end.mk-bat .shape { stroke: var(--mesh-fair); stroke-width: 2; } .node.end.mk-down .shape { stroke: var(--mesh-poor); stroke-width: 2; }
  .node.end.mk-up .shape { stroke: var(--mesh-good); stroke-width: 2; } .node.end.mk-moved .shape { stroke: var(--primary-text-color); stroke-width: 1.4; }
  .netname { font-size: 12px; font-weight: 600; fill: var(--secondary-text-color); }
  .colwrap { position: relative; } .phone.haslg .colwrap { padding-bottom: 68px; }
  .colhead { position: sticky; top: 0; z-index: 1; height: 26px; background: var(--mesh-solid); border-bottom: 1px solid var(--divider-color); }
  .colhead span { position: absolute; top: 5px; font-size: 12px; font-weight: 600; white-space: nowrap; color: var(--secondary-text-color); } .colhead span::first-letter { text-transform: uppercase; }
  .zoomer { position: absolute; left: 12px; bottom: 12px; z-index: 2; display: flex; flex-direction: column-reverse; gap: 6px; }
  .zoomer .nb { background: var(--mesh-solid); box-shadow: 0 2px 10px rgba(0, 0, 0, .2); } .zoomer .nb[disabled] { opacity: .55; cursor: default; }
  .wheelhint { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); z-index: 2; pointer-events: none; white-space: nowrap; padding: 7px 14px; border-radius: 16px; font-size: 13px;
    background: var(--mesh-solid); color: var(--primary-text-color); border: 1px solid var(--divider-color); box-shadow: 0 2px 10px rgba(0, 0, 0, .2); }
  .phone .zoomer { flex-direction: row; } .phone .zoomer .nb { width: 44px; height: 44px; border-radius: 14px; }
  .lgline.thin { stroke: var(--secondary-text-color); stroke-width: 1.2; }
  .dim { opacity: .14; }
  .floorarc.dim, .floorname.dim { opacity: .25; }

  ha-card.phone .row { grid-template-columns: calc(var(--depth) * var(--ind) + 4px) 16px 24px minmax(0, 1fr) 44px 34px; padding-right: 8px; }
  ha-card.phone .row .bar { display: none; }
  ha-card.phone .chips { padding-left: calc(var(--depth) * var(--ind, 18px) + 50px); }

  /* 1.7: full screen, in the browser's top layer (above Home Assistant's header and sidebar) */
  dialog.fs { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; border: none; box-sizing: border-box;
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
    background: var(--primary-background-color, #fafafa); color: var(--primary-text-color); overflow: hidden; overscroll-behavior: contain; }
  dialog.fs > ha-card { min-height: 0; border: none; border-radius: 0; box-shadow: none; }
  ha-card.fsph { min-height: 0; }
  /* 1.7: legend panel */
  .lgp ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 7px; }
  .lgp li { display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 12px; align-items: center; }
  .lgp li b { display: block; font-size: 13px; font-weight: 600; line-height: 1.35; color: var(--primary-text-color); }
  .lgp li b::first-letter { text-transform: uppercase; }
  .lgp li small { display: block; font-size: 12px; line-height: 1.4; color: var(--secondary-text-color); }
  .lgpic { width: 48px; height: 24px; display: flex; align-items: center; justify-content: center; }
  .lgpic .mk { margin: 0; font-size: 14px; } .lgpic ha-icon.mk-bat { --mdc-icon-size: 18px; } .lgpic .busy { margin: 0; }
  .lgnum { font-weight: 600; font-size: 12.5px; color: var(--primary-text-color); white-space: nowrap; }
  .lgline { stroke-width: 2.6; } .lgline.est { stroke: var(--secondary-text-color) !important; stroke-dasharray: 6 4; } .lgline.dots { stroke-dasharray: .1 5; stroke-linecap: round; }
  .lgnode { fill: transparent; stroke: var(--mesh-good); stroke-width: 2; } .lgnode.plain { stroke: var(--secondary-text-color); } .lgnode.off { stroke: var(--mesh-poor); stroke-dasharray: 3 2; }
  .lgroot { fill: var(--primary-color); } .lgchip { fill: none; stroke: var(--secondary-text-color); } .lgchipdot { fill: var(--secondary-text-color); }
  .lgarc { fill: none; stroke-width: 3; stroke-linecap: round; }
  /* 1.16: starter guide */
  .guidep { color: var(--primary-text-color); }
  .ghead { display: flex; align-items: center; gap: 8px; color: var(--secondary-text-color); font-size: 13px; }
  .ghead h4, .ghead > b { flex: 1; margin: 0; color: var(--primary-text-color); } .guidep .ghead h4 { font-size: 15px; } .ghead .x { position: static; padding: 4px; }
  .gbar { display: flex; gap: 3px; margin: 8px 0; } .gbar i { flex: 1; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--primary-text-color) 24%, transparent); } .gbar i.done { background: var(--mesh-good); } .gbar i.problem { background: var(--mesh-fair); }
  .gkey { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: 12px; color: var(--secondary-text-color); } .gkey span { display: inline-flex; align-items: center; gap: 6px; } .gkey .gmark { width: 11px; height: 11px; border-width: 1.5px; } .gkey .gmark.yours { border-radius: 3px; }
  .gmark { flex: none; box-sizing: border-box; width: 20px; height: 20px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--primary-text-color) 50%, transparent); display: inline-flex; align-items: center; justify-content: center; font: 700 13px/1 inherit; font-style: normal; }
  .gmark.yours { border-radius: 5px; } .gmark.done { border-color: var(--mesh-good); background: color-mix(in srgb, var(--mesh-good) 30%, transparent); } .gmark.problem { border-color: var(--mesh-fair); background: color-mix(in srgb, var(--mesh-fair) 30%, transparent); font-weight: 700; }
  .gmark.skipped { border-style: dashed; } .gmark.todo.next { border-color: var(--primary-color); background: radial-gradient(var(--primary-color) 35%, transparent 40%); }
  .gstep { margin: 0 -8px; border-radius: 10px; } .gstep.cur { background: var(--mesh-pick); }
  .ghd { width: 100%; min-height: 34px; padding: 5px 8px; display: flex; align-items: center; gap: 10px; border: none; border-radius: 10px; background: transparent; color: var(--primary-text-color); font-size: 13.5px; line-height: 1.3; text-align: left; }
  .ghd .g { flex: 1; min-width: 0; position: relative; } .cur > .ghd { font-weight: 600; } .ghd em { font-style: normal; font-weight: 400; font-size: 12.5px; color: var(--secondary-text-color); } .cur > .ghd em { color: var(--primary-text-color); } .ghd:hover { background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
  .gbody { padding: 0 8px 10px 38px; } .gbody p { margin: 0; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
  .gacts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; } .gacts .nb.go { border-color: var(--primary-color); font-weight: 600; } .gacts:not(:has(.nb)) { display: none; }
  .gpic { display: block; width: 100%; max-width: 300px; margin-top: 8px; } .gp { fill: none; stroke: var(--primary-text-color); stroke-width: 1.6; stroke-linecap: round; } .gp.on { stroke: var(--primary-color); stroke-width: 2.2; } .gp.dot { fill: var(--primary-color); stroke: none; }
  .gpic text { font-size: 10.5px; text-anchor: middle; fill: var(--primary-text-color); } .gpic text.on { font-weight: 600; }
  .gall { margin-top: 8px; font-weight: 600; } .gstop { margin-top: 12px; }
  .gbox { display: block; width: 100%; box-sizing: border-box; margin-bottom: 10px; padding: 10px 12px; text-align: left; border: 1px solid var(--divider-color); border-radius: 14px; background: var(--card-background-color, transparent); color: var(--primary-text-color); font-size: 12.5px; line-height: 1.45; } .gbox:hover { border-color: var(--primary-color); }
  .gnext { display: flex; gap: 10px; } .gnext > span { min-width: 0; } .gnext b { display: block; font-weight: 600; }
  :is(.ghd, .gbox):focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
  .gline { background: var(--mesh-pick); } .gline.problem { background: color-mix(in srgb, var(--mesh-fair) 14%, transparent); }
  .overlay.guide { max-height: calc(100% - 24px); } .phone .ghd { min-height: 44px; } .phone .gacts .nb { height: 44px; }
  .firstday { position: absolute; left: 0; right: 0; bottom: 24%; margin: auto; max-width: 340px; padding: 0 16px; text-align: center; font-size: 14px; line-height: 1.5; color: var(--secondary-text-color); pointer-events: none; }
  /* 1.8: health summary of a narrow card */
  ha-card.summary { min-height: 0; padding: 14px 16px 16px; gap: 10px; box-sizing: border-box; font-size: 14px; }
  .sumtitle { font-size: 13px; color: var(--secondary-text-color); }
  .sumhead { font-size: 19px; font-weight: 600; line-height: 1.3; }
  .summary .banner { margin: 0; }
  .summary small { display: block; font-size: 12.5px; color: var(--secondary-text-color); font-weight: 400; }
  .sumnet { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: baseline; gap: 0 12px; padding: 4px 0; }
  .sumnet small { grid-column: 1 / -1; }
  .sumnet b { font-weight: 600; }
  .sumstate { font-size: 13px; font-weight: 600; text-align: right; }
  .sumwarn { font-size: 12.5px; border-left: 3px solid var(--mesh-fair); padding-left: 7px; }
  .sumrow, .summore { width: 100%; border: none; border-top: 1px solid var(--divider-color); background: transparent; text-align: left; min-height: 48px; padding: 4px 0; display: flex; align-items: center; gap: 12px; }
  .summore { min-height: 40px; font-size: 13px; color: var(--secondary-text-color); }
  .sumrow:hover, .summore:hover { background: var(--secondary-background-color, rgba(127,127,127,.08)); }
  .sumrow:focus-visible, .summore:focus-visible, .sumopen:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .sumrow ha-icon { --mdc-icon-size: 18px; flex: none; color: var(--secondary-text-color); }
  .sumtext { flex: 1; min-width: 0; }
  .sumname, .sumtext small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sumdot { flex: none; box-sizing: border-box; width: 11px; height: 11px; border-radius: 50%; border: 2px solid var(--mesh-poor); }
  .sumdot.poor { background: var(--mesh-poor); } .sumdot.offline { border-style: dashed; }
  .sumopen { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; width: 100%; border: none; border-radius: 10px; font-size: 15px; font-weight: 600;
    background: var(--primary-color); color: var(--text-primary-color, #fff); --mdc-icon-size: 20px; }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;
