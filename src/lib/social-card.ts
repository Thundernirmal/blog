import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Caches keep the card by its address, so the address carries a hash of the picture and changes with it.
const version = createHash('sha256').update(readFileSync('public/og-default.png')).digest('hex').slice(0, 10);

/** The card of every page without a picture of its own, drawn by scripts/draw-images.mjs. */
export const SOCIAL_CARD = { src: `/og-default.png?v=${version}`, width: 1200, height: 630, type: 'image/png' };
