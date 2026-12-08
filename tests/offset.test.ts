import { describe, it, expect } from 'vitest';
import { offsets } from '../src/util';

describe('offset attribute', () => {
  it('reads one or two lengths, bare numbers as px', () => {
    expect(offsets(null)).toEqual(['24px', '24px']);
    expect(offsets('16')).toEqual(['16px', '16px']);
    expect(offsets(' 12px  2rem ')).toEqual(['12px', '2rem']);
    expect(offsets('-8 .5em')).toEqual(['-8px', '.5em']);
    expect(offsets('5% 3vh')).toEqual(['5%', '3vh']);
    expect(offsets('5.')).toEqual(['5px', '5px']);
  });
  it('falls back to the default for anything else', () => {
    for (const v of ['', 'red', '1px;}:host{display:none', '10px 20px 30px', 'calc(1px+2px)', '1e3px', '12pt', 'var(--x)', '12px}', '..5'])
      expect(offsets(v)).toEqual(['24px', '24px']);
  });
});
