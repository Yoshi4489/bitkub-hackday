// Brass Hours palette, from THEME.md. Use these in Phaser scenes and CSS so the whole game matches.
export const PALETTE = {
  smoke: '#16161A', // deep shadow, score plates, gaps between parts
  castIron: '#343338', // machine frames, menu frames, plinths
  sepia: '#615348', // old plates, city floor, backdrops
  brass: '#BB8546', // gears, dial rims, button frames
  polishedBrass: '#EDBE73', // lit edges, clock hands
  amber: '#FF9125', // interactive spots, collectables, ready state
  ivory: '#F7DCA0', // numbers, time, text on dark
  wine: '#622E24', // warning plates, pair with ivory text and an icon
} as const;

/** Phaser wants 0xRRGGBB numbers. */
export const hex = (css: string): number => parseInt(css.slice(1), 16);
