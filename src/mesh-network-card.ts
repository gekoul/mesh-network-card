import { LitElement, html, nothing, svg, type PropertyValues } from 'lit';
import { normaliseConfig, VIEWS } from './config';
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
import { languageOf, loadLanguage, localeOf, localizer, ready, type Key, type Localize } from './localize';
import { collectZ2m, collectZwave, downloadJson, ISSUE_URL, sampleFileName, type SampleKind } from './sample';
import { styles } from './styles';
import type { CardConfig, HideKey, HomeAssistant, Network, ViewMode } from './types';
import { renderCircle } from './views/circle';
import { busyCount, filtering, floorColorFn, floorsOf, fold, found, pathToRoot, type NetView, type ViewCtx } from './views/common';
import { renderColumns, renderWeb } from './views/graph-draw';
import { icon, type IconName } from './views/icons';
import { guideSteps, isSmall, progress, readGuide, saveGuide, type GuideSaved, type Show, type StepId } from './guide';
import { guideLine, renderGuide, type GuideCtx } from './views/guide';
import { renderInfo } from './views/info';
import { renderLegend } from './views/legend';
import { automaticPlan, floorOfArea, floorOfDevice, floorTabs, renderRooms, roomInputs, roomsOf } from './views/rooms';
import { Arranger } from './views/rooms-arrange';
import { canKeep, deletePicture, pictureUrl, preparePicture, uploadPicture } from './views/floor-picture';
import { complete, only, readPlans, savePlan, tidy, type Plan, type Plans } from './views/rooms-plan';
import { clearRooms } from './views/rooms-layout';
import { clearPlaces } from './views/places';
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
export const TAG = 'mesh-network-card';

type Mode = Network | 'both';
/** The pull-downs of the top bar (1.9); on a phone they open as sheets. 'details' is the overview where there is no side panel. */
type MenuId = 'net' | 'view' | 'show' | 'more' | 'details' | 'guide';
interface Saved { mode?: Mode; view?: ViewMode; floor?: string | null; weak?: boolean; backups?: boolean; links?: boolean; room?: string }
/** How long the first drawing waits for a language pack, in ms. */
const LANG_WAIT = 1000;
/** The Web view can be enlarged this much. */
const MAX_ZOOM = 6;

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
    _links: { state: true },
    _zoom: { state: true },
    _collapsed: { state: true },
    _w: { state: true },
    _vw: { state: true },
    _vh: { state: true },
    _menu: { state: true },
    _find: { state: true },
    _rescanLeft: { state: true },
    _det: { state: true },
    _sample: { state: true },
    _q: { state: true },
    _whatIf: { state: true },
    _area: { state: true },
    _room: { state: true },
    _plans: { state: true },
    _arr: { state: true },
    _act: { state: true },
    _popup: { state: true },
    _fs: { state: true },
    _wheelHint: { state: true },
    _lgOpen: { state: true },
    _narrow: { state: true },
    _zw: { state: true },
    _trend: { state: true },
    _base: { state: true },
    _cmp: { state: true },
    _baseAsk: { state: true },
    _baseBusy: { state: true },
    _baseErr: { state: true },
    _gd: { state: true },
    _gdOpen: { state: true },
    _gdStep: { state: true },
    _gdPic: { state: true },
    _gdErr: { state: true },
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
  /** 1.10: Web and Columns draw the links that are not a route. */
  private _links = true;
  /** 1.10: enlargement of the Web view; 1 = the whole map. */
  private _zoom = 1;
  /** When the wheel last zoomed: until it rests, it does not go on to scroll the page. */
  private _wheelAt = -Infinity;
  private _wheelHint = false;
  private _wheelHintTimer?: ReturnType<typeof setTimeout>;
  private _drag?: { x: number; y: number; left: number; top: number; moved: boolean };
  private _pinch?: { d: number; zoom: number };
  private _collapsed = new Set<string>();
  private _w = 0;
  private _vw = 0;
  private _vh = 0;
  /** 1.9: the open pull-down or sheet. */
  private _menu: MenuId | null = null;
  /** 1.9: on a phone the search field is shown in place of the network buttons. */
  private _find = false;
  /** A menu row was just picked: the map under the resting mouse is not being pointed at until the mouse moves. */
  private _still = false;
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
  /** Area filter (1.4), from the router advice and the room list. */
  private _area: string | null = null;
  /** The floor the Rooms view shows (1.14); '' for devices without one, undefined for the first. */
  private _room?: string;
  /** 1.15: the floors arranged by hand, from Home Assistant; null = cannot be kept there. */
  private _plans: Plans | null = null;
  private _planRev = 0;
  private _badPics = new Set<string>();
  private _arr: Arranger | null = null;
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
  /** 1.16: the starter guide as kept in Home Assistant; null = cannot be kept there, or not an administrator. */
  private _gd: { saved?: GuideSaved } | null = null;
  private _gdRev = 0;
  private _gdSaving: Promise<unknown> = Promise.resolve();
  /** The guide has the side panel; undefined: as it comes. */
  private _gdOpen?: boolean;
  /** The step opened by hand; undefined: the one to look at. */
  private _gdStep?: StepId | null;
  private _gdPic = false;
  private _gdErr: string | null = null;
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
    if (s.view && VIEWS.includes(s.view)) this._view = s.view;
    if (s.floor === null || typeof s.floor === 'string') this._floor = s.floor;
    this._room = typeof s.room === 'string' ? s.room : this._floor ?? undefined;
    if (typeof s.weak === 'boolean') this._weak = s.weak;
    if (typeof s.backups === 'boolean') this._backups = s.backups;
    if (typeof s.links === 'boolean') this._links = s.links;
    this._savedMode = s.mode === 'zigbee' || s.mode === 'thread' || s.mode === 'zwave' || s.mode === 'both' ? s.mode : undefined;
    this._started = false;
    this._arr = null;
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
    document.addEventListener('pointerdown', this._onDocDown);
    document.addEventListener('keydown', this._onDocKey);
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
    document.removeEventListener('pointerdown', this._onDocDown);
    document.removeEventListener('keydown', this._onDocKey);
    this._ro?.disconnect();
    this._roView = null;
    this._io?.disconnect();
    clearTimeout(this._wheelHintTimer);
    this._wheelHint = false;
    clearInterval(this._timer);
    clearInterval(this._rescanTimer);
    this._timer = this._rescanTimer = undefined;
    this._fs = false;
    this._menu = null;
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
    return !old || old.language !== this.hass?.language || old.locale?.language !== this.hass?.locale?.language || old.config?.language !== this.hass?.config?.language
      || componentsKey(this.hass) !== this._compKey
      || (!!this.hass && old.states !== this.hass.states && this._live.keyFor(this.hass.states) !== this._live.key)
      // 1.6: a battery level changed (only when the card shows batteries).
      || (!!this.hass && !this._config?.hide.includes('batteries') && (old.states !== this.hass.states || old.entities !== this.hass.entities) && batteryKey(old) !== batteryKey(this.hass));
  }

  protected override willUpdate(changed: PropertyValues) {
    // The legend and a device's details share one place: picking a device shows the device.
    if (changed.has('_pin') && this._pin) {
      this._lgOpen = false;
      if (this._menu === 'details' || this._menu === 'guide') this._menu = null;
    }
    // The Rooms view follows the device picked, on whatever floor it is.
    if (this._view === 'map' && this._pin && (changed.has('_pin') || changed.has('_view'))) this._room = floorOfDevice(this._views, this._pin) ?? this._room;
    // Light theme: quality-coloured text takes more of the text colour (see --mesh-ink in styles.ts).
    this.toggleAttribute('light', this.hass?.themes?.darkMode === false);
    if (!this.hass || !this._config) return;
    this._needLanguage();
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

  /** The language's pack (1.12). The first drawing waits for it a moment, so that the card does not start in English and then change. */
  private _needLanguage() {
    const lang = languageOf(this.hass, this._config!.language);
    if (ready(lang)) { loadLanguage(lang).then(() => { if (this._langShown !== this._locale) this.requestUpdate(); }); return; }
    if (this._langAsked === lang) return;
    this._langAsked = lang;
    this._langWait = !this.hasUpdated;
    const go = () => { this._langWait = false; this.requestUpdate(); };
    if (this._langWait) setTimeout(() => { if (this._langWait) go(); }, LANG_WAIT);
    loadLanguage(lang).then(go);
  }
  private _langAsked?: string;
  private _langShown?: string;
  private _langWait = false;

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

  protected override updated(changed: PropertyValues) {
    const dlg = this.renderRoot.querySelector('dialog.fs') as HTMLDialogElement | null;
    if (dlg && !dlg.open) dlg.showModal();
    const v = this.renderRoot.querySelector('.view');
    if (v !== this._roView) {
      if (this._roView) this._ro?.unobserve(this._roView);
      if (v) this._ro?.observe(v);
      this._roView = v;
    }
    this._drawTreeArcs();
    if (this._phone && this._view === 'map' && this._pin && changed.has('_pin')) this._aboveSheet();
    if (this._view === 'map' && this._pin && changed.has('_pin')) this._inSight();
  }

  /** Rooms on a phone: scrolls the picked device out from under its sheet. */
  private _aboveSheet() {
    const v = this.renderRoot.querySelector('.view'), sheet = this.renderRoot.querySelector('.sheet'), el = this.renderRoot.querySelector(`svg.rooms [data-id="${CSS.escape(this._pin!)}"]`);
    if (!v || !sheet || !el) return;
    const top = v.getBoundingClientRect().top, y = el.getBoundingClientRect(), end = sheet.getBoundingClientRect().top;
    if (y.bottom > end - 34 || y.top < top + 8) v.scrollTop += y.top - (top + Math.max(60, (end - top) * 0.45));
  }

  /** A floor arranged by hand can be wider than the card: brings the picked device in sight. */
  private _inSight() {
    const v = this.renderRoot.querySelector('.view.planned'), el = v?.querySelector(`svg.rooms [data-id="${CSS.escape(this._pin!)}"]`);
    if (!v || !el) return;
    const a = v.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (b.left < a.left + 30 || b.right > a.right - 30) v.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2;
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
      const rev = this._planRev, gdRev = this._gdRev, admin = this.hass.user?.is_admin !== false;
      const [reg, plans, gd] = await Promise.all([fetchRegistries(this.hass), admin ? readPlans(this.hass) : null, admin && !this._hidden('guide') && nets.includes('zigbee') ? readGuide(this.hass) : null]);
      // A failed read keeps what is shown; so does one that a save has overtaken.
      if (plans && rev === this._planRev) this._plans = plans;
      if (gd && gdRev === this._gdRev) this._gd = gd;
      // Each network is shown as soon as it arrives: a slow Matter server must not hold back Zigbee.
      await Promise.all(nets.map(async (n) => {
        const r = await loadNetwork(this.hass!, n, this._config!, reg, !!this._gd && this._gd.saved?.on !== false);
        if (r.graph) recordHistory(r.graph);
        if (r.graph && r.topo) {
          const v = { net: n, g: r.graph, topo: r.topo };
          recordParents(v);
          this._trend = { ...this._trend, [n]: { ...changesSince(v, this._config!), unstable: unstableDevices(v, this._config!) } };
        }
        const prev = this._state[n];
        this._state = { ...this._state, [n]: r.status === 'error' && prev?.graph ? { ...prev, status: 'error', error: r.error } : r };
      }));
      // A coordinator alone is shown for the starter guide only: not beside a network with devices, unless the guide was started.
      const z = this._state.zigbee?.graph;
      if (z && !this._gd?.saved?.on && z.nodes.size === z.rootIds.length && !z.others?.length && nets.some((n) => n !== 'zigbee' && this._state[n]?.graph))
        this._state = { ...this._state, zigbee: { status: 'error', error: { code: 'not_loaded', message: 'empty' } } };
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
      const s: Saved = { mode: this._mode, view: this._view, floor: this._floor, weak: this._weak, backups: this._backups, links: this._links, room: this._room };
      localStorage.setItem(this._storeKey, JSON.stringify(s));
    } catch {
      /* storage unavailable */
    }
  }
  private _set(p: { mode?: Mode; view?: ViewMode; room?: string; floor?: string | null; weak?: boolean; backups?: boolean; links?: boolean }) {
    if (p.mode !== undefined) this._mode = this._want = p.mode;
    if (p.view === 'map' && this._view !== 'map' && this._floor) this._room = this._floor; // it opens on the floor that was filtered
    if (p.view !== undefined) this._view = p.view;
    if (p.room !== undefined) this._room = p.room;
    if (p.floor !== undefined) this._floor = p.floor;
    if (p.weak !== undefined) this._weak = p.weak;
    if (p.backups !== undefined) this._backups = p.backups;
    if (p.links !== undefined) this._links = p.links;
    this._save();
  }

  private get _shown(): Network[] {
    return this._mode === 'both' ? this._nets : [this._mode];
  }
  private get _locale() { return localeOf(this.hass, this._config?.language); }
  // One formatter per language: building an Intl formatter per render costs ~10 ms.
  private _fmt?: { lang: string; f: Intl.DateTimeFormat };
  private _timeFmt() {
    const lang = this._locale;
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

  /** The floor filter; the Rooms view has its floor buttons instead. */
  private get _floorOn() { return this._view === 'map' ? null : this._floor; }
  private _roomCtx(t: Localize, views: NetView[]): ViewCtx['room'] {
    if (this._view !== 'map') return null;
    const tabs = floorTabs(views, t), arranger = this._arranging, all = this._viewsOf(this._nets);
    const floor = arranger?.floor ?? (tabs.find((f) => f.id === this._room) ?? tabs[0])?.id ?? '';
    return {
      pictureUrl: (id) => pictureUrl(this.hass, id), broken: this._badPics, onBroken: (id) => { this._badPics.add(id); this.requestUpdate(); },
      floor, all, arranger, plan: this._plans?.[floor], panel: this._wide && !this._hidden('info'),
      onArrange: this._plans && !this._phone && !this._hidden('arrange') && views.length ? () => this._arrange(floor, views, all) : undefined,
      onFloor: (id) => { this._pin = this._hover = this._area = null; if (this._phone) this._menu = null; this._set({ room: id }); },
    };
  }

  /** Arranging needs more room than a phone has: narrower, the card shows the floor as it was, and the changes wait. */
  private get _arranging() { return this._phone || this._view !== 'map' ? null : this._arr; }

  /** Starts from the floor as it is shown: as saved, or as the card arranged it. */
  private _arrange(floor: string, views: NetView[], all: NetView[]) {
    const ctx = () => this._ctx(localizer(this.hass, this._config!.language), this._views);
    const automatic = (snap: boolean) => automaticPlan(views, floor, ctx(), this._vw, this._vh, snap);
    const saved = this._plans?.[floor], c = ctx(), every = roomInputs(roomsOf(all, floor, c));
    const plan = saved ? only(complete(saved, every), roomInputs(roomsOf(views, floor, c)), saved) : automatic(true);
    this._pin = this._hover = this._area = this._menu = this._whatIf = null;
    this._lgOpen = this._cmp = false;
    // A picture is put in Home Assistant when the floor is saved, once, also when saving has to be tried again.
    const blobs = new Map<string, Blob>(), sent = new Map<string, string>(), hass = () => this.hass!;
    this._arr = new Arranger(floor, plan, new Set(every.map((r) => r.id)), {
      changed: () => this.requestUpdate(),
      automatic,
      picture: canKeep(this.hass) ? async (file) => {
        const { blob, ...p } = await preparePicture(file), id = URL.createObjectURL(blob);
        blobs.set(id, blob);
        return { id, ...p };
      } : undefined,
      save: async (p) => {
        const id = p?.pic?.id, blob = id && blobs.get(id);
        if (blob && !sent.has(id)) sent.set(id, await uploadPicture(hass(), blob));
        await this._savePlan(floor, blob ? { ...p!, pic: { ...p!.pic!, id: sent.get(id)! } } : p);
      },
      close: () => {
        this._arr = null;
        const used = new Set(Object.values(this._plans ?? {}).map((p) => p.pic?.id));
        for (const id of sent.values()) if (!used.has(id)) void deletePicture(hass(), id);
        for (const id of blobs.keys()) URL.revokeObjectURL(id);
        this.updateComplete.then(() => (this.renderRoot.querySelector('.nb.arrange') as HTMLElement | null)?.focus()); },
    });
    this.updateComplete.then(() => (this.renderRoot.querySelector('.arrbar .save') as HTMLElement | null)?.focus({ preventScroll: true }));
  }
  private async _savePlan(floor: string, plan: Plan | null) {
    // Rooms whose area was deleted are left out. Devices are not looked at: another card may show networks this one does not.
    const areas = this.hass!.areas;
    const next = await savePlan(this.hass!, floor, plan && tidy(plan, areas ? (id) => !id || id in areas : null));
    this._planRev++;
    this._plans = next;
  }

  // ---- starter guide (1.16) -------------------------------------------------------------------------------------
  /** The Zigbee network shown, where the guide can be used. */
  private _gdView(views: NetView[]) {
    return this._gd && !this._hidden('guide') && this.hass?.user?.is_admin !== false ? views.find((v) => v.net === 'zigbee') : undefined;
  }
  /** In use: started, or the network is small and the guide was never closed. */
  private _gdOn(views: NetView[]) {
    const v = this._gdView(views);
    return v && (this._gd!.saved ? this._gd!.saved.on : isSmall(v)) ? v : undefined;
  }
  /** Changes what is kept, at once here and then in Home Assistant, one write after the other. */
  private _gdSave(p: Partial<GuideSaved>) {
    const was = this._gd?.saved ?? { on: true, ticked: [], skipped: [] }, saved = { ...was, on: true, ...p };
    this._gdOpen ??= this._guideOpen; // opened by itself: stays open once something is kept
    this._gd = { saved };
    this._gdRev++;
    this._gdSaving = this._gdSaving.then(() => saveGuide(this.hass!, saved)).then(() => { this._gdErr = null; }, (e) => { this._gdErr = (e as { message?: string })?.message ?? String(e); });
  }
  private _gdStart() {
    this._gdSave({});
    this._gdStep = undefined;
    this._pin = this._hover = null;
    this._lgOpen = false;
    this._gdOpen = true;
    this._menu = this._hasPanel ? null : 'guide';
    this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.guidep .ghd[aria-expanded="true"], .guidep .ghd')?.focus({ preventScroll: true }));
  }
  private _guideCtx(t: Localize, views: NetView[]): GuideCtx | null {
    const v = this._gdOn(views);
    if (!v) return null;
    const saved = this._gd!.saved, base = this._hidden('baseline') || !this._base ? null : this._base.zigbee ? 'saved' : 'none';
    const steps = guideSteps(v, this._config!, { saved, wifi: wifiChannels(this._config!, this.hass?.states), baseline: base });
    const flip = (k: 'ticked' | 'skipped', id: StepId, on: boolean) => {
      const list = (saved?.[k] ?? []).filter((x) => x !== id);
      this._gdSave({ [k]: on ? [...list, id] : list });
      this._gdStep = on ? undefined : id;
    };
    return {
      steps, pic: this._gdPic, error: this._gdErr ? t('gd_failed', { msg: this._gdErr }) : this._baseErr, box: this._hasPanel && !this._guideOpen,
      open: this._gdStep === undefined ? progress(steps).next?.id ?? null : this._gdStep,
      shown: (s) => (s.kind === 'weak' ? this._weak : s.kind === 'area' ? this._area === s.id && this._view === 'map' : this._whatIf === s.id),
      onStep: (id) => (this._gdStep = id),
      onTick: (id, on) => flip('ticked', id, on),
      onSkip: (id, on) => flip('skipped', id, on),
      onPic: () => (this._gdPic = !this._gdPic),
      onBaseline: () => this._baseSave('zigbee', true, views),
      onShow: (s) => this._gdShow(s),
      onOpen: () => { this._gdStep = undefined; this._gdOpen = true; },
      onClose: () => { this._gdOpen = false; if (!saved) this._gdSave({}); },
      onStop: () => {
        this._gdSave({ on: false });
        this._gdOpen = undefined;
        if (this._menu === 'guide') this._menu = null;
        if (isSmall(v) && v.g.nodes.size === v.g.rootIds.length) void this._gdSaving.then(() => this._load()); // without the guide, a coordinator alone is not shown
      },
    };
  }
  /** The guide has the side panel: opened, or by itself on a small network until it is closed once. */
  private get _guideOpen() { return this._gdOpen ?? !this._gd?.saved; }
  private get _hasPanel() { return this._wide && !this._hidden('info'); }

  /** Shows what a step is about on the map, or clears it again. */
  private _gdShow(s: Show) {
    if (s.kind === 'weak') this._set({ weak: !this._weak });
    else if (s.kind === 'area') {
      const on = this._area === s.id && this._view === 'map';
      this._pin = this._hover = null;
      if (!on) this._set({ view: 'map', room: s.floor });
      this._area = on ? null : s.id;
    } else { this._pin = this._whatIf = s.id; }
    if (!this._hasPanel) this._menu = null;
  }

  private _ctx(t: Localize, views: NetView[]): ViewCtx {
    return {
      t, cfg: this._config!, phone: this._phone, lang: this._locale,
      hover: this._hover, pin: this._pin, floor: this._floorOn, weakOnly: this._weak, showBackups: this._backups, links: this._links, zoom: this._zoom, collapsed: this._collapsed,
      query: fold(this._q),
      area: this._area,
      whatIf: this._whatIfResult(views),
      floorColor: floorColorFn(views.map((v) => v.g), this._config!),
      onHover: (id) => { if (!this._phone && !(id && this._still)) this._hover = id; },
      onPin: (id) => { this._pin = id; this._hover = null; if (id !== this._whatIf) this._whatIf = null; if (id !== this._act?.id) this._act = null; },
      onWhatIf: (id) => {
        this._whatIf = id;
        if (!id) return;
        this._pin = id;
        this.updateComplete.then(() => this.renderRoot.querySelector(`.row[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
      },
      room: this._roomCtx(t, views),
      onArea: (id) => {
        this._area = id;
        if (this._view !== 'map') return;
        this._pin = this._hover = null;
        if (this._phone) this._menu = null;
        const room = id ? floorOfArea(views, id) : undefined;
        if (room !== undefined) this._set({ room });
      },
      guide: this._guideCtx(t, views),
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
    if (this._langWait) return html`<ha-card aria-busy="true" style="min-height:${this._compact ? '64px' : '240px'}"></ha-card>`;
    this._langShown = this._locale;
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
      <dialog class="fs" aria-label=${t('title')} @keydown=${this._fsKeys} @cancel=${(e: Event) => { e.preventDefault(); if (this._menu) this._closeMenu(); else this._closeFs(); }} @close=${() => this._closeFs()}>${this._full(t, '100%')}</dialog>`;
  }

  /** What a narrow card shows with layout auto (1.8): all networks, whatever the full card last showed. */
  private _summaryCard(t: Localize) {
    return renderSummary(this._viewsOf(this._nets), {
      t, cfg: this._config!, lang: this._locale, nets: this._nets, state: this._state,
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
      // The layout for the card's own width replaces the full-screen one first. On a phone the button is inside the menu: focus that menu's button.
      this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(this._phone && !this._summarised ? '[data-menu="more"]' : '.fsbtn, .sumopen')?.focus());
    }));
  }

  /** Escape steps back one thing at a time: menu, legend, search, selection or comparison, then full screen. Runs before the card's own keys. */
  private _fsKeys = {
    capture: true,
    handleEvent: (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (this._arranging) { e.preventDefault(); e.stopPropagation(); this._arranging.escape(); return; }
      const search = e.target instanceof HTMLInputElement && !!this._q;
      e.preventDefault();
      e.stopPropagation();
      if (this._menu) this._closeMenu();
      else if (this._lgOpen) this._lgOpen = false;
      else if (search) this._q = '';
      else if (this._pin || this._whatIf || this._cmp || this._baseAsk) { this._pin = this._hover = this._whatIf = this._baseAsk = null; this._cmp = false; }
      else this._closeFs();
    },
  };

  private _toggleLegend() {
    this._lgOpen = !this._lgOpen;
    if (!this._lgOpen) return;
    this._pin = this._hover = null;
    this._menu = null;
  }

  private _full(t: Localize, height: string) {
    const views = this._views;
    const c = this._ctx(t, views), arr = views.length ? this._arranging : null;
    const focus = this._pin ?? this._hover;
    const showInfo = !this._hidden('info');
    const lg = this._lgOpen && !this._hidden('legend') && views.length ? renderLegend(views, c, this._view, () => (this._lgOpen = false)) : null;
    const panel = this._hasPanel; // the overview has its place beside the map
    const guide = c.guide;
    const sidePanel = panel || (!!lg && this._wide);
    const over = this._menu === 'details' || (this._menu === 'guide' && guide) ? this._menu : null; // opened from a line above the map
    const details = over && !this._phone ? this._menuBody(over, t, views, c) : null;
    const sheet = this._phone && showInfo && this._pin ? html`<div class="sheet">${renderInfo(views, c, () => (this._pin = null))}</div>` : nothing;
    const under = sheet !== nothing && (this._view === 'tree' || this._view === 'map'); // the sheet leaves a strip of the tree free for the device's row
    return html`<ha-card style="height:${height}" class="${this._phone ? 'phone' : this._wide ? '' : 'mid'} ${this._hidden('legend') ? '' : 'haslg'}" @pointermove=${() => { this._still = false; }}
      @keydown=${(e: KeyboardEvent) => { if (e.key === 'Escape' && arr) { e.stopPropagation(); arr.escape(); } else if (e.key === 'Escape' && this._menu) { e.stopPropagation(); this._closeMenu(); } else if (e.key === 'Escape' && (this._cmp || this._baseAsk || this._lgOpen)) { this._cmp = this._lgOpen = false; this._baseAsk = null; } }}>
      <div class="top" ?inert=${!!arr}>
        ${this._bar(t, views, c)}
        ${this._chips(t, views, c)}
        ${guide && !panel ? guideLine(guide, c, this._menu === 'guide', () => this._toggleMenu('guide')) : nothing}
        ${panel || this._hidden('summary') ? nothing : this._status(t, views)}
        ${!this._hidden('notes') && (panel || this._hidden('summary')) ? this._notesLine(t, !panel) : nothing}
      </div>
      <div class="main">
        <div class="view ${this._view} ${c.room?.plan || arr ? 'planned' : ''} ${under ? 'under' : ''} ${this._zoom > 1 ? 'zoomed' : ''}" @click=${() => { if (this._drag?.moved) this._drag = undefined; else this._pin = null; }}
          @wheel=${this._onWheel} @pointerdown=${this._onGrab} @pointermove=${this._onDrag} @touchstart=${this._onPinch} @touchmove=${this._onPinch} @touchend=${this._onPinch}>
          ${this._banners(t)}
          ${this._body(views, c, t)}
          ${guide && views.length === 1 && views[0].g.nodes.size === views[0].g.rootIds.length ? html`<div class="firstday">${t('gd_first')}</div>` : nothing}
        </div>
        ${this._view === 'web' && views.length ? this._zoomer(t) : nothing}
        ${this._wheelHint && this._view === 'web' ? html`<div class="wheelhint" aria-hidden="true">${t('wheel_hint')}</div>` : nothing}
        ${sidePanel ? html`<aside class="side">${arr ? arr.panel(views, c) : lg ?? (guide && this._guideOpen && !this._pin ? renderGuide(guide, c, true) : renderInfo(views, c))}</aside>` : nothing}
        ${under ? sheet : nothing}
        ${this._phone ? this._legendButton(t, 'float') : nothing}
      </div>
      ${this._phone ? this._tabs(t) : nothing}
      ${lg && !sidePanel ? html`<div class=${this._phone ? 'sheet lgsheet' : 'overlay lgover'}>${lg}</div>` : nothing}
      ${details ? html`<div class="overlay ${over}" data-for=${over!}>${details}</div>` : nothing}
      ${showInfo && !lg && !details && !sidePanel && focus && !this._phone && !arr ? html`<div class="overlay">${renderInfo(views, c, () => { this._pin = this._hover = null; })}</div>` : nothing}
      ${under ? nothing : sheet}
      ${this._phone && this._menu && (this._menu !== 'guide' || guide) ? html`<div class="scrim" @click=${() => this._closeMenu()}></div>
        <div class="sheet msheet" data-for=${this._menu} role="group" aria-label=${this._menuTitle(this._menu, t)} @keydown=${this._menuKeys}>${this._menuBody(this._menu, t, views, c)}</div>` : nothing}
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

  // ---- top bar (1.9) --------------------------------------------------------------------------------------------
  /** One row: search and the pull-downs on wide cards; network buttons and icons on a phone, where the views are tabs below. */
  private _bar(t: Localize, views: NetView[], c: ViewCtx) {
    const phone = this._phone;
    const netSw = this._nets.length > 1 && !this._hidden('network_switch');
    const search = !this._hidden('search');
    const pull = (id: MenuId, val: unknown, cls = '') => this._pull(id, t, views, c, cls,
      html`<small>${this._menuTitle(id, t)}</small><span class="val">${val}</span>${id === 'show' && this._filters ? html`<span class="cnt">${this._filters}</span>` : nothing}${icon('down')}`);
    const net = () => pull('net', this._netName(t, this._mode), 'grow');
    const field = () => html`<label class="fld">${icon('search')}<input class="search" type="search" .value=${this._q} placeholder=${t('search')} aria-label=${t('search')}
      @input=${(e: Event) => (this._q = (e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => this._searchKey(e, views)}></label>`;
    const more = this._pull('more', t, views, c, 'sq', html`${icon('more', phone ? 21 : 18)}${this._mark ? html`<i class="dot"></i>` : nothing}`);
    const canShow = this._showItems.length > 0;
    if (phone) {
      const find = search && (this._find || !netSw);
      return html`<div class="tb topbar">
        ${find ? field() : !netSw ? html`<span class="sp"></span>` : this._nets.length > 2 || this._w < 350 ? net() : html`<div class="seg net" role="group" aria-label=${t('network')}>
          ${this._modes.map((n) => html`<button class=${this._mode === n ? 'on' : ''} aria-pressed=${this._mode === n} @click=${() => this._pickNet(n)}>${this._netName(t, n)}</button>`)}</div>`}
        ${search && netSw ? html`<button class="nb sq findbtn ${find ? 'open' : ''}" aria-label=${t(find ? 'close_search' : 'search')} aria-expanded=${find} @click=${() => this._toggleFind()}>${icon(find ? 'close' : 'search', 21)}</button>` : nothing}
        ${canShow ? this._pull('show', t, views, c, 'sq', html`${icon('sliders', 21)}${this._filters ? html`<span class="cnt">${this._filters}</span>` : nothing}`) : nothing}
        ${more}
        ${this._fs ? html`<button class="nb sq fsbtn" aria-label=${t('close')} @click=${() => this._closeFs()}>${icon('close', 21)}</button>` : nothing}
      </div>`;
    }
    const fsName = t(this._fs ? 'close' : 'full_screen');
    return html`<div class="tb topbar">
      ${search ? field() : nothing}
      ${netSw ? net() : nothing}
      ${this._hidden('view_switch') ? nothing : pull('view', html`${icon(this._view, 15)}${t(this._view)}`)}
      ${canShow ? pull('show', this._showLabel(t, views)) : nothing}
      <span class="sp"></span>
      ${this._legendButton(t)}
      ${this._hidden('full_screen') ? nothing : html`<button class="nb fsbtn" aria-label=${fsName} title=${fsName}
        @click=${() => { this._menu = null; if (this._fs) this._closeFs(); else this._fs = true; }}>${icon(this._fs ? 'close' : 'full')}<span class="txt">${fsName}</span></button>`}
      ${more}
    </div>`;
  }

  /** A button and, on anything wider than a phone, its menu below it. */
  private _pull(id: MenuId, t: Localize, views: NetView[], c: ViewCtx, cls: string, label: unknown) {
    const open = this._menu === id;
    const title = this._menuTitle(id, t);
    return html`<div class="dd ${cls}" @focusout=${(e: FocusEvent) => { if (!this._phone && this._menu === id && e.relatedTarget && !(e.currentTarget as Element).contains(e.relatedTarget as Node)) this._menu = null; }}>
      <button class="nb ${cls} ${open ? 'open' : ''}" data-menu=${id} aria-expanded=${open} aria-label=${cls === 'sq' ? title : nothing} title=${cls === 'sq' ? title : nothing}
        @click=${() => this._toggleMenu(id)}>${label}</button>
      ${open && !this._phone ? html`<div class="menu" data-for=${id} role="group" aria-label=${title} style="max-height:${Math.max(180, this._vh - 12)}px" @keydown=${this._menuKeys}>${this._menuBody(id, t, views, c)}</div>` : nothing}
    </div>`;
  }

  private _menuTitle(id: MenuId, t: Localize) {
    return t(({ net: 'network', view: 'view', show: 'show', more: 'more', details: 'details', guide: 'gd_title' } as const)[id]);
  }

  private _menuBody(id: MenuId, t: Localize, views: NetView[], c: ViewCtx) {
    const head = this._phone || id === 'details' || id === 'guide'
      ? html`<div class="mhead"><h4>${this._menuTitle(id, t)}</h4><button class="x" aria-label=${t('close')} @click=${() => this._closeMenu()}>✕</button></div>` : nothing;
    const body = id === 'net' ? this._modes.map((n) => this._choice(this._mode === n, NET_ICON[n], this._netName(t, n), nothing, () => this._pickNet(n)))
      : id === 'view' ? VIEWS.map((v) => this._choice(this._view === v, icon(v, 18), t(v), t(`${v}_sub` as Key), () => this._set({ view: v })))
      : id === 'show' ? this._showMenu(t, views, c)
      : id === 'more' ? this._moreMenu(t, views)
      : id === 'guide' ? (c.guide ? renderGuide(c.guide, c, false) : nothing)
      : html`${this._hidden('notes') ? nothing : this._notesLine(t, false)}${renderInfo(views, { ...c, pin: null, hover: null })}`;
    return html`${head}${body}`;
  }

  /** A row that picks one of several and closes the menu. */
  private _choice(on: boolean, mark: unknown, label: string, sub: unknown, pick: () => void) {
    return html`<button class="mr ${on ? 'on' : ''}" aria-pressed=${on} @click=${() => { pick(); this._still = true; this._closeMenu(); }}>${mark}<span class="g">${label}</span>${sub === nothing ? nothing : html`<em>${sub}</em>`}${on ? icon('check', 18) : nothing}</button>`;
  }

  private _switch(on: boolean, label: string, sub: unknown, toggle: () => void) {
    return html`<button class="mr" role="switch" aria-checked=${on} @click=${toggle}><span class="g">${label}</span>${sub === nothing ? nothing : html`<em>${sub}</em>`}<i class="tg ${on ? 'on' : ''}"></i></button>`;
  }

  /** The floor shown was arranged by hand: there is nothing for Rearrange to do. */
  private get _handmade() { return !!this._plans?.[this._roomCtx(localizer(this.hass, this._config!.language), this._views)?.floor ?? '']; }

  /** What Show offers in this view, after hide. */
  private get _showItems() {
    return [
      this._hidden('floor_filter') || this._view === 'map' ? '' : 'floors', this._hidden('weak_filter') ? '' : 'weak',
      this._view === 'circle' && !this._hidden('backups') ? 'backups' : '', this._view === 'tree' && !this._hidden('collapse') ? 'collapse' : '',
      (this._view === 'web' || this._view === 'columns') && !this._hidden('backups') ? 'links' : '', this._view === 'web' || (this._view === 'map' && !this._handmade) ? 'rearrange' : '',
    ].filter(Boolean);
  }

  private _showMenu(t: Localize, views: NetView[], c: ViewCtx) {
    const has = (k: string) => this._showItems.includes(k);
    return html`${has('floors') ? html`<h5>${t('floor')}</h5>
        ${this._choice(!this._floor, nothing, t('all_floors'), nothing, () => this._set({ floor: null }))}
        ${floorsOf(views.map((v) => v.g)).map((f) => this._choice(this._floor === f.id, html`<i class="fdot" style="background:${c.floorColor(f.id)}"></i>`, f.name, nothing, () => this._set({ floor: f.id })))}` : nothing}
      ${has('floors') && this._showItems.length > 1 ? html`<div class="hr"></div>` : nothing}
      ${has('weak') ? this._switch(this._weak, t('weak_links'), views.reduce((n, v) => n + v.topo.stats.weakUplinks, 0), () => this._set({ weak: !this._weak })) : nothing}
      ${has('backups') ? this._switch(this._backups, t('backup_links'), nothing, () => this._set({ backups: !this._backups })) : nothing}
      ${has('links') ? this._switch(this._links, t('backup_links'), nothing, () => this._set({ links: !this._links })) : nothing}
      ${has('rearrange') ? html`<button class="mr" @click=${() => { if (this._view === 'map') clearRooms(); else clearPlaces(this._shown); this._zoom = 1; this._closeMenu(); }}><span class="g">${t('rearrange')}</span></button>` : nothing}
      ${has('collapse') ? html`<button class="mr" @click=${() => this._collapseAll(views)}><span class="g">${t(this._collapsed.size ? 'expand_all' : 'collapse_all')}</span></button>` : nothing}`;
  }

  /** Things rarely needed: refresh, scans, full screen on a phone, and the sample for a wrong map. */
  private _moreMenu(t: Localize, views: NetView[]) {
    const admin = this.hass?.user?.is_admin !== false, scans = admin && !this._hidden('rescan');
    const last = this._lastLoad;
    const left = this._rescanLeft, time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const sample = this._hidden('notes') ? nothing : this._sampleBlock(t);
    return html`<button class="mr" @click=${() => { this._load(); this._closeMenu(); }}>${icon('refresh', 18)}<span class="g">${t('refresh')}</span>${last ? html`<em class="upd ${this._old ? 'stale' : ''}">${t('updated', { time: this._timeFmt().format(last) })}</em>` : nothing}</button>
      ${scans && this._shown.includes('zigbee')
        ? html`<button class="mr" ?disabled=${left !== 0} title=${this._z2m ? t('scan_tip') : nothing} @click=${() => this._rescan()}>${icon('scan', 18)}<span class="g">${
            left > 0 ? t(this._z2m ? 'scan_wait' : 'rescan_wait', { time }) : left < 0 ? t('rescan_failed') : t(this._z2m ? 'scan' : 'rescan_zigbee')}</span>${
            left ? nothing : html`<em>${this._z2m ? t('few_min') : t('about_min', { n: Math.max(1, Math.round(this._config!.zigbee.rescan_delay / 60)) })}</em>`}</button>`
        : nothing}
      ${scans && this._shown.includes('zwave') && this._state.zwave?.entryId
        ? html`<button class="mr ${this._zw === 'confirm' ? 'on' : ''}" title=${t('zw_rebuild_tip')} ?disabled=${this._zw === 'started'} @click=${() => this._rebuild()}>${icon('scan', 18)}<span class="g">${
            this._zw === 'confirm' ? t('zw_rebuild_confirm') : this._zw === 'started' ? t('zw_rebuild_started') : this._zw === 'failed' ? t('rescan_failed') : t('zw_rebuild')}</span></button>`
        : nothing}
      ${this._gdView(views) ? html`<button class="mr" @click=${() => this._gdStart()}>${icon('guide', 18)}<span class="g">${t('gd_title')}</span></button>` : nothing}
      ${this._phone && !this._fs && !this._hidden('full_screen')
        ? html`<button class="mr" @click=${() => { this._menu = null; this._fs = true; }}>${icon('full', 18)}<span class="g">${t('full_screen')}</span></button>` : nothing}
      ${sample === nothing ? nothing : html`<div class="hr"></div>${sample}`}`;
  }

  private _legendButton(t: Localize, cls = '') {
    return this._hidden('legend') ? nothing : html`<button class="nb lgbtn ${cls}" aria-label=${t('legend')} title=${t('legend')} aria-expanded=${this._lgOpen} @click=${() => this._toggleLegend()}>${icon('help', cls ? 18 : 16)}<span class="txt">${t('legend')}</span></button>`;
  }

  private _tabs(t: Localize) {
    return this._hidden('view_switch') ? nothing : html`<div class="vtabs" role="group" aria-label=${t('view')}>${VIEWS.map((v) => html`<button class=${this._view === v ? 'cur' : ''} aria-pressed=${this._view === v}
      @click=${() => this._set({ view: v })}>${icon(v, 22)}<span>${t(v)}</span></button>`)}</div>`;
  }

  /** Only while something is filtered: what is on, each with its undo. */
  private _chips(t: Localize, views: NetView[], c: ViewCtx) {
    const q = this._phone && !this._find && this._q && this._nets.length > 1 && !this._hidden('network_switch') ? this._q : ''; // the field with the text is closed
    if (!this._filters && !q) return nothing;
    const chip = (name: string, undo: () => void, mark: unknown = nothing) => html`<button class="pill on" aria-label=${t('filter_off', { name })} @click=${undo}>${mark}<span>${name}</span>${icon('close', 13)}</button>`;
    const on = this._floorOn, floor = on && floorsOf(views.map((v) => v.g)).find((f) => f.id === on);
    return html`<div class="tb chips">
      ${on ? chip(floor ? floor.name : on, () => this._set({ floor: null }), floor ? html`<i class="fdot" style="background:${c.floorColor(floor.id)}"></i>` : nothing) : nothing}
      ${this._area ? chip(this._areaName(views), () => (this._area = null)) : nothing}
      ${this._weak ? chip(t('weak_links'), () => this._set({ weak: false })) : nothing}
      ${q ? chip(`“${q}”`, () => (this._q = '')) : nothing}
      <button class="pill" @click=${() => this._clear()}>${t('clear')}</button>
      ${on && !this._weak && !this._area && !this._q && !this._phone ? html`<span class="upd">${t('paler_floors')}</span>` : nothing}
    </div>`;
  }

  /** One line where there is no side panel: what needs attention; tapping it opens the overview. */
  private _status(t: Localize, views: NetView[]) {
    if (!views.length) return nothing;
    const sum = (k: 'weakUplinks' | 'offline' | 'hidden' | 'orphans') => views.reduce((n, v) => n + v.topo.stats[k], 0);
    const weak = sum('weakUplinks'), offline = sum('offline');
    const bits = [weak ? t('weak_count', { n: weak }) : '', offline ? t('offline_count', { n: offline }) : ''].filter(Boolean);
    const ok = !bits.length && !sum('hidden') && !sum('orphans') && !views.some((v) => v.g.warnings.length) && !this._shown.some((n) => this._state[n]?.status === 'error');
    return html`<button class="stat ${ok ? 'ok' : ''}" data-menu="details" aria-expanded=${this._menu === 'details'} @click=${() => this._toggleMenu('details')}>
      ${icon(ok ? 'check' : 'warn', 17)}<b>${bits.join(' · ') || t(ok ? 'c_ok' : 'c_warn')}</b><span>${t('details')}</span>${icon('right', 17)}</button>`;
  }

  private get _modes(): Mode[] { return [...this._nets, 'both']; }
  private _netName(t: Localize, n: Mode) { return n === 'both' && this._nets.length > 2 ? t('all') : t(n); }
  private _pickNet(mode: Mode) { this._set({ mode }); this._pin = this._hover = null; }

  /** Filters on: floor, area, weak links. */
  private get _filters() { return [this._floorOn, this._area, this._weak].filter(Boolean).length; }
  private _showLabel(t: Localize, views: NetView[]) {
    const on = this._floorOn;
    if (on) return floorsOf(views.map((v) => v.g)).find((f) => f.id === on)?.name ?? on;
    return this._area ? this._areaName(views) : this._weak ? t('weak_links') : t('everything');
  }

  private get _lastLoad() {
    const times = this._shown.map((n) => this._state[n]?.fetchedAt?.getTime()).filter((d): d is number => !!d);
    return times.length ? new Date(Math.min(...times)) : null;
  }
  /** The data shown is older than three refreshes. */
  private get _old() { const l = this._lastLoad; return !!l && Date.now() - l.getTime() > 3 * this._config!.refresh_interval * 1000; }
  /** Marked on the ⋮ button while its menu is closed: a scan or rebuild is running, or the data is old. */
  private get _mark() { return this._rescanLeft !== 0 || !!this._zw || this._old; }

  private _toggleFind() {
    this._find = !this._find;
    this._menu = null;
    if (!this._find) this._q = '';
    this.updateComplete.then(() => (this.renderRoot.querySelector(this._find ? 'input.search' : '.findbtn') as HTMLElement | null)?.focus());
  }

  private _toggleMenu(id: MenuId) {
    if (this._menu === id) return this._closeMenu();
    this._menu = id;
    this._lgOpen = false;
    if (id === 'details') this._pin = this._hover = null;
    this.updateComplete.then(() => {
      const box = this.renderRoot.querySelector('[data-for]');
      (box?.querySelector<HTMLElement>('.mr[aria-pressed="true"]') ?? box?.querySelector<HTMLElement>('.mr, .x'))?.focus({ preventScroll: true });
      if (id === 'guide') box?.querySelector('.gstep.cur')?.scrollIntoView({ block: 'nearest' });
    });
  }

  /** Closes the menu and gives focus back to its button. */
  private _closeMenu() {
    const id = this._menu;
    this._menu = null;
    if (id) this.updateComplete.then(() => (this.renderRoot.querySelector(`[data-menu="${id}"]`) as HTMLElement | null)?.focus({ preventScroll: true }));
  }

  private _menuKeys = (e: KeyboardEvent) => {
    const rows = [...(e.currentTarget as Element).querySelectorAll<HTMLElement>('.mr:not([disabled])')];
    const i = rows.indexOf(e.target as HTMLElement);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : null;
    if (to === null || i < 0) return;
    e.preventDefault();
    rows[(to + rows.length) % rows.length].focus();
  };

  /** A press outside the menu closes it. On a phone the dimmed background does that, so the tap does not reach the map. */
  private _onDocDown = (e: Event) => {
    if (!this._menu || this._phone) return;
    if (!e.composedPath().some((n) => n instanceof HTMLElement && (n.dataset.for || n.dataset.menu) && this.renderRoot.contains(n))) this._menu = null;
  };
  /** Escape when focus has left the card, for example because the focused row was disabled. */
  private _onDocKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this._menu && !e.defaultPrevented) this._closeMenu();
  };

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
      if (this._phone) this._find = false;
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
    if (this._view !== 'tree') {
      const any = !filtering(c) || views.some((v) => treeRows(v, c).length > 0);
      const draw = { circle: renderCircle, web: renderWeb, columns: renderColumns, map: renderRooms }[this._view];
      return html`${draw(views, c, this._vw, this._vh)}${any ? nothing : this._noMatch(t)}`;
    }
    return html`<div class="treewrap"><svg class="arcs"></svg>${views.map((v) => renderTree(v, c, views.length > 1 ? t(v.net) : undefined))}</div>`;
  }

  private _noMatch(t: Localize) {
    return html`<div class="empty floating">${t('no_match')} <button class="pill" @click=${() => this._clear()}>${t('clear_filters')}</button></div>`;
  }

  // ---- zoom of the Web view (1.10) --------------------------------------------------------------------------------
  private _zoomer(t: Localize) {
    const b = (z: string, name: string, ic: IconName, off: boolean, go: () => void) => html`<button class="nb sq" data-z=${z} aria-label=${name} title=${name} ?disabled=${off} @click=${go}>${icon(ic, 18)}</button>`;
    return html`<div class="zoomer" role="group">
      ${b('in', t('zoom_in'), 'plus', this._zoom >= MAX_ZOOM, () => this._zoomTo(this._zoom * 1.5))}
      ${b('out', t('zoom_out'), 'minus', this._zoom <= 1, () => this._zoomTo(this._zoom / 1.5))}
      ${this._zoom > 1 ? b('fit', t('zoom_fit'), 'full', false, () => this._zoomTo(1)) : nothing}
    </div>`;
  }

  /** Enlarges the map, keeping the point at x, y of the window (the middle without them) where it is. */
  private _zoomTo(to: number, x?: number, y?: number) {
    const v = this.renderRoot.querySelector('.view') as HTMLElement | null;
    const z = Math.min(MAX_ZOOM, Math.max(1, to)), old = this._zoom;
    if (!v || z === old) return;
    const r = v.getBoundingClientRect();
    const cx = x === undefined ? r.width / 2 : x - r.left, cy = y === undefined ? r.height / 2 : y - r.top;
    const px = (v.scrollLeft + cx) / old, py = (v.scrollTop + cy) / old;
    this._zoom = z;
    this.updateComplete.then(() => { v.scrollLeft = px * z - cx; v.scrollTop = py * z - cy; });
  }

  /** Is there anything around the card for the wheel to scroll? A few pixels do not count. */
  private _pageScrolls(): boolean {
    if (this._fs || this._popup) return false;
    for (let n: Node | null = this; n; n = (n as Element).assignedSlot ?? n.parentNode ?? (n as ShadowRoot).host ?? null) {
      if (!(n instanceof Element) || n.scrollHeight <= n.clientHeight + 16) continue;
      const o = getComputedStyle(n).overflowY;
      if (n === document.scrollingElement ? o !== 'hidden' && o !== 'clip' : o === 'auto' || o === 'scroll') return true;
    }
    return false;
  }

  /** The wheel zooms the Web view. With the whole map in view on a page that scrolls it needs Ctrl, or nobody could scroll past the card. */
  private _onWheel = {
    passive: false,
    handleEvent: (e: WheelEvent) => {
      if (this._view !== 'web' || !e.deltaY) return;
      if (!(e.ctrlKey || e.metaKey || this._zoom > 1 || e.timeStamp - this._wheelAt < 300) && this._pageScrolls()) {
        clearTimeout(this._wheelHintTimer);
        this._wheelHint = true;
        this._wheelHintTimer = setTimeout(() => (this._wheelHint = false), 1500);
        return;
      }
      e.preventDefault();
      this._wheelAt = e.timeStamp;
      this._wheelHint = false;
      const px = e.deltaY * (e.deltaMode ? 33 : 1); // Firefox may count in lines
      this._zoomTo(this._zoom * Math.exp(-Math.max(-120, Math.min(120, px)) / 400), e.clientX, e.clientY);
    },
  };

  private _onPinch = {
    passive: false,
    handleEvent: (e: TouchEvent) => {
      if (this._view !== 'web') return;
      const [a, b] = e.touches;
      if (e.type === 'touchend' || !a || !b) { this._pinch = undefined; return; }
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      if (e.type === 'touchstart' || !this._pinch) { this._pinch = { d, zoom: this._zoom }; return; }
      e.preventDefault();
      this._zoomTo((this._pinch.zoom * d) / this._pinch.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    },
  };

  /** Dragging with the mouse moves the enlarged map; on a touch screen the browser does that. */
  private _onGrab = (e: PointerEvent) => {
    const v = e.currentTarget as HTMLElement;
    this._drag = this._view === 'web' && this._zoom > 1 && e.pointerType === 'mouse' && e.button === 0 ? { x: e.clientX, y: e.clientY, left: v.scrollLeft, top: v.scrollTop, moved: false } : undefined;
  };
  private _onDrag = (e: PointerEvent) => {
    const g = this._drag;
    if (!g || !(e.buttons & 1)) return;
    const v = e.currentTarget as HTMLElement, dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    if (!g.moved) { g.moved = true; v.setPointerCapture(e.pointerId); }
    v.scrollLeft = g.left - dx;
    v.scrollTop = g.top - dy;
  };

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
    description: 'Zigbee (ZHA or Zigbee2MQTT), Thread and Z-Wave mesh: tree, columns, circle, web and room views, routes, link quality and backups',
    preview: false,
    documentationURL: 'https://github.com/gekoul/mesh-network-card',
  });
}
console.info(`%c MESH-NETWORK-CARD %c ${VERSION} `, 'background:#2563d9;color:#fff;font-weight:700', 'background:#e8eefc;color:#2563d9');
