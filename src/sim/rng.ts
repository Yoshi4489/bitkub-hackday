// Seeded RNG (mulberry32). State is a single uint32 kept in MatchState, so a
// match can be copied, saved and replayed exactly.

export function nextRandom(state: { rng: number }): number {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A standalone generator, e.g. for test bots that must not touch the match RNG. */
export function makeRng(seed: number): () => number {
  const s = { rng: seed >>> 0 };
  return () => nextRandom(s);
}

/** Integer in [0, n). */
export function randInt(rand: () => number, n: number): number {
  return Math.floor(rand() * n);
}

/** Fisher-Yates shuffle, in place. */
export function shuffle<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(rand, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** A fresh uint32 seed for a new live match (not used inside the sim). */
export function newSeed(): number {
  return (Math.random() * 4294967296) >>> 0;
}
