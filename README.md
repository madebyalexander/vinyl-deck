# vinyl-deck

<a href="https://vinyl-deck.pages.dev"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/madebyalexander/vinyl-deck/main/docs/demo-dark.jpg?v=3">
  <img src="https://raw.githubusercontent.com/madebyalexander/vinyl-deck/main/docs/demo-light.jpg?v=3" alt="The vinyl-deck demo: the turntable with its click to play hint, and the options panel">
</picture></a>

A small photoreal turntable that sits in the corner of your page and plays a track. Hover it and the tonearm swings over; click it and the record drops, spins up and the needle lands. One custom element, zero runtime dependencies, about 18 kB gzipped.

**[Live demo →](https://vinyl-deck.pages.dev)** Try every option and copy the code.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/vinyl-deck@0.1/dist/vinyl-deck.js"></script>
<vinyl-deck src="/music/track.mp3"></vinyl-deck>
```

Title, artist, album and cover are read from the mp3's ID3 tags. Run `npm run demo` to see every option live.

## Install

```sh
npm i vinyl-deck
```

```js
import 'vinyl-deck'; // defines <vinyl-deck>
```

A single-file build for a plain `<script>` tag (no modules) is in `dist/vinyl-deck.iife.js`:

```html
<script src="https://cdn.jsdelivr.net/npm/vinyl-deck@0.1/dist/vinyl-deck.iife.js"></script>
```

The deck images and sounds are loaded from the `assets/` and `sfx/` folders next to the script. If you copy `dist/` elsewhere, keep those folders beside the script, or point `assets="…"` at the deck images.

## Sources

| Attribute | What it does |
| --- | --- |
| `src` | An audio file. ID3v2 tags fill in title, artist, album and cover. |
| `cover`, `title`, `artist`, `album` | Override or supply the tags. |
| `spotify="https://open.spotify.com/track/…"` | Finds the same song on iTunes (by its title, plus `artist` if you set it) and plays its 30 s preview in the deck's own pill. No Spotify embed is shown. If no match is found, the hint says «track not found». |
| `playlist='[{"src":"a.mp3"},{"track":"Artist Title"}]'` | Several tracks, as JSON. Each item takes the same keys as above. Use `next()` to skip. |

## Options

The hint starts as the «click to play» pill on hover, then shows now playing for 3 s from the click (cover, title, artist · time, progress ring).

| Attribute | Values | Default |
| --- | --- | --- |
| `hint-motion` | `rise`, `stagger`, `bloom`, `spring`, `mask` | `rise` |
| `hint-gap` | px, `0`–`80`: the gap between the ring tooltip's arrow and the deck's edge, the same at any size; never into the deck | `20` |
| `time-digits` | `instant`, `roll`, `blur`, `drop`, `flip` | `instant` |
| `play-icon` | `on`, `off` (a ▶ glyph in the «click to play» pill) | `off` |
| `click-sound` | `classic`, `tap`, `tick`, `force`, `pop`, `key`, `off` | `classic` |
| `sound` | `on`, `off` (all deck sounds: clicks, needle, run-out groove) | `on` |
| `volume` | `0`–`100`: the music only; the deck's own sounds follow `sound` (iOS Safari keeps the music at full volume) | `15` |
| `copy` | Text of the idle hint | `click to play` |
| `corner` | `bottom-right`, `bottom-left`, `top-right`, `top-left` | `bottom-right` |
| `offset` | Distance from the corner: `24px`, or `24px 32px` (x y) | `24px` |
| `size` | Deck width in px, `60`–`400`; below 180 the hint keeps its 180 px scale so its text stays readable, and still sits on the deck | `200` |
| `finish` | Deck image set | `graphite` |
| `shadow` | `on`, `off` (the floor shadow under the deck and the hints' drop shadows; the tonearm's own shadow stays) | `on` |
| `theme` | Hint look: `light` (black pill, for light pages), `dark` (graphite pill for dark pages) or `auto` (follows the visitor's colour scheme) | `light` |
| `assets` | URL of a folder with the deck images and `manifest.json` | next to the script |

CSS custom property: `--vd-label-brightness` (default `0.7`) dims the cover printed on the record label.

```css
vinyl-deck { --vd-label-brightness: .85; }
```

## Behaviour

- **Hover**: the arm lifts and swings over the platter.
- **Click**: the record lands, spins up, the needle drops, the song plays.
- **Click while playing**: pause. The needle lifts where it is, the record coasts to a stop, the time freezes and the progress ring holds.
- **Click while paused**: the needle drops back into the same groove and the song continues.
- **End**: a couple of run-out-groove turns, then the record slows, the arm returns and the record fades.
- **Keyboard**: the deck is focusable; `Space` or `Enter` plays and pauses, `Esc` stops. Keys only act while the deck has focus.
- **Media keys and lock screen** via the Media Session API.
- **Reduced motion**: with `prefers-reduced-motion: reduce` the arm and record jump to their poses and hints don't animate.
- **Screen readers**: the deck is a button with a live label (`Play Low Tide by …`, `Pause …`) and announces state changes.

## JavaScript API

```js
const deck = document.querySelector('vinyl-deck');
deck.play(); deck.pause(); deck.toggle(); deck.stop(); deck.next();
deck.currentTime = 30;       // seek (seconds)
deck.duration;               // seconds, 0 until known
deck.state;                  // 'idle' | 'hover' | 'loading' | 'playing' | 'paused' | 'ended'
deck.nowPlaying;             // { title, artist, album, cover, src, … }
deck.playlist = [{ src: 'a.mp3' }, { src: 'b.mp3' }];
deck.trackIndex;
```

Events (all bubble and cross shadow roots):

| Event | `detail` |
| --- | --- |
| `statechange` | `{ state, prev }` |
| `play`, `ended` | `{ track }` |
| `pause` | `{ track, currentTime }` |
| `trackchange` | `{ track, index }` |
| `timeupdate` | `{ currentTime, duration }` (every 250 ms while playing) |
| `error` | `{ error, message }` |

## Frameworks and site builders

### React and Next.js

The element registers itself in the browser only, so load it in an effect:

```tsx
'use client';
import { useEffect } from 'react';
import type {} from 'vinyl-deck/react'; // JSX types for <vinyl-deck>

export function Deck() {
  useEffect(() => { import('vinyl-deck'); }, []);
  return <vinyl-deck src="/music/track.mp3" />;
}
```

React 19 passes props to custom elements as properties, and the element reads both. For events, add a listener on a ref (`ref.current.addEventListener('trackchange', …)`).

### Framer

Add a Code Component:

```tsx
import { useEffect } from 'react';

export default function VinylDeck(props: { src: string }) {
  useEffect(() => { import('https://cdn.jsdelivr.net/npm/vinyl-deck@0.1/dist/vinyl-deck.js'); }, []);
  // @ts-ignore custom element
  return <vinyl-deck src={props.src} />;
}
```

The deck positions itself in the viewport corner, so the component's own frame can be any size.

### Webflow, Tilda, WordPress, Squarespace

Paste into the site-wide custom code (before `</body>`), or into an embed or HTML block:

```html
<script src="https://cdn.jsdelivr.net/npm/vinyl-deck@0.1/dist/vinyl-deck.iife.js"></script>
<vinyl-deck src="https://example.com/music/track.mp3"></vinyl-deck>
```

Upload your mp3 to the builder's media library and use its URL. If the file lives on another domain, that server must allow CORS for the ID3 tags to be read; otherwise pass `title`, `artist` and `cover` yourself.

## Development

```sh
npm install
npm run demo        # build and serve the demo at http://localhost:5178/demo/
npm test            # unit tests (vitest)
npm run check       # headless browser walk-through of every state; prints failures and one pass line
npm run size        # bundle and asset sizes
```

`npm run check` needs Google Chrome or Chromium installed.

The demo page draws the deck large, so it uses its own XL image set in `demo/assets/graphite-xl` (rendered at 3× the stage from the same Blender scene, same `manifest.json` contract, not part of the npm package). Rebuild it with `XS=3 ARMBOX=424,638,972,918 blender -b -P tools/assets/render.py -- deck.py <raw>` (ARMBOX: the arm sprites' box from the 1× set, so the 211 arm renders skip the rest of the frame) and `NAME=… blender -b -P tools/assets/post.py -- <raw> demo/assets/graphite-xl`. Any set works through the `assets` attribute; the hint keeps its size relative to the deck whatever the set's stage size.

## Licences

- Code: MIT.
- Deck renders: MIT, made for this project.
- Sounds in `sfx/`: CC0.
- Demo track and cover in `demo/media/`: made for this project, CC0.
