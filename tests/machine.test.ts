import { describe, it, expect } from 'vitest';
import { transition, State, Ev, Ctx } from '../src/machine';

function run(events: Ev[], start: State = 'idle', ctx: Ctx = { hovered: false, hasNext: false }) {
  let s = start, c = ctx; const seen: State[] = [];
  for (const e of events) { const r = transition(s, e, c); s = r.state; c = r.ctx; seen.push(s); }
  return { s, c, seen };
}
describe('state machine', () => {
  it('runs the whole play cycle', () => {
    const { seen } = run(['ENTER', 'TOGGLE', 'LOADED', 'TOGGLE', 'TOGGLE', 'END', 'RETURNED']);
    expect(seen).toEqual(['hover', 'loading', 'playing', 'paused', 'playing', 'ended', 'hover']);
  });
  it('returns to idle when the pointer left', () => {
    expect(run(['ENTER', 'TOGGLE', 'LOADED', 'LEAVE', 'END', 'RETURNED']).s).toBe('idle');
  });
  it('loads the next track after the end of a playlist item, not after stop', () => {
    const c = { hovered: false, hasNext: true };
    expect(run(['TOGGLE', 'LOADED', 'END', 'RETURNED'], 'idle', c).s).toBe('loading');
    expect(run(['TOGGLE', 'LOADED', 'STOP', 'RETURNED'], 'idle', c).s).toBe('idle');
    expect(run(['TOGGLE', 'LOADED', 'NEXT', 'RETURNED'], 'idle', c).s).toBe('loading');
  });
  it('stops from paused and cancels loading', () => {
    expect(run(['TOGGLE', 'LOADED', 'PAUSE', 'STOP']).c.reason).toBe('stop');
    expect(run(['ENTER', 'TOGGLE', 'STOP']).s).toBe('hover');
    expect(run(['TOGGLE', 'ERROR']).s).toBe('idle');
  });
  it('ignores events that do not apply', () => {
    for (const e of ['LOADED', 'END', 'PAUSE', 'RETURNED'] as Ev[]) expect(transition('idle', e, { hovered: false, hasNext: false }).changed).toBe(false);
    expect(transition('loading', 'TOGGLE', { hovered: true, hasNext: false }).state).toBe('loading');
  });
});
