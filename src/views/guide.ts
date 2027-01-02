// The starter guide beside the map (1.16): the steps with their marks, the box it shrinks to in the overview, and the line above
// the map where there is no side panel.
import { html, nothing, svg } from 'lit';
import type { Key } from '../localize';
import { progress, type GroupId, type Msg, type Show, type Step, type StepId } from '../guide';
import type { ViewCtx } from './common';
import { icon } from './icons';

export interface GuideCtx {
  steps: Step[];
  /** The step that is open. */
  open: StepId | null;
  /** The drawing of the coordinator step is shown. */
  pic: boolean;
  /** The box in the overview: where the side panel is, while the guide itself is closed. */
  box: boolean;
  error: string | null;
  shown: (s: Show) => boolean;
  onStep: (id: StepId | null) => void;
  onTick: (id: StepId, on: boolean) => void;
  onSkip: (id: StepId, on: boolean) => void;
  onShow: (s: Show) => void;
  onPic: () => void;
  onBaseline: () => void;
  onOpen: () => void;
  onClose: () => void;
  onStop: () => void;
}
type C = Pick<ViewCtx, 't'>;
const say = (c: C, m: Msg) => c.t(m.key, m.params);
const title = (s: Step) => `gd_${s.id}` as Key;
const count = (g: GuideCtx, c: C) => { const p = progress(g.steps); return c.t('f_of', { n: p.done, m: p.total }); };

const bar = (g: GuideCtx) => html`<div class="gbar" aria-hidden="true">${g.steps.filter((s) => s.state !== 'skipped' && s.state !== 'na').map((s) => html`<i class=${s.state}></i>`)}</div>`;
const mark = (s: Step, next: boolean) => html`<i class="gmark ${s.yours ? 'yours' : ''} ${s.state} ${next ? 'next' : ''}" aria-hidden="true">${s.state === 'done' ? icon('check', 14) : s.state === 'problem' ? '!' : nothing}</i>`;

/** `panel`: with its own heading; a sheet or overlay has one already. */
export function renderGuide(g: GuideCtx, c: C, panel: boolean) {
  const next = progress(g.steps).next?.id;
  const groups: GroupId[] = ['start', 'backbone', 'rest'];
  return html`<div class="info guidep">
    ${panel ? html`<div class="ghead"><h4>${c.t('gd_title')}</h4><span>${count(g, c)}</span><button class="x" aria-label=${c.t('close')} @click=${g.onClose}>✕</button></div>` : html`<div class="ghead"><span>${count(g, c)}</span></div>`}
    ${bar(g)}
    <div class="gkey"><span><i class="gmark"></i>${c.t('gd_auto')}</span><span><i class="gmark yours"></i>${c.t('gd_you')}</span></div>
    ${next ? nothing : html`<div class="gall" role="status">${c.t('gd_all')}</div>`}
    ${g.error ? html`<div class="warn" role="alert">${g.error}</div>` : nothing}
    ${groups.map((id) => html`<div class="k">${c.t(`gd_${id}` as Key)}</div>${g.steps.filter((s) => s.group === id && s.state !== 'na').map((s) => step(s, g, c, s.id === next))}`)}
    <div class="gstop"><button class="pill" title=${c.t('gd_stop_tip')} @click=${g.onStop}>${c.t('gd_stop')}</button></div>
  </div>`;
}

function step(s: Step, g: GuideCtx, c: C, next: boolean) {
  const open = g.open === s.id;
  return html`<div class="gstep ${open ? 'cur' : ''}" data-step=${s.id} data-state=${s.state}>
    <button class="ghd" aria-expanded=${open} @click=${() => g.onStep(open ? null : s.id)}>${mark(s, next)}<span class="g">${c.t(title(s))}<span class="sr">, ${c.t(`gd_s_${s.state}` as Key)}</span></span>${
      s.state === 'skipped' ? html`<em>${c.t('gd_s_skipped')}</em>` : s.note ? html`<em>${say(c, s.note)}</em>` : nothing}</button>
    ${open ? body(s, g, c) : nothing}</div>`;
}

function body(s: Step, g: GuideCtx, c: C) {
  const btn = (label: Key, go: () => void, cls = '') => html`<button class="nb ${cls}" @click=${go}>${cls === 'go' && s.yours ? icon('check', 15) : nothing}${c.t(label)}</button>`;
  const todo = s.state === 'todo' || s.state === 'problem';
  return html`<div class="gbody"><p>${say(c, s.text)}</p>
    ${s.id === 'place' && g.pic ? picture(c) : nothing}
    <div class="gacts">
      ${s.yours && todo ? btn('gd_done_btn', () => g.onTick(s.id, true), 'go') : nothing}
      ${s.yours && s.state === 'done' ? btn('gd_undone_btn', () => g.onTick(s.id, false)) : nothing}
      ${s.id === 'baseline' && todo ? btn('base_save', g.onBaseline, 'go') : nothing}
      ${s.show && s.state !== 'skipped' ? btn(g.shown(s.show) ? 'gd_unshow' : 'gd_show', () => g.onShow(s.show!), 'go') : nothing}
      ${s.id === 'place' ? btn(g.pic ? 'gd_pic_hide' : 'gd_pic', g.onPic) : nothing}
      ${todo ? btn('gd_skip', () => g.onSkip(s.id, true)) : s.state === 'skipped' ? btn('gd_unskip', () => g.onSkip(s.id, false)) : nothing}
    </div></div>`;
}

/** The coordinator on a cable, between the computer and the Wi-Fi router. */
function picture(c: C) {
  return html`<svg class="gpic" viewBox="0 0 270 128" role="img" aria-label=${c.t('gd_place_why')}>${svg`
    <rect class="gp" x="14" y="34" width="62" height="46" rx="5"/><path class="gp" d="M24 46h26M24 55h17M35 90h20M45 80v10"/>
    <path class="gp on" d="M76 66c26 0 20 32 38 32s8-26 21-34"/><rect class="gp on" x="127" y="28" width="16" height="36" rx="5"/><circle class="gp dot" cx="135" cy="39" r="2.6"/>
    <rect class="gp" x="199" y="58" width="56" height="22" rx="5"/><path class="gp" d="M209 58V36M245 58V36M217 44q10-8 20 0M221 50q6-4 12 0"/>
    <text x="45" y="104">${c.t('gd_pic_pc')}</text><text class="on" x="135" y="18">${c.t('gd_pic_coord')}</text><text x="227" y="96">${c.t('gd_pic_wifi')}</text><text x="128" y="121">${c.t('gd_pic_cable')}</text>`}</svg>`;
}

/** What the guide shrinks to in the overview: how far it is, and the step to look at. */
export function guideBox(g: GuideCtx, c: C) {
  const { next } = progress(g.steps);
  return html`<button class="gbox" @click=${g.onOpen}><span class="ghead"><b>${c.t('gd_title')}</b><span>${count(g, c)}</span>${icon('right', 17)}</span>${bar(g)}
    ${next ? html`<span class="gnext">${mark(next, true)}<span><b>${c.t(title(next))}</b>${next.state === 'problem' ? html`<span>${say(c, next.text)}</span>` : nothing}</span></span>` : html`<span class="gnext">${c.t('gd_all')}</span>`}</button>`;
}

/** One line above the map where there is no side panel; nothing once all is in place. */
export function guideLine(g: GuideCtx, c: C, open: boolean, toggle: () => void) {
  const { next } = progress(g.steps);
  return next ? html`<button class="stat gline ${next.state}" data-menu="guide" aria-expanded=${open} @click=${toggle}>${mark(next, true)}<b>${next.state === 'problem' ? `${c.t(title(next))}: ${c.t('gd_s_problem')}` : c.t('gd_next', { step: c.t(title(next)) })}</b><span>${count(g, c)}</span>${icon('right', 17)}</button>` : nothing;
}
