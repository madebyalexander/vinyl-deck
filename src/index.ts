import { VinylDeck } from './element';
export { VinylDeck };
export type { TrackItem } from './element';
export type { Meta } from './sources';
export { parseID3, id3Size } from './id3';
export type { Tags } from './id3';
export { transition } from './machine';
export type { State, Ev } from './machine';

declare global { interface HTMLElementTagNameMap { 'vinyl-deck': VinylDeck } }
if (typeof customElements !== 'undefined' && !customElements.get('vinyl-deck')) customElements.define('vinyl-deck', VinylDeck);
