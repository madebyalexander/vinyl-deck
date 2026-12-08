import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseID3, id3Size } from '../src/id3';

const syncsafe = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const utf16 = (s: string) => [0xff, 0xfe, ...[...s].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])];
function tag(ver: 3 | 4, frames: [string, number[]][], flags = 0) {
  const body = frames.flatMap(([id, d]) => [...ascii(id), ...(ver === 4 ? syncsafe(d.length) : be32(d.length)), 0, 0, ...d]);
  return new Uint8Array([...ascii('ID3'), ver, 0, flags, ...syncsafe(body.length), ...body, 0xff, 0xfb, 0x90]);
}
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9];

describe('ID3', () => {
  it('reads v2.3 text in latin1 and UTF-16, and the front cover', () => {
    const b = tag(3, [
      ['TIT2', [0, ...ascii('Caf'), 0xe9]],
      ['TPE1', [1, ...utf16('Ann & Bob'), 0, 0]],
      ['APIC', [0, ...ascii('image/png'), 0, 0, ...ascii('other'), 0, 0x89, 0x50]],
      ['APIC', [0, ...ascii('image/jpeg'), 0, 3, ...ascii('front'), 0, ...JPEG]],
    ]);
    const t = parseID3(b)!;
    expect(t.title).toBe('Café');
    expect(t.artist).toBe('Ann & Bob');
    expect(t.picture?.type).toBe(3);
    expect(t.picture?.mime).toBe('image/jpeg');
    expect([...t.picture!.data]).toEqual(JPEG);
    expect(id3Size(b)).toBe(b.length - 3);
  });
  it('reads v2.4 UTF-8 with syncsafe frame sizes and multiple values', () => {
    const t = parseID3(tag(4, [['TALB', [3, ...new TextEncoder().encode('Ünïcode')]], ['TPE1', [3, ...ascii('A'), 0, ...ascii('B')]]]))!;
    expect(t.album).toBe('Ünïcode');
    expect(t.artist).toBe('A, B');
  });
  it('handles a missing tag and a cut-off buffer', () => {
    expect(parseID3(new Uint8Array([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    const b = tag(3, [['TIT2', [0, ...ascii('Long title here')]]]);
    expect(parseID3(b.subarray(0, 20))?.title).toBeUndefined();
  });
  it('reads the demo track made by ffmpeg', () => {
    const f = new URL('../demo/media/low-tide.mp3', import.meta.url);
    if (!existsSync(f)) return;
    const t = parseID3(readFileSync(f))!;
    expect(t.title).toBe('Low Tide');
    expect(t.artist).toBe('vinyl-deck');
    expect(t.picture?.data.length).toBeGreaterThan(1000);
  });
});
