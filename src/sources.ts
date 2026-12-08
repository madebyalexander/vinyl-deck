import { id3Size, parseID3, Tags } from './id3';

export interface Meta {
  kind: 'audio';
  title?: string; artist?: string; album?: string; cover?: string;
  src?: string; spotify?: string; url?: string; duration?: number;
}

const CHUNK = 262144;
/** Reads the ID3 tag at the start of an mp3 with a Range request; no tag or a CORS failure gives null. */
export async function readTags(url: string, signal?: AbortSignal): Promise<Tags | null> {
  try {
    const r = await fetch(url, { headers: { Range: `bytes=0-${CHUNK - 1}` }, signal });
    if (!r.ok) return null;
    let buf = new Uint8Array(await r.arrayBuffer());
    const need = id3Size(buf);
    if (r.status === 206 && need > buf.length && need < 16e6) {
      const r2 = await fetch(url, { headers: { Range: `bytes=${buf.length}-${need - 1}` }, signal });
      if (r2.status === 206) { const b2 = new Uint8Array(await r2.arrayBuffer()); const all = new Uint8Array(buf.length + b2.length); all.set(buf); all.set(b2, buf.length); buf = all; }
    }
    return parseID3(buf);
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    return null;
  }
}

/** Keyless iTunes Search: «artist title» → metadata, 600 px artwork and a 30 s preview. With `title`, only a song of that title counts. */
export async function itunes(term: string, signal?: AbortSignal, title?: string): Promise<Meta | null> {
  const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${title ? 10 : 1}`, { signal });
  const all: any[] = ((await r.json())?.results || []).filter((x: any) => x?.previewUrl);
  const bare = (s: string) => String(s || '').toLowerCase().replace(/\s+[-–]\s+.*$/, '').replace(/\s*[([].*$/, '').trim();
  const x = title ? all.find((x) => bare(x.trackName) === bare(title)) : all[0];
  return x ? fromItunes(x) : null;
}
function fromItunes(x: any): Meta {
  const page = String(x.trackViewUrl || '').replace(/[?&]uo=\d+/, '') || undefined;
  return {
    kind: 'audio', title: x.trackName, artist: x.artistName, album: x.collectionName,
    cover: String(x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.') || undefined,
    src: x.previewUrl, url: page,
  };
}


/** spotify:track:ID or an open.spotify.com link → spotify:type:ID */
export function spotifyUri(s: string): string | null {
  const m = /(track|episode|album|playlist|show)[/:]([A-Za-z0-9]{22})/.exec(s || '');
  return m ? `spotify:${m[1]}:${m[2]}` : null;
}
export async function spotifyMeta(uri: string): Promise<Partial<Meta>> {
  const [, type, id] = uri.split(':');
  try {
    const j = await (await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/${type}/${id}`)).json();
    return { title: j.title, cover: j.thumbnail_url, url: `https://open.spotify.com/${type}/${id}` };
  } catch { return {}; }
}
