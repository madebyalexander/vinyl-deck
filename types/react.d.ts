// JSX types for <vinyl-deck> in React / Next.js: `import type {} from 'vinyl-deck/react'` once in your app.
import type { VinylDeck, TrackItem } from './index';

type Opt<T extends string> = T | (string & {});
export interface VinylDeckAttributes {
  src?: string; cover?: string; title?: string; artist?: string; album?: string; track?: string; spotify?: string;
  playlist?: string | TrackItem[];
  hint?: Opt<'ring' | 'label' | 'button' | 'note' | 'callout' | 'play' | 'ticker' | 'none'>;
  'hint-motion'?: Opt<'current' | 'stagger' | 'bloom' | 'spring' | 'mask'>;
  'time-digits'?: Opt<'current' | 'roll' | 'blur' | 'drop' | 'flip'>;
  'play-icon'?: Opt<'on' | 'off'>;
  'click-sound'?: Opt<'current' | 'tap' | 'tick' | 'force' | 'pop' | 'key' | 'off'>;
  sound?: Opt<'on' | 'off'>; copy?: string;
  corner?: Opt<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'inline'>;
  offset?: string; size?: string | number; finish?: string; assets?: string;
  id?: string; class?: string; className?: string; style?: any; hidden?: boolean; slot?: string;
  ref?: any; key?: any; children?: any;
}
declare module 'react' {
  namespace JSX { interface IntrinsicElements { 'vinyl-deck': VinylDeckAttributes } }
}
declare global {
  namespace JSX { interface IntrinsicElements { 'vinyl-deck': VinylDeckAttributes } }
}
export type { VinylDeck };
