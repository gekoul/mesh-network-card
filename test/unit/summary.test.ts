import { describe, expect, it } from 'vitest';
import { normaliseConfig } from '../../src/config';
import { attention, narrowNext } from '../../src/views/summary';
import { cfg } from '../helpers';
import { mini } from './mini';

const topo = (v: ReturnType<typeof mini>, hidden: string[] = []) => { (v.topo as { hidden: string[] }).hidden = hidden; return v; };

describe('attention: what the summary lists', () => {
  const zigbee = topo(mini('zigbee', [
    { id: 'c', role: 'root' },
    { id: 'good', role: 'router', parent: 'c', raw: 200 },
    { id: 'fair', role: 'router', parent: 'c', raw: 100 },
    { id: 'poorEnd', role: 'end', parent: 'good', raw: 10 },
    { id: 'poorRouter', role: 'router', parent: 'c', raw: 60 },
    { id: 'offEnd', role: 'end', parent: 'good', raw: 20, available: false },
    { id: 'offRouter', role: 'router', parent: 'c', raw: 180, available: false },
    { id: 'lost', role: 'router' },
  ]), ['lost']);

  it('lists offline, then unreachable, then poor; routers before end devices; each device once', () => {
    expect(attention([zigbee], cfg).map((a) => [a.id, a.kind])).toEqual([
      ['offRouter', 'offline'], ['offEnd', 'offline'], ['lost', 'hidden'], ['poorRouter', 'poor'], ['poorEnd', 'poor'],
    ]);
  });

  it('is empty when every link is good or fair', () => {
    expect(attention([topo(mini('thread', [{ id: 'br', role: 'root' }, { id: 'a', role: 'router', parent: 'br', raw: 2 }]))], cfg)).toEqual([]);
  });

  it('covers every network, the most serious first', () => {
    const thread = topo(mini('thread', [{ id: 'br', role: 'root' }, { id: 't', role: 'router', parent: 'br', raw: 1, available: false }]));
    expect(attention([zigbee, thread], cfg).slice(0, 2).map((a) => a.id).sort()).toEqual(['offRouter', 't']);
  });

  it('counts an offline border router', () => {
    expect(attention([topo(mini('thread', [{ id: 'br', role: 'root', available: false }]))], cfg).map((a) => a.id)).toEqual(['br']);
  });
});

describe('narrow or wide', () => {
  it('turns narrow below 600 px and wide again only from 640 px, so a scrollbar cannot make it flip back and forth', () => {
    expect(narrowNext(true, 599)).toBe(true);
    expect(narrowNext(false, 599)).toBe(true);
    expect(narrowNext(true, 615)).toBe(true);
    expect(narrowNext(false, 615)).toBe(false);
    expect(narrowNext(true, 640)).toBe(false);
  });
  it('keeps its state while the card is hidden (width 0)', () => {
    expect(narrowNext(false, 0)).toBe(false);
    expect(narrowNext(true, 0)).toBe(true);
  });
});

describe('layout option', () => {
  it('accepts auto; a card without the option stays full', () => {
    expect(normaliseConfig({ layout: 'auto' }).config.layout).toBe('auto');
    expect(normaliseConfig({}).config.layout).toBe('full');
  });
});
