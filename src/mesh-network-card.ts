import { LitElement, html, nothing, svg, type PropertyValues } from 'lit';
import { normaliseConfig } from './config';
import { EDITOR_TAG } from './editor';
import { candidates, componentsKey, detect, type Detection } from './detect';
import { runAction, type ActionKind, type ActState } from './actions';
import { impact, singlePoints } from './analysis';
import { LiveAvailability } from './live';
import { fetchRegistries, loadNetwork, rescanZha, zigbeeSource, type NetState } from './load';
import { scanZ2m } from './adapters/z2m';
import { rebuildZwaveRoutes } from './adapters/zwave';
import { channelHint, wifiChannels } from './channels';
import { recordHistory } from './history';
import { recordParents } from './parents';
import { changesSince, unstableDevices } from './trends';
import { batteryKey, batteryOf, type Battery } from './battery';
import { clearBaseline, compareBaseline, readBaseline, saveBaseline, snapshot, type Baseline } from './baseline';
import { scaleOf } from './quality';
import { computeTopology } from './topology';
import { localizer, type Key, type Localize } from './localize';
import { collectZ2m, collectZwave, downloadJson, ISSUE_URL, sampleFileName, type SampleKind } from './sample';
import { styles } from './styles';
import type { CardConfig, HideKey, HomeAssistant, Network, ViewMode } from './types';
import { renderCircle } from './views/circle';
import { busyCount, filtering, floorColorFn, floorsOf, fold, found, pathToRoot, type NetView, type ViewCtx } from './views/common';
import { renderInfo } from './views/info';
import { renderLegend } from './views/legend';
import { renderMap } from './views/map';
import { narrowNext, renderSummary, type Attention } from './views/summary';
import { renderTree, treeRows } from './views/tree';

declare const __VERSION__: string;
export const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : '0.0.0';

/** Network switch marks, the node shapes of the circle view (1.5). */
const shape = (body: ReturnType<typeof svg>) => html`<svg class="nshape" viewBox="0 0 12 12" aria-hidden="true">${body}</svg>`;
const NET_ICON: Record<string, ReturnType<typeof html>> = {
  zigbee: shape(svg`<circle cx="6" cy="6" r="4.3"/>`),
  thread: shape(svg`<path d="M6 1.4 10 3.7v4.6L6 10.6 2 8.3V3.7z"/>`),
  zwave: shape(svg`<rect x="2" y="2" width="8" height="8" rx="1"/>`),
  both: shape(svg`<circle cx="6" cy="6" r="4.3"/><circle cx="6" cy="6" r="1.6"/>`),
};
const VIEW_ICON: Record<string, string> = { tree: 'mdi:file-tree-outline', circle: 'mdi:chart-donut', map: 'mdi:view-grid-outline' };
export const TAG = 'mesh-network-card';

type Mode = Network | 'both';
interface Saved { mode?: Mode; view?: ViewMode; floor?: string | null; weak?: boolean; backups?: boolean }

export class MeshNetworkCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
    _nets: { state: true },
    _mode: { state: true },
    _view: { state: true },
    _state: { state: true },
    _hover: { state: true },
    _pin: { state: true },
    _floor: { state: true },
    _weak: { state: true },
    _backups: { state: true },
    _collapsed: { state: true },
    _w: { state: true },
    _vw: { state: true },
    _vh: { state: true },
    _sheet: { state: true },
    _rescanLeft: { state: true },
    _det: { state: true },
    _sample: { state: true },
    _q: { state: true },
    _whatIf: { state: true },
    _area: { state: true },
    _act: { state: true },
    _popup: { state: true },
    _fs: { state: true },
    _lgOpen: { state: true },
    _narrow: { state: true },
    _zw: { state: true },
    _trend: { state: true },
    _base: { state: true },
    _cmp: { state: true },
    _baseAsk: { state: true },
    _baseBusy: { state: true },
    _baseErr: { state: true },
  };
  static override styles = styles;

  hass?: HomeAssistant;
  private _config?: CardConfig;
  private _nets: Network[] = [];
  private _mode: Mode = 'zigbee';
  private _view: ViewMode = 'tree';
  private _state: Partial<Record<Network, NetState>> = {};
  private _hover: string | null = null;
  private _pin: string | null = null;
  private _floor: string | null = null;
  private _weak = false;
  private _backups = false;
  private _collapsed = new Set<string>();
  private _w = 0;
  private _vw = 0;
  private _vh = 0;
  private _sheet: 'none' | 'filters' = 'none';
  private _rescanLeft = 0;
  /** What detection found (spec §7, 1.1). */
  private _det: Detection = { ready: [], later: [], z2m: false, threadWithoutMatter: false, known: false };
  /** Networks tried: the configured ones, or those detected. _nets is these minus auto-detected networks with no devices. */
  private _cand: Network[] = [];
  private _compKey = '';
  /** The mode asked for (saved, configured or picked); _mode is it as far as the shown networks allow. */
  private _want?: Mode;
  /** The network sample being collected or just saved (1.1.1). */
  private _sample?: { kind: SampleKind; phase: 'busy' | 'done' | 'error'; done?: number; total?: number; text?: string };

  /** Search text as typed (1.2). */
  private _q = '';
  /** What-if (1.3): the router assumed failed. */
  private _whatIf: string | null = null;
  /** Area filter (1.4, from the heat map). */
  private _area: string | null = null;
  /** Device action under way (1.4). */
  private _act: ActState | null = null;
  /** 1.6: changes since the last earlier day and unstable devices, computed once per load. */
  private _trend: ViewCtx['trend'] = {};
  /** 1.6: the baseline from Home Assistant; null = not available here (older HA, read failed, not an administrator). */
  private _base: Baseline | null = null;
  private _cmp = false;
  private _baseAsk: ViewCtx['base']['ask'] = null;
  private _baseBusy = false;
  private _baseErr: string | null = null;
  /** Compact layout: the full card is open in a popup (1.4). */
  private _popup = false;
  /** 1.7: the card is shown over the whole window; its place on the dashboard is kept. */
  private _fs = false;
  /** 1.7: the legend panel is open. */
  private _lgOpen = false;
  /** 1.8: the card's own width on the dashboard is narrow (layout auto shows the summary). */
  private _narrow = true;
  /** Z-Wave "rebuild routes" (1.4): asked to confirm, started, or failed. */
  private _zw: 'confirm' | 'started' | 'failed' | null = null;
  private _zwTimer?: number;
  private _live = new LiveAvailability();

  private _busy = false;
  private _again = false;
  private _savedMode?: Mode;
  private _timer?: number;
  private _rescanTimer?: number;
  private _ro?: ResizeObserver;
  private _io?: IntersectionObserver;
  private _visible = true;
  private _started = false;
  private _onVis = () => { if (!document.hidden && this._stale()) this._load(); };

  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  /** The card finds the networks itself. New cards adapt to their width; cards without the option keep the full layout (1.8). */
  static getStubConfig() {
    return { layout: 'auto' };
  }

  setConfig(raw: unknown) {
    const { config, warnings } = normaliseConfig(raw);
    for (const w of warnings) console.warn(`${TAG}: ${w}`);
    this._config = config;
    this._view = config.default_view;
    this._backups = config.show_backups;
    const s = this._restore();
    // Saved state is untrusted input (another version, or edited by hand): take only well-formed values.
    if (s.view === 'tree' || s.view === 'circle' || s.view === 'map') this._view = s.view;
    if (s.floor === null || typeof s.floor === 'string') this._floor = s.floor;
    if (typeof s.weak === 'boolean') this._weak = s.weak;
    if (typeof s.backups === 'boolean') this._backups = s.backups;
    this._savedMode = s.mode === 'zigbee' || s.mode === 'thread' || s.mode === 'zwave' || s.mode === 'both' ? s.mode : undefined;
    this._started = false;
  }

  getCardSize() { return this._compact ? 2 : this._summarised ? 6 : 12; }
  getGridOptions() {
    if (this._compact) return { columns: 6, rows: 2, min_rows: 1 };
    // auto: the summary is as tall as its content.
    return this._config?.layout === 'auto' ? { columns: 'full', rows: 'auto', min_columns: 6 } : { columns: 'full', rows: 10, min_rows: 6 };
  }
  private get _compact() { return this._config?.layout === 'compact'; }
  /** The summary leads to the full card through full screen, so it needs that not to be hidden. */
  private get _summarised() { return this._config?.layout === 'auto' && this._narrow && !this._hidden('full_screen'); }

  // ---- lifecycle -------------------------------------------------------------------------------------------------
  override connectedCallback() {
    super.connectedCallback();
    document.addEventListener('visibilitychange', this._onVis);
    // Sizes are read only here, after the browser has laid out: reading them in updated() forced a full layout per render.
    this._ro = new ResizeObserver(() => this._measure());
    this._ro.observe(this);
    if ('IntersectionObserver' in window) {
      this._io = new IntersectionObserver((e) => {
        const was = this._visible;
        this._visible = e.some((x) => x.isIntersecting);
        if (this._visible && !was && this._stale()) this._load();
      });
      this._io.observe(this);
    }
    this._schedule();
  }
  override disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('visibilitychange', this._onVis);
    this._ro?.disconnect();
    this._roView = null;
    this._io?.disconnect();
    clearInterval(this._timer);
    clearInterval(this._rescanTimer);
    this._timer = this._rescanTimer = undefined;
    this._fs = false;
  }

  private _schedule() {
    clearInterval(this._timer);
    if (!this._config || !this.isConnected) return;
    this._timer = window.setInterval(() => {
      if (!document.hidden && this._visible) this._load();
    }, this._config.refresh_interval * 1000);
  }

  protected override shouldUpdate(changed: PropertyValues) {
    if (!this._started && this.hass && this._config) return true;
    if (changed.size > 1 || !changed.has('hass')) return true;
    const old = changed.get('hass') as HomeAssistant | undefined;
    return !old || old.language !== this.hass?.language || old.locale?.language !== this.hass?.locale?.language
      || componentsKey(this.hass) !== this._compKey
      || (!!this.hass && old.states !== this.hass.states && this._live.keyFor(this.hass.states) !== this._live.key)
      // 1.6: a battery level changed (only when the card shows batteries).
      || (!!this.hass && !this._config?.hide.includes('batteries') && (old.states !== this.hass.states || old.entities !== this.hass.entities) && batteryKey(old) !== batteryKey(this.hass));
  }

  protected override willUpdate(changed: PropertyValues) {
    // The legend and a device's details share one place: picking a device shows the device.
    if (changed.has('_pin') && this._pin) this._lgOpen = false;
    // Light theme: quality-coloured text takes more of the text colour (see --mesh-ink in styles.ts).
    this.toggleAttribute('light', this.hass?.themes?.darkMode === false);
    if (!this.hass || !this._config) return;
    this._applyLive();
    const key = componentsKey(this.hass);
    if (this._started && key === this._compKey) return;
    // First run, or an integration was added or removed: detect again.
    const first = !this._started;
    this._started = true;
    this._compKey = key;
    this._det = detect(this.hass);
    this._cand = candidates(this._det, this._config);
    this._nets = [...this._cand];
    if (first) this._want = this._savedMode ?? this._config.default_network ?? undefined;
    this._fixMode();
    this._schedule();
    this._load();
  }

  /** Live availability (1.2): devices HA marked unavailable since the load turn grey now; the topology stats follow. */
  private _applyLive() {
    if (!this.hass || !this._config || this._live.keyFor(this.hass.states) === this._live.key) return;
    if (!this._live.apply(this.hass.states)) return;
    const next = { ...this._state };
    for (const [n, s] of Object.entries(next)) if (s?.graph) next[n as Network] = { ...s, topo: computeTopology(s.graph, this._config) };
    this._state = next;
  }

  /** Points _mode at what was asked for, within the networks shown; with nothing asked, both when there are two. */
  private _fixMode() {
    const nets = this._nets;
    if (!nets.length) return;
    const w = this._want ?? (nets.length > 1 ? 'both' : nets[0]);
    this._mode = w === 'both' ? (nets.length > 1 ? 'both' : nets[0]) : nets.includes(w) ? w : nets[0];
  }

  /** Detected networks are hidden when their integration has no devices; configured ones show their error. */
  private get _auto() { return !this._config?.networks; }

  protected override updated() {
    const dlg = this.renderRoot.querySelector('dialog.fs') as HTMLDialogElement | null;
    if (dlg && !dlg.open) dlg.showModal();
    const v = this.renderRoot.querySelector('.view');
    if (v !== this._roView) {
      if (this._roView) this._ro?.unobserve(this._roView);
      if (v) this._ro?.observe(v);
      this._roView = v;
    }
    this._drawTreeArcs();
  }

  private _roView: Element | null = null;

  private _measure() {
    const box = this._fs || this._popup ? (this.renderRoot.querySelector(this._fs ? 'dialog.fs' : '.pop') as HTMLElement | null) : null;
    const w = (box ?? this).getBoundingClientRect().width;
    this._narrow = narrowNext(this._narrow, this.getBoundingClientRect().width);
    const v = this.renderRoot.querySelector('.view') as HTMLElement | null;
    const vw = v?.clientWidth ?? 0, vh = v?.clientHeight ?? 0;
    if (Math.abs(w - this._w) > 1) this._w = w;
    if (Math.abs(vw - this._vw) > 1) this._vw = vw;
    if (Math.abs(vh - this._vh) > 1) this._vh = vh;
  }

  // ---- data ------------------------------------------------------------------------------------------------------
  private _stale() {
    const ts = Object.values(this._state).map((s) => s?.fetchedAt?.getTime() ?? 0);
    return !ts.length || Date.now() - Math.min(...ts) > (this._config?.refresh_interval ?? 300) * 1000;
  }

  private async _load() {
    if (!this.hass || !this._config) return;
    // Asked again mid-load (an integration came or went): load once more when this one ends.
    if (this._busy) { this._again = true; return; }
    this._busy = true;
    try {
      const nets = this._cand;
      if (!nets.length) { this._state = {}; return; }
      const next = { ...this._state };
      for (const n of nets) if (!next[n]?.graph) next[n] = { status: 'loading' };
      this._state = next;
      const reg = await fetchRegistries(this.hass);
      // Each network is shown as soon as it arrives: a slow Matter server must not hold back Zigbee.
      await Promise.all(nets.map(async (n) => {
        const r = await loadNetwork(this.hass!, n, this._config!, reg);
        if (r.graph) recordHistory(r.graph);
        if (r.graph && r.topo) {
          const v = { net: n, g: r.graph, topo: r.topo };
          recordParents(v);
          this._trend = { ...this._trend, [n]: { ...changesSince(v, this._config!), unstable: unstableDevices(v, this._config!) } };
        }
        const prev = this._state[n];
        this._state = { ...this._state, [n]: r.status === 'error' && prev?.graph ? { ...prev, status: 'error', error: r.error } : r };
      }));
      if (this.hass.user?.is_admin !== false) this._base = await readBaseline(this.hass);
      else this._base = null;
      // Drop networks no longer configured; a new object only when one is dropped, as each one re-renders the card.
      if (Object.keys(this._state).some((k) => !nets.includes(k as Network))) {
        const kept: Partial<Record<Network, NetState>> = {};
        for (const n of nets) kept[n] = this._state[n];
        this._state = kept;
      }
      const out = this._state;
      // An integration that is loaded but has no devices yet gets no tab when it was detected, not configured.
      const shown = this._auto ? nets.filter((n) => !this._isEmpty(n)) : nets;
      if (shown.join() !== this._nets.join()) {
        this._nets = shown;
        this._fixMode();
      }
      // Live availability starts from this load; recount only if HA's states already changed a node.
      if (this.hass && this._live.reset(nets.map((n) => this._state[n]?.graph).filter((g) => !!g), this.hass)) {
        const next = { ...this._state };
        for (const n of nets) { const s = next[n]; if (s?.graph) next[n] = { ...s, topo: computeTopology(s.graph, this._config) }; }
        this._state = next;
      }
      if (this._whatIf && !nets.some((n) => this._state[n]?.graph?.nodes.has(this._whatIf!))) this._whatIf = null;
      const exists = (id: string | null) => !!id && nets.some((n) => out[n]?.graph?.nodes.has(id));
      if (!exists(this._pin)) this._pin = null;
      if (!exists(this._hover)) this._hover = null;
    } finally {
      this._busy = false;
      if (this._again) { this._again = false; this._load(); }
    }
  }

  private _isEmpty(n: Network) {
    const s = this._state[n];
    return !!s && !s.graph && s.status === 'error' && s.error?.message === 'empty';
  }

  private get _z2m() { return zigbeeSource(this.hass, this._config!) === 'zigbee2mqtt'; }

  private async _rescan() {
    if (!this.hass || !this._config || this._rescanLeft !== 0) return;
    if (this._z2m) return this._scanZ2m();
    try {
      await rescanZha(this.hass);
    } catch {
      this._rescanLeft = -1;
      setTimeout(() => (this._rescanLeft = 0), 4000);
      return;
    }
    const end = Date.now() + this._config.zigbee.rescan_delay * 1000;
    this._rescanLeft = this._config.zigbee.rescan_delay;
    clearInterval(this._rescanTimer);
    this._rescanTimer = window.setInterval(() => {
      this._rescanLeft = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (!this._rescanLeft) {
        clearInterval(this._rescanTimer);
        this._load();
      }
    }, 1000);
  }

  /** Zigbee2MQTT (1.4): asks the bridge for a network map; the button counts down until it answers (at most 5 minutes). */
  private async _scanZ2m() {
    const limit = 300;
    const end = Date.now() + limit * 1000;
    this._rescanLeft = limit;
    clearInterval(this._rescanTimer);
    this._rescanTimer = window.setInterval(() => { this._rescanLeft = Math.max(1, Math.ceil((end - Date.now()) / 1000)); }, 1000);
    try {
      await scanZ2m(this.hass!, this._config!, limit * 1000);
      clearInterval(this._rescanTimer);
      this._rescanLeft = 0;
      this._load();
    } catch {
      clearInterval(this._rescanTimer);
      this._rescanLeft = -1;
      setTimeout(() => (this._rescanLeft = 0), 4000);
    }
  }

  /** Z-Wave (1.4): rebuild routes for the whole network, after a confirmation. */
  private async _rebuild() {
    clearTimeout(this._zwTimer);
    if (this._zw !== 'confirm') {
      this._zw = 'confirm';
      this._zwTimer = window.setTimeout(() => (this._zw = null), 6000);
      return;
    }
    const entry = this._state.zwave?.entryId;
    try {
      if (!entry) throw new Error('no entry');
      await rebuildZwaveRoutes(this.hass!, entry);
      this._zw = 'started';
    } catch {
      this._zw = 'failed';
    }
    this._zwTimer = window.setTimeout(() => (this._zw = null), 8000);
  }

  // ---- state ----------------------------------------------------------------------------------------------------
  private get _storeKey() {
    return `${TAG}:${location.pathname}:${(this._config?.networks ?? []).join(',')}:${this._config?.default_view}`;
  }
  private _restore(): Saved {
    if (!this._config?.remember_state) return {};
    try {
      const s = JSON.parse(localStorage.getItem(this._storeKey) || '{}');
      return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
    } catch {
      return {};
    }
  }
  private _save() {
    if (!this._config?.remember_state) return;
    try {
      const s: Saved = { mode: this._mode, view: this._view, floor: this._floor, weak: this._weak, backups: this._backups };
      localStorage.setItem(this._storeKey, JSON.stringify(s));
    } catch {
      /* storage unavailable */
    }
  }
  private _set(p: { mode?: Mode; view?: ViewMode; floor?: string | null; weak?: boolean; backups?: boolean }) {
    if (p.mode !== undefined) this._mode = this._want = p.mode;
    if (p.view !== undefined) this._view = p.view;
    if (p.floor !== undefined) this._floor = p.floor;
    if (p.weak !== undefined) this._weak = p.weak;
    if (p.backups !== undefined) this._backups = p.backups;
    this._save();
  }

  private get _shown(): Network[] {
    return this._mode === 'both' ? this._nets : [this._mode];
  }
  // One formatter per language: building an Intl formatter per render costs ~10 ms.
  private _fmt?: { lang: string; f: Intl.DateTimeFormat };
  private _timeFmt() {
    const lang = this.hass?.locale?.language || this.hass?.language || 'en';
    if (this._fmt?.lang !== lang) {
      let f: Intl.DateTimeFormat;
      try { f = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }); } catch { f = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }); }
      this._fmt = { lang, f };
    }
    return this._fmt.f;
  }

  private get _views(): NetView[] { return this._viewsOf(this._shown); }
  private _viewsOf(nets: Network[]): NetView[] {
    const out: NetView[] = [];
    for (const n of nets) {
      const s = this._state[n];
      if (s?.graph && s.topo) out.push({ net: n, g: s.graph, topo: s.topo });
    }
    return out;
  }
  private _hidden(k: HideKey) {
    return this._config!.hide.includes(k);
  }
  private get _phone() { return this._w > 0 && this._w < 600; }
  private get _wide() { return this._w >= 900; }

  private _ctx(t: Localize, views: NetView[]): ViewCtx {
    return {
      t, cfg: this._config!, phone: this._phone, lang: this.hass?.locale?.language || this.hass?.language || 'en',
      hover: this._hover, pin: this._pin, floor: this._floor, weakOnly: this._weak, showBackups: this._backups, collapsed: this._collapsed,
      query: fold(this._q),
      area: this._area,
      whatIf: this._whatIfResult(views),
      floorColor: floorColorFn(views.map((v) => v.g), this._config!),
      onHover: (id) => { if (!this._phone) this._hover = id; },
      onPin: (id) => { this._pin = id; this._hover = null; if (id !== this._whatIf) this._whatIf = null; if (id !== this._act?.id) this._act = null; },
      onWhatIf: (id) => {
        this._whatIf = id;
        if (!id) return;
        this._pin = id;
        this.updateComplete.then(() => this.renderRoot.querySelector(`.row[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
      },
      onArea: (id) => { this._area = id; if (id && this._view === 'map') this._set({ view: 'tree' }); },
      trend: this._trend,
      wifiNote: this._hidden('notes') ? {} : this._channelNotes(t),
      bat: this._batFn(),
      base: {
        data: this._base,
        compare: this._cmp,
        diff: this._cmp && this._base
          ? Object.fromEntries(views.filter((v) => this._base![v.net]).map((v) => [v.net, compareBaseline(v, this._base![v.net]!, this._config!)]))
          : {},
        busy: this._baseBusy,
        ask: this._baseAsk,
        error: this._baseErr,
        onSave: (net, ok) => this._baseSave(net, ok, views),
        onClear: (net, ok) => this._baseClear(net, ok),
        onCancel: () => (this._baseAsk = null),
        onToggle: () => (this._cmp = !this._cmp),
      },
      dev: {
        admin: this.hass?.user?.is_admin !== false,
        ents: (d) => this._live.entitiesOf(d),
        states: this.hass?.states ?? {},
        act: this._act,
        onAct: (kind, id, confirmed) => this._runAct(kind, id, confirmed),
        onCancel: () => (this._act = null),
      },
      onToggle: (id) => {
        const s = new Set(this._collapsed);
        if (s.has(id)) s.delete(id); else s.add(id);
        this._collapsed = s;
      },
      onKey: (e, id, order) => this._onKey(e, id, order),
    };
  }

  /** Device actions (1.4): confirm first where it changes the device, then run and report. */
  private async _runAct(kind: ActionKind, id: string, confirmed: boolean) {
    if (!this.hass || this._act?.phase === 'busy') return;
    if (!confirmed) { this._act = { id, kind, phase: 'confirm' }; return; }
    const n = this._views.map((v) => v.g.nodes.get(id)).find((x) => !!x);
    if (!n) return;
    this._act = { id, kind, phase: 'busy' };
    try {
      const result = await runAction(this.hass, kind, n, this._live.entitiesOf(n.deviceId));
      if (this._act?.id === id) this._act = { id, kind, phase: 'done', result };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
      if (this._act?.id === id) this._act = { id, kind, phase: 'error', text: msg };
    }
  }

  /** The what-if result for the chosen router, from the network it belongs to. */
  private _whatIfResult(views: NetView[]) {
    const id = this._whatIf;
    const v = id ? views.find((x) => x.g.nodes.has(id)) : undefined;
    return v && id ? { id, imp: impact(v, id, this._config!) } : null;
  }

  /** Battery lookup memoised for one render (1.6). */
  private _batFn(): (deviceId?: string) => Battery | null {
    const m = new Map<string, Battery | null>();
    const hass = this.hass;
    const low = this._config!.battery_low;
    return (d) => {
      if (!d || !hass) return null;
      if (!m.has(d)) m.set(d, batteryOf(hass, d, low));
      return m.get(d)!;
    };
  }

  private async _baseSave(net: Network, confirmed: boolean, views: NetView[]) {
    if (!this.hass || !this._base) return;
    if (!confirmed && this._base[net]) { this._baseAsk = { net, kind: 'save' }; return; }
    const v = views.find((x) => x.net === net);
    if (!v) return;
    this._baseAsk = null;
    this._baseBusy = true;
    try {
      this._base = await saveBaseline(this.hass, this._base, net, snapshot(v, this._config!));
      this._baseErr = null;
    } catch (e) {
      this._baseErr = localizer(this.hass, this._config!.language)('base_failed', { msg: (e as { message?: string })?.message ?? String(e) });
    } finally { this._baseBusy = false; }
  }

  private async _baseClear(net: Network, confirmed: boolean) {
    if (!this.hass || !this._base) return;
    if (!confirmed) { this._baseAsk = { net, kind: 'clear' }; return; }
    this._baseAsk = null;
    this._baseBusy = true;
    try {
      this._base = await clearBaseline(this.hass, this._base, net);
      if (!Object.keys(this._base).length) this._cmp = false;
      this._baseErr = null;
    } catch (e) {
      this._baseErr = localizer(this.hass, this._config!.language)('base_failed', { msg: (e as { message?: string })?.message ?? String(e) });
    } finally { this._baseBusy = false; }
  }

  private _onKey(e: KeyboardEvent, id: string, order: string[]) {
    const i = order.indexOf(id);
    let next: string | undefined;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = order[(i + 1) % order.length];
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = order[(i - 1 + order.length) % order.length];
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this._pin = this._pin === id ? null : id; return; }
    else if (e.key === 'Escape') { this._pin = null; this._hover = null; this._whatIf = null; this._cmp = false; return; }
    if (!next) return;
    e.preventDefault();
    const el = this.renderRoot.querySelector(`[data-id="${CSS.escape(next)}"]`) as HTMLElement | null;
    el?.focus();
    this._hover = next;
  }

  // ---- render ---------------------------------------------------------------------------------------------------
  protected override render() {
    if (!this._config) return html``;
    const t = localizer(this.hass, this._config.language);
    if (this._started && !this._nets.length) return this._none(t);
    if (this._compact) {
      return html`${this._tile(t)}${this._popup
        ? html`<div class="popup" role="dialog" aria-modal="true" aria-label=${t('title')} @click=${() => this._closePopup()}
            @keydown=${(e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); this._closePopup(); } }}>
            <div class="pop" @click=${(e: Event) => e.stopPropagation()}>
              <button class="x popx" aria-label=${t('close')} @click=${() => this._closePopup()}>✕</button>
              ${this._card(t, 'min(88vh, 900px)')}</div></div>`
        : nothing}`;
    }
    const h = this._config.height;
    return this._card(t, h === 'fill' ? 'calc(100vh - var(--header-height, 56px) - 16px)' : h === 'auto' ? 'max(420px, 72vh)' : h);
  }

  /** Compact health tile (1.4): a status dot and one line per network; tap opens tap_path or the full card. */
  private _tile(t: Localize) {
    const all = this._nets.map((n) => this._state[n]).filter((s) => !!s);
    const lines = this._nets.map((n) => {
      const s = this._state[n];
      if (!s?.topo || !s.graph) return { n, text: s?.status === 'error' ? t('c_error') : t('loading', { net: t(n) }), level: s?.status === 'error' ? 2 : 0 };
      const st = s.topo.stats;
      const v: NetView = { net: n, g: s.graph, topo: s.topo };
      const risk = singlePoints(v, this._config!).size;
      const offRouters = [...s.graph.nodes.values()].filter((x) => x.role !== 'end' && !x.available).length;
      const bits = [t('s_routers', { n: st.routers }), st.offline ? t('s_offline', { n: st.offline }) : '', st.weakUplinks ? t('c_weak', { n: st.weakUplinks }) : '', risk ? t('c_risk', { n: risk }) : '']
        .filter(Boolean);
      const level = offRouters || st.hidden ? 2 : st.offline || st.weakUplinks || risk || busyCount(v, this._config!) ? 1 : 0;
      return { n, text: bits.join(' · '), level };
    });
    const level = Math.max(0, ...lines.map((l) => l.level));
    const state = !all.length || all.some((s) => s!.status === 'loading' && !s!.topo) ? 'loading' : (['ok', 'warn', 'bad'] as const)[level];
    const open = () => {
      const p = this._config!.tap_path;
      if (p) { history.pushState(null, '', p); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } })); }
      else { this._popup = true; this._measureSoon(); }
    };
    return html`<ha-card class="compact" role="button" tabindex="0"
      @click=${open} @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}>
      <i class="cdot ${state}" aria-hidden="true"></i>
      <div class="ctext"><b>${t('title')}</b> <span class="cstate">${t(`c_${state}` as Key)}</span>
        ${lines.map((l) => html`<div class="cline">${lines.length > 1 ? html`<b>${t(l.n)}</b> ` : nothing}${l.text}</div>`)}</div>
    </ha-card>`;
  }

  /** Closes the popup and gives focus back to the tile. */
  private _closePopup() {
    this._popup = false;
    this.updateComplete.then(() => (this.renderRoot.querySelector('ha-card.compact') as HTMLElement | null)?.focus());
  }

  /** The popup's width differs from the tile's: measure once it has rendered. */
  private _measureSoon() {
    this.updateComplete.then(() => requestAnimationFrame(() => {
      this._measure();
      (this.renderRoot.querySelector('.popx') as HTMLElement | null)?.focus();
    }));
  }

  /** The full card in its place, or over the whole window (1.7): a native dialog, so no header, transform or clipping above it matters. */
  private _card(t: Localize, height: string) {
    const sum = this._summarised;
    if (!this._fs) return sum ? this._summaryCard(t) : this._full(t, height);
    return html`${sum ? this._summaryCard(t) : html`<ha-card class="fsph" style="height:${height}"></ha-card>`}
      <dialog class="fs" aria-label=${t('title')} @keydown=${this._fsKeys} @cancel=${(e: Event) => { e.preventDefault(); this._closeFs(); }} @close=${() => this._closeFs()}>${this._full(t, '100%')}</dialog>`;
  }

  /** What a narrow card shows with layout auto (1.8): all networks, whatever the full card last showed. */
  private _summaryCard(t: Localize) {
    return renderSummary(this._viewsOf(this._nets), {
      t, cfg: this._config!, lang: this.hass?.locale?.language || this.hass?.language || 'en', nets: this._nets, state: this._state,
      banners: this._banners(t, this._nets.filter((n) => this._state[n]?.status === 'error')),
      onOpen: (a) => this._openFrom(a),
    });
  }

  /** Full screen from the summary, on the tapped device: its network shown, no filter hiding it, its branch open. */
  private _openFrom(a?: Attention) {
    this._pin = this._hover = null;
    this._fs = true;
    if (!a) return;
    if (!this._shown.includes(a.view.net)) this._set({ mode: a.view.net });
    if (filtering({ floor: this._floor, weakOnly: this._weak, query: this._q, area: this._area })) this._clear();
    this._openBranch(a.view, a.id);
    this._pin = a.id;
    // After the dialog has been measured and drawn at its own width.
    this.updateComplete.then(() => requestAnimationFrame(() => requestAnimationFrame(() =>
      this.renderRoot.querySelector(`.tree [data-id="${CSS.escape(a.id)}"]`)?.scrollIntoView({ block: this._phone ? 'start' : 'center' }))));
  }

  private _closeFs() {
    if (!this._fs) return;
    this._fs = false;
    this.updateComplete.then(() => requestAnimationFrame(() => {
      this._measure();
      (this.renderRoot.querySelector('.fsbtn, .sumopen') as HTMLElement | null)?.focus();
    }));
  }

  /** Escape steps back one thing at a time: legend, filters, selection or comparison, then full screen. Runs before the card's own keys. */
  private _fsKeys = {
    capture: true,
    handleEvent: (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const search = e.target instanceof HTMLInputElement && !!this._q;
      e.preventDefault();
      e.stopPropagation();
      if (this._lgOpen) this._lgOpen = false;
      else if (this._sheet !== 'none') this._sheet = 'none';
      else if (search) this._q = '';
      else if (this._pin || this._whatIf || this._cmp || this._baseAsk) { this._pin = this._hover = this._whatIf = this._baseAsk = null; this._cmp = false; }
      else this._closeFs();
    },
  };

  private _toggleLegend() {
    this._lgOpen = !this._lgOpen;
    if (!this._lgOpen) return;
    this._pin = this._hover = null;
    this._sheet = 'none';
  }

  private _full(t: Localize, height: string) {
    const views = this._views;
    const c = this._ctx(t, views);
    const focus = this._pin ?? this._hover;
    const showInfo = !this._hidden('info');
    const lg = this._lgOpen && !this._hidden('legend') && views.length ? renderLegend(views, c, this._view, () => (this._lgOpen = false)) : null;
    const sidePanel = (showInfo || !!lg) && this._wide;
    const sheet = this._phone && showInfo && this._pin ? html`<div class="sheet">${renderInfo(views, c, () => (this._pin = null))}</div>` : nothing;
    const under = sheet !== nothing && this._view === 'tree'; // the sheet leaves a strip of the tree free for the device's row
    return html`<ha-card style="height:${height}" class=${this._phone ? 'phone' : ''}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'Escape' && (this._cmp || this._baseAsk || this._lgOpen)) { this._cmp = this._lgOpen = false; this._baseAsk = null; } }}>
      <div class="top">
        ${this._toolbar1(t)}
        ${this._hidden('summary') || (this._wide && showInfo) ? nothing : this._summary(t, views)}
        ${this._hidden('notes') ? nothing : this._notesLine(t, !(this._wide && showInfo))}
        ${this._hidden('notes') ? nothing : this._sampleBlock(t)}
        ${this._phone ? nothing : html`<div class="tb row2">${this._filterButtons(t, views)}</div>`}
        ${this._hidden('legend') || this._wide ? nothing : this._legend(t, views, c)}
      </div>
      <div class="main">
        <div class="view ${this._view} ${under ? 'under' : ''}" @click=${() => (this._pin = null)}>
          ${this._banners(t)}
          ${this._body(views, c, t)}
        </div>
        ${sidePanel ? html`<aside class="side">${lg ?? renderInfo(views, c)}</aside>` : nothing}
        ${under ? sheet : nothing}
      </div>
      ${lg && !sidePanel ? html`<div class=${this._phone ? 'sheet lgsheet' : 'overlay lgover'}>${lg}</div>` : nothing}
      ${showInfo && !lg && !sidePanel && focus && !this._phone ? html`<div class="overlay">${renderInfo(views, c, () => { this._pin = this._hover = null; })}</div>` : nothing}
      ${under ? nothing : sheet}
      ${this._phone && this._sheet === 'filters' ? html`<div class="sheet filters">${this._filterSheet(t, views)}</div>` : nothing}
    </ha-card>`;
  }

  /** What detection found but the card does not draw: planned networks, Thread without Matter, integrations with no devices. */
  private _notes(t: Localize): string[] {
    if (!this._auto) return [];
    const out = this._det.later.map((n) => t('n_later', { net: t(n) }));
    if (this._det.threadWithoutMatter) out.push(t('n_thread_no_matter'));
    for (const n of this._cand) if (this._isEmpty(n)) out.push(t('n_empty', { net: t(n) }));
    return out;
  }

  /** The Wi-Fi notes only without the side panel, which shows them under Network (1.8.3). */
  private _notesLine(t: Localize, withWifi: boolean) {
    const notes = [...this._notes(t), ...(withWifi ? Object.values(this._channelNotes(t)) : [])];
    return notes.length ? html`<div class="notes">${notes.map((n, i) => html`${i ? ' · ' : ''}${n}`)}</div>` : nothing;
  }

  /** Wi-Fi overlap (1.4): a mesh channel that shares spectrum with a Wi-Fi channel in use, and channels clear of it. */
  private _channelNotes(t: Localize): Partial<Record<Network, string>> {
    const wifi = wifiChannels(this._config!, this.hass?.states);
    const out: Partial<Record<Network, string>> = {};
    for (const v of this._views) {
      const h = channelHint(v.g.network?.channel, wifi);
      if (!h) continue;
      const w = h.overlap.map((x) => (x.from ? `${x.ch} (${x.from})` : String(x.ch))).join(', ');
      out[v.net] = t('ch_overlap', { net: t(v.net), ch: h.channel, wifi: w }) + (h.clear.length ? ` ${t('ch_clear', { list: h.clear.join(', ') })}` : '');
    }
    return out;
  }

  /** No network to draw: say what the card needs and what was found, instead of an error. */
  private _none(t: Localize) {
    const notes = this._hidden('notes') ? [] : this._notes(t);
    return html`<ha-card class="none">
      <div class="emptystate" role="status">
        <h3>${t('none_title')}</h3>
        <p>${t('none_body')}</p>
        ${notes.length ? html`<ul>${notes.map((n) => html`<li>${n}</li>`)}</ul>` : nothing}
        ${this._hidden('notes') ? nothing : this._sampleBlock(t)}
        <div class="tb">
          <a class="pill" href="https://github.com/gekoul/mesh-network-card#requirements" target="_blank" rel="noopener noreferrer">${t('none_link')}</a>
          <button class="pill" @click=${() => { this._started = false; this.requestUpdate(); }}>${t('refresh')}</button>
        </div>
      </div>
    </ha-card>`;
  }

  /** Z-Wave and Zigbee2MQTT: an administrator can download an anonymised sample for a GitHub issue when the map looks wrong. */
  private _sampleBlock(t: Localize) {
    // Z-Wave and Zigbee2MQTT support is new (1.4) and built without real networks: offer a sample to report a wrong map.
    const kinds: SampleKind[] = [
      ...(this._nets.includes('zwave') ? (['zwave'] as const) : []),
      ...(this._nets.includes('zigbee') && this._z2m ? (['zigbee2mqtt'] as const) : []),
    ];
    if (!kinds.length) return nothing;
    return html`<details class="sample-wrap"><summary>${t('smp_report')}</summary>${this._sampleInner(t, kinds)}</details>`;
  }

  private _sampleInner(t: Localize, kinds: SampleKind[]) {
    const nets = kinds.map((k) => t(k)).join(', ');
    if (this.hass?.user?.is_admin === false) return html`<div class="sample">${t('smp_admin', { net: nets })}</div>`;
    const s = this._sample;
    const busy = s?.phase === 'busy';
    return html`<div class="sample">
      <span>${t('smp_help', { net: nets })}${kinds.includes('zigbee2mqtt') ? html` ${t('smp_z2m_scan')}` : nothing}</span>
      <div class="tb">
        ${kinds.map((k) => html`<button class="pill" ?disabled=${busy} @click=${() => this._collect(k)}>${t('smp_btn', { net: t(k) })}</button>`)}
      </div>
      ${s ? html`<div class="smp-state" role="status">${
        s.phase === 'busy' ? (s.kind === 'zigbee2mqtt' ? t('smp_busy_z2m') : t('smp_busy', { done: s.done ?? 0, total: s.total ?? 0 }))
        : s.phase === 'done' ? html`${t('smp_done', { file: s.text ?? '' })} <a href=${ISSUE_URL} target="_blank" rel="noopener noreferrer">${t('smp_issue')}</a>`
        : t('smp_failed', { msg: s.text ?? '' })}</div>` : nothing}
    </div>`;
  }

  private async _collect(kind: SampleKind) {
    if (!this.hass || this._sample?.phase === 'busy') return;
    this._sample = { kind, phase: 'busy', done: 0, total: 0 };
    try {
      const progress = (done: number, total: number) => { this._sample = { kind, phase: 'busy', done, total }; };
      const data = kind === 'zwave' ? await collectZwave(this.hass, VERSION, progress) : await collectZ2m(this.hass, VERSION, progress);
      const file = sampleFileName(kind);
      downloadJson(data, file);
      this._sample = { kind, phase: 'done', text: file };
    } catch (e) {
      this._sample = { kind, phase: 'error', text: e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e) };
    }
  }

  private _toolbar1(t: Localize) {
    const nets = this._nets;
    const times = this._shown.map((n) => this._state[n]?.fetchedAt).filter((d): d is Date => !!d);
    const last = times.length ? new Date(Math.min(...times.map((d) => d.getTime()))) : null;
    const stale = !!last && Date.now() - last.getTime() > 3 * this._config!.refresh_interval * 1000;
    const zig = this._shown.includes('zigbee') && this.hass?.user?.is_admin !== false;
    const mm = Math.floor(this._rescanLeft / 60), ss = String(this._rescanLeft % 60).padStart(2, '0');
    const modes: Mode[] = [...nets, 'both'];
    // 1.5: the network choice and the view choice look different and are labelled, so they are not read as one row of options.
    const netSw = nets.length > 1 && !this._hidden('network_switch');
    const viewSw = !this._hidden('view_switch');
    return html`<div class="tb">
      ${netSw
        ? html`<div class="grp"><span class="cap" aria-hidden="true">${t('network')}</span><div class="seg net" role="group" aria-label=${t('network')}>
            ${modes.map((n) => html`<button class=${this._mode === n ? 'on' : ''} aria-pressed=${this._mode === n}
              @click=${() => { this._set({ mode: n }); this._pin = this._hover = null; }}>${NET_ICON[n]}${n === 'both' && nets.length > 2 ? t('all') : t(n)}</button>`)}</div></div>`
        : nothing}
      ${netSw && viewSw ? html`<span class="vsep" aria-hidden="true"></span>` : nothing}
      ${viewSw
        ? html`<div class="grp"><span class="cap" aria-hidden="true">${t('view')}</span><div class="seg vw" role="group" aria-label=${t('view')}>
            ${(['tree', 'circle', 'map'] as ViewMode[]).map((v) => html`<button class=${this._view === v ? 'on' : ''} aria-pressed=${this._view === v}
              @click=${() => this._set({ view: v })}><ha-icon .icon=${VIEW_ICON[v]}></ha-icon>${t(v)}</button>`)}</div></div>`
        : nothing}
      <span class="sp"></span>
      ${last ? html`<span class="upd ${stale ? 'stale' : ''}">${t('updated', { time: this._timeFmt().format(last) })}</span>` : nothing}
      <button class="icon" title=${t('refresh')} aria-label=${t('refresh')} @click=${() => this._load()}>⟳</button>
      ${zig && !this._hidden('rescan')
        ? html`<button class="pill" ?disabled=${this._rescanLeft !== 0} title=${this._z2m ? t('scan_tip') : nothing} @click=${() => this._rescan()}>${
            this._rescanLeft > 0 ? t(this._z2m ? 'scan_wait' : 'rescan_wait', { time: `${mm}:${ss}` }) : this._rescanLeft < 0 ? t('rescan_failed')
            : t(this._z2m ? 'scan' : 'rescan')}</button>`
        : nothing}
      ${this._shown.includes('zwave') && this.hass?.user?.is_admin !== false && this._state.zwave?.entryId && !this._hidden('rescan')
        ? html`<button class="pill ${this._zw === 'confirm' ? 'on' : ''}" title=${t('zw_rebuild_tip')} ?disabled=${this._zw === 'started'} @click=${() => this._rebuild()}>${
            this._zw === 'confirm' ? t('zw_rebuild_confirm') : this._zw === 'started' ? t('zw_rebuild_started') : this._zw === 'failed' ? t('rescan_failed') : t('zw_rebuild')}</button>`
        : nothing}
      ${this._phone ? html`<button class="pill ${this._floor || this._weak || this._q || this._area ? 'on' : ''}" @click=${() => { this._sheet = 'filters'; this._lgOpen = false; }}>${t('filters')}</button>` : nothing}
      ${this._hidden('legend') ? nothing : html`<button class="pill lgbtn" aria-expanded=${this._lgOpen ? 'true' : 'false'} @click=${() => this._toggleLegend()}><ha-icon .icon=${'mdi:help-circle-outline'}></ha-icon>${t('legend')}</button>`}
      ${this._hidden('full_screen') ? nothing : html`<button class="pill fsbtn" @click=${() => { if (this._fs) this._closeFs(); else this._fs = true; }}><ha-icon .icon=${this._fs ? 'mdi:close' : 'mdi:fullscreen'}></ha-icon>${t(this._fs ? 'close' : 'full_screen')}</button>`}
    </div>`;
  }

  private _filterButtons(t: Localize, views: NetView[]) {
    const floors = floorsOf(views.map((v) => v.g));
    const fc = floorColorFn(views.map((v) => v.g), this._config!);
    return html`${this._hidden('search') ? nothing : html`<input class="search" type="search" .value=${this._q} placeholder=${t('search')} aria-label=${t('search')}
        @input=${(e: Event) => (this._q = (e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => this._searchKey(e, views)}>`}
      ${this._area ? html`<button class="pill on" aria-label=${t('area_clear')} @click=${() => (this._area = null)}>${this._areaName(views)} ✕</button>` : nothing}
      ${this._hidden('floor_filter')
        ? nothing
        : html`<div class="seg floors">
            <button class=${this._floor ? '' : 'on'} @click=${() => this._set({ floor: null })}>${t('all_floors')}</button>
            ${floors.map((f) => html`<button class=${this._floor === f.id ? 'on' : ''} @click=${() => this._set({ floor: this._floor === f.id ? null : f.id })}>
              <i class="fdot" style="background:${fc(f.id)}"></i>${f.name}</button>`)}</div>`}
      ${this._hidden('weak_filter') ? nothing : html`<button class="pill ${this._weak ? 'on' : ''}" aria-pressed=${this._weak} @click=${() => this._set({ weak: !this._weak })}>${t('weak_only')}</button>`}
      ${this._view === 'circle' && !this._hidden('backups')
        ? html`<button class="pill ${this._backups ? 'on' : ''}" aria-pressed=${this._backups} @click=${() => this._set({ backups: !this._backups })}>${t('backups')}</button>`
        : nothing}
      ${this._view === 'tree' && !this._hidden('collapse')
        ? html`<button class="pill" @click=${() => this._collapseAll(views)}>${this._collapsed.size ? t('expand_all') : t('collapse_all')}</button>`
        : nothing}`;
  }

  private _filterSheet(t: Localize, views: NetView[]) {
    return html`<div class="info"><button class="x" aria-label=${t('close')} @click=${() => (this._sheet = 'none')}>✕</button>
      <h4>${t('filters')}</h4><div class="tb wrap">${this._filterButtons(t, views)}</div>
      ${this._floor || this._weak || this._q || this._area ? html`<button class="pill" @click=${() => this._clear()}>${t('clear_filters')}</button>` : nothing}</div>`;
  }

  private _areaName(views: NetView[]) {
    for (const v of views) for (const n of v.g.nodes.values()) if (n.area?.id === this._area) return n.area.name;
    return this._area ?? '';
  }

  private _clear() {
    this._q = '';
    this._area = null;
    this._set({ floor: null, weak: false });
  }

  /** Enter selects the first match and opens its branch; Escape clears the search. */
  private _searchKey(e: KeyboardEvent, views: NetView[]) {
    if (e.key === 'Escape') { this._q = ''; return; }
    if (e.key !== 'Enter') return;
    const q = fold(this._q);
    if (!q) return;
    for (const v of views) {
      const ids = [...v.topo.order.flatMap((id) => [id, ...(v.topo.ends.get(id) ?? [])]), ...v.topo.uplinkUnknown.flatMap((id) => [id, ...(v.topo.ends.get(id) ?? [])]), ...v.topo.hidden, ...v.topo.orphans];
      const hit = ids.find((id) => found(v.g.nodes.get(id)!, q));
      if (!hit) continue;
      this._openBranch(v, hit);
      this._pin = hit;
      if (this._phone) this._sheet = 'none';
      this.updateComplete.then(() => this.renderRoot.querySelector(`[data-id="${CSS.escape(hit)}"]`)?.scrollIntoView({ block: this._phone ? 'start' : 'nearest' }));
      return;
    }
  }

  /** Expands every collapsed router above a device. */
  private _openBranch(v: NetView, id: string) {
    const open = new Set(this._collapsed);
    for (const a of pathToRoot(v, id)) open.delete(a);
    this._collapsed = open;
  }

  private _collapseAll(views: NetView[]) {
    if (this._collapsed.size) { this._collapsed = new Set(); return; }
    const s = new Set<string>();
    for (const v of views) for (const r of v.g.rootIds) for (const k of v.topo.kids.get(r) ?? []) if (v.topo.kids.get(k)?.length) s.add(k);
    this._collapsed = s;
  }

  /** Only without the side panel (narrow, or info hidden): the panel shows the same and more (1.8.2). */
  private _summary(t: Localize, views: NetView[]) {
    return html`<div class="sum">${views.map((v) => {
      const s = v.topo.stats;
      const bits = [
        html`<b>${t('s_routers', { n: s.routers })} · ${t('s_ends', { n: s.ends })}</b>`,
        html`${t(`s_direct_${v.net}` as Key, { n: s.direct })}`,
        html`${t('s_deepest', { n: s.deepest })}`,
        html`<span class=${s.weakUplinks ? 'warnc' : ''} title=${t('s_weak_tip')}>${t('s_weak', { n: s.weakUplinks })}${s.weakUplinks && s.weakRouterUplinks !== s.weakUplinks ? ` (${t('s_weak_routers', { n: s.weakRouterUplinks })})` : ''}</span>`,
        s.offline ? html`<span class="err">${t('s_offline', { n: s.offline })}</span>` : null,
        singlePoints(v, this._config!).size ? html`<span class="warnc" title=${t('s_spof_tip')}>${t('s_spof', { n: singlePoints(v, this._config!).size })}</span>` : null,
        v.g.others?.length ? html`${t('s_others', { n: v.g.others.length })}` : null,
        busyCount(v, this._config!) ? html`<span class="warnc" title=${t('s_busy_tip', { max: this._config![v.net].max_children })}>${t('s_busy', { n: busyCount(v, this._config!) })}</span>` : null,
        html`${t('s_cross', { n: s.crossFloor, m: s.routers })}`,
        s.hidden ? html`<span class="err">${t('s_hidden', { n: s.hidden })}</span>` : null,
        s.orphans ? html`<span class="err">${t('s_orphans', { n: s.orphans })}</span>` : null,
        s.unknownNeighbours ? html`${t('s_unknown', { n: s.unknownNeighbours })}` : null,
      ].filter((b) => b !== null);
      return html`<div class="sline">${views.length > 1 ? html`<span class="tag">${t(v.net)}</span>` : nothing}${bits.map((b, i) => html`${i ? ' · ' : ''}${b}`)}${v.g.warnings.map((w) => html` · <span class="warnc">${w}</span>`)}</div>`;
    })}</div>`;
  }

  /** The colour strip. Not on wide cards, where the Legend button opens the same and more beside the map (1.8.3). */
  private _legend(t: Localize, views: NetView[], c: ViewCtx) {
    const floors = floorsOf(views.map((v) => v.g));
    return html`<div class="legend">
      ${views.map((v) => {
        const s = scaleOf(v.net, this._config!);
        const f = (r: number) => s.text(r);
        const unit = v.net === 'zwave' ? ' dBm' : '';
        return html`<span class="lg">${views.length > 1 ? html`<b>${t(v.net)}</b>` : nothing}
        <span><i class="d good"></i>${t('q_good')} ${v.net === 'thread' ? '3' : v.net === 'zwave' ? `≥ ${f(s.good)}${unit}` : `${f(s.good)}+`}</span>
        <span><i class="d fair"></i>${t('q_fair')} ${v.net === 'thread' ? '2' : `${f(s.weak)} … ${f(s.good - 1)}${unit}`}</span>
        <span><i class="d poor"></i>${t('q_poor')} ${v.net === 'thread' ? '0–1' : `< ${f(s.weak)}${unit}`}</span></span>`;
      })}
      <span><i class="d off"></i>${t('offline')}</span>
      ${views.length > 1 ? views.map((v) => html`<span><i class="d shape-${v.net === 'zigbee' ? 'z' : v.net === 'thread' ? 't' : 'w'}"></i>${t(v.net)}</span>`) : nothing}
      ${this._phone ? nothing : floors.map((f) => html`<span><i class="d" style="background:${c.floorColor(f.id)}"></i>${f.name}</span>`)}
    </div>`;
  }

  private _banners(t: Localize, nets = this._shown) {
    return nets.map((n) => {
      const s = this._state[n];
      if (!s) return nothing;
      const net = t(n);
      if (s.status === 'loading') return html`<div class="banner muted">${t('loading', { net })}</div>`;
      if (s.status !== 'error' || !s.error) return nothing;
      if (s.error.code === 'needs_scan')
        return html`<div class="banner scan" role="status">${t('e_needs_scan')}${this.hass?.user?.is_admin !== false && !this._hidden('rescan')
          ? html` <button class="pill" ?disabled=${this._rescanLeft !== 0} @click=${() => this._rescan()}>${t('scan')}</button>` : nothing}</div>`;
      const msg = s.error.code === 'admin_required' ? t('e_admin', { net })
        : s.error.message === 'empty' ? t('e_empty', { net })
        : s.error.code === 'not_loaded' ? t('e_not_loaded', { net })
        : s.error.code === 'timeout' ? t('e_timeout', { net })
        : t('e_failed', { net, msg: s.error.message });
      return html`<div class="banner err" role="alert">${msg}</div>`;
    });
  }

  private _body(views: NetView[], c: ViewCtx, t: Localize) {
    if (!views.length) return nothing;
    if (this._view === 'map') return renderMap(views, c);
    if (this._view === 'circle') {
      const any = !(c.floor || c.weakOnly || c.query || c.area) || views.some((v) => treeRows(v, c).length > 0);
      return html`${renderCircle(views, c, this._vw, this._vh)}${any ? nothing : this._noMatch(t)}`;
    }
    return html`<div class="treewrap"><svg class="arcs"></svg>${views.map((v) => renderTree(v, c, views.length > 1 ? t(v.net) : undefined))}</div>`;
  }

  private _noMatch(t: Localize) {
    return html`<div class="empty floating">${t('no_match')} <button class="pill" @click=${() => this._clear()}>${t('clear_filters')}</button></div>`;
  }

  /** Tree backups: up to backups_on_hover arcs from the focused row, drawn after layout. */
  private _drawTreeArcs() {
    const svgEl = this.renderRoot.querySelector('svg.arcs') as SVGSVGElement | null;
    if (!svgEl) return;
    while (svgEl.firstChild) svgEl.firstChild.remove();
    const focus = this._hover ?? this._pin;
    if (!focus || this._phone || this._view !== 'tree') return;
    const v = this._views.find((x) => x.g.nodes.has(focus));
    if (!v) return;
    const wrap = svgEl.parentElement as HTMLElement;
    const rowOf = (id: string) => wrap.querySelector(`.row[data-id="${CSS.escape(id)}"]`) as HTMLElement | null;
    const a = rowOf(focus);
    if (!a) return;
    const cfg = this._config!;
    const sc = scaleOf(v.net, cfg);
    const min = sc.min;
    // Arcs run just left of the hops column, so they never cross its text.
    const hopsEl = a.querySelector('.hops') as HTMLElement | null;
    const x = hopsEl ? hopsEl.getBoundingClientRect().left - wrap.getBoundingClientRect().left - 6 : wrap.clientWidth - 150;
    const ya = a.offsetTop + a.offsetHeight / 2;
    const path = new Set(pathToRoot(v, focus));
    svgEl.setAttribute('width', String(wrap.clientWidth));
    svgEl.setAttribute('height', String(wrap.scrollHeight));
    for (const b of (v.topo.backups.get(focus) ?? []).filter((b) => b.raw >= min && !path.has(b.id)).slice(0, cfg.backups_on_hover)) {
      const r = rowOf(b.id);
      if (!r) continue;
      const yb = r.offsetTop + r.offsetHeight / 2;
      const bulge = 30 + Math.min(120, Math.abs(yb - ya) * 0.15);
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M${x},${ya} C${x - bulge},${ya} ${x - bulge},${yb} ${x},${yb}`);
      p.setAttribute('class', 'tarc');
      const good = sc.good, weak = sc.weak;
      p.style.stroke = `var(--${b.raw >= good ? 'success' : b.raw >= weak ? 'warning' : 'error'}-color)`;
      svgEl.appendChild(p);
    }
  }
}

if (!customElements.get(TAG)) customElements.define(TAG, MeshNetworkCard);

const w = window as unknown as { customCards?: Array<Record<string, unknown>> };
w.customCards = w.customCards || [];
if (!w.customCards.some((c) => c.type === TAG)) {
  w.customCards.push({
    type: TAG,
    name: 'Mesh Network Card',
    description: 'Zigbee (ZHA or Zigbee2MQTT), Thread and Z-Wave mesh: tree, circle and area views, routes, link quality and backups',
    preview: false,
    documentationURL: 'https://github.com/gekoul/mesh-network-card',
  });
}
console.info(`%c MESH-NETWORK-CARD %c ${VERSION} `, 'background:#2563d9;color:#fff;font-weight:700', 'background:#e8eefc;color:#2563d9');
