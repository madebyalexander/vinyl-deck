/** The deck's states: idle → hover → loading → playing ⇄ paused → ended → (next track | hover | idle). Pure, no DOM. */
export type State = 'idle' | 'hover' | 'loading' | 'playing' | 'paused' | 'ended';
export type Ev = 'ENTER' | 'LEAVE' | 'TOGGLE' | 'LOADED' | 'ERROR' | 'PAUSE' | 'RESUME' | 'END' | 'STOP' | 'NEXT' | 'RETURNED';
export type Reason = 'end' | 'stop' | 'next';
export interface Ctx { hovered: boolean; hasNext: boolean; reason?: Reason }
export interface Step { state: State; ctx: Ctx; changed: boolean }

export function transition(s: State, e: Ev, ctx: Ctx): Step {
  const c: Ctx = { ...ctx };
  if (e === 'ENTER') c.hovered = true;
  if (e === 'LEAVE') c.hovered = false;
  const rest = (): State => (c.hovered ? 'hover' : 'idle');
  const to = (state: State): Step => ({ state, ctx: c, changed: state !== s });
  const end = (r: Reason) => { c.reason = r; return to('ended'); };
  switch (s) {
    case 'idle':
    case 'hover':
      if (e === 'ENTER' || e === 'LEAVE') return to(rest());
      if (e === 'TOGGLE' || e === 'RESUME') return to('loading');
      break;
    case 'loading':
      if (e === 'LOADED') return to('playing');
      if (e === 'ERROR' || e === 'STOP') return to(rest());
      break;
    case 'playing':
      if (e === 'TOGGLE' || e === 'PAUSE') return to('paused');
      if (e === 'END') return end('end');
      if (e === 'STOP') return end('stop');
      if (e === 'NEXT') return end('next');
      break;
    case 'paused':
      if (e === 'TOGGLE' || e === 'RESUME') return to('playing');
      if (e === 'STOP') return end('stop');
      if (e === 'NEXT') return end('next');
      break;
    case 'ended':
      if (e === 'RETURNED') {
        const next = c.reason !== 'stop' && c.hasNext;
        c.reason = undefined;
        return to(next ? 'loading' : rest());
      }
      break;
  }
  return { state: s, ctx: c, changed: false };
}
