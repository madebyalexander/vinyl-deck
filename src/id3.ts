/** A small ID3v2 (2.2 / 2.3 / 2.4) reader: title, artist, album and the cover picture. */
export interface Picture { mime: string; type: number; data: Uint8Array }
export interface Tags { version: number; title?: string; artist?: string; album?: string; picture?: Picture }

const bytes = (x: ArrayBuffer | Uint8Array) => (x instanceof Uint8Array ? x : new Uint8Array(x));
const ss = (b: Uint8Array, o: number) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
const u32 = (b: Uint8Array, o: number) => b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);

/** Whole tag length in bytes (header + body + footer), 0 when the data doesn't start with a tag. */
export function id3Size(input: ArrayBuffer | Uint8Array): number {
  const b = bytes(input);
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0;
  return 10 + ss(b, 6) + (b[5] & 0x10 ? 10 : 0);
}

function deunsync(b: Uint8Array) {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) { out[j++] = b[i]; if (b[i] === 0xff && b[i + 1] === 0) i++; }
  return out.subarray(0, j);
}
const dec = (label: string, b: Uint8Array) => { try { return new TextDecoder(label).decode(b); } catch { return ''; } };
function decode(b: Uint8Array, enc: number) {
  if (enc === 1) {
    if (b[0] === 0xfe && b[1] === 0xff) return dec('utf-16be', b.subarray(2));
    if (b[0] === 0xff && b[1] === 0xfe) return dec('utf-16le', b.subarray(2));
    return dec('utf-16le', b);
  }
  return dec(enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1', b);
}
const clean = (s: string) => s.split('\u0000').map((x) => x.replace(/^﻿/, '').trim()).filter(Boolean).join(', ') || undefined;
const text = (d: Uint8Array) => clean(decode(d.subarray(1), d[0]));
/** index just past a string terminator from i (two zero bytes for UTF-16) */
function term(d: Uint8Array, i: number, enc: number) {
  if (enc === 1 || enc === 2) { for (; i + 1 < d.length; i += 2) if (d[i] === 0 && d[i + 1] === 0) return i + 2; return d.length; }
  const z = d.indexOf(0, i);
  return z < 0 ? d.length : z + 1;
}
function picture(d: Uint8Array, ver: number): Picture | undefined {
  const enc = d[0];
  let i: number, mime: string;
  if (ver === 2) { mime = String.fromCharCode(d[1], d[2], d[3]).toUpperCase() === 'PNG' ? 'image/png' : 'image/jpeg'; i = 4; }
  else {
    const z = d.indexOf(0, 1);
    if (z < 0) return;
    mime = dec('latin1', d.subarray(1, z)).trim().toLowerCase() || 'image/jpeg';
    if (!mime.includes('/')) mime = 'image/' + (mime === 'jpg' ? 'jpeg' : mime);
    i = z + 1;
  }
  const type = d[i++];
  i = term(d, i, enc);
  return i < d.length ? { mime, type, data: d.subarray(i) } : undefined;
}

export function parseID3(input: ArrayBuffer | Uint8Array): Tags | null {
  const all = bytes(input);
  if (!id3Size(all)) return null;
  const ver = all[3], flags = all[5];
  if (ver < 2 || ver > 4) return null;
  let b = all.subarray(10, Math.min(all.length, 10 + ss(all, 6)));
  if (flags & 0x80 && ver < 4) b = deunsync(b);
  let o = flags & 0x40 && ver > 2 ? (ver === 4 ? ss(b, 0) : u32(b, 0) + 4) : 0;
  const tags: Tags = { version: ver };
  const idLen = ver === 2 ? 3 : 4, hdr = ver === 2 ? 6 : 10;
  while (o + hdr <= b.length) {
    const id = String.fromCharCode(...b.subarray(o, o + idLen));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const size = ver === 2 ? (b[o + 3] << 16) | (b[o + 4] << 8) | b[o + 5] : ver === 4 ? ss(b, o + 4) : u32(b, o + 4);
    const ff = ver === 2 ? 0 : b[o + 9];
    let d = b.subarray(o + hdr, o + hdr + size);
    o += hdr + size;
    if (ver === 3 && ff & 0xc0) continue; // compressed / encrypted
    if (ver === 4) {
      if (ff & 0x0c) continue;
      if (ff & 0x40) d = d.subarray(1);
      if (ff & 0x01) d = d.subarray(4);
      if (ff & 0x02) d = deunsync(d);
    }
    if (!d.length) continue;
    switch (id) {
      case 'TIT2': case 'TT2': tags.title ??= text(d); break;
      case 'TPE1': case 'TP1': tags.artist ??= text(d); break;
      case 'TALB': case 'TAL': tags.album ??= text(d); break;
      case 'APIC': case 'PIC': {
        const p = picture(d, ver);
        if (p && (!tags.picture || (p.type === 3 && tags.picture.type !== 3))) tags.picture = p;
      }
    }
  }
  return tags;
}
