// Small client state shared by scenes. No Phaser and no wallet code here.
import { chain, type MatchToSave, type Opponent } from './chain-stub';

export type Mode = 'practice' | 'ranked-pve' | 'ranked-pvp';

/** The 4 commons plus Coconut Crab and Lantern Fox, free for everyone (game-spec.md). */
export const STARTERS = [0, 1, 2, 3, 4, 7];
/** Scripted rival deck until src/sim/decks.ts has the arena decks. */
export const PRACTICE_DECK = [0, 1, 2, 3, 4, 7, 1, 3];

export const session = {
  deck: [0, 1, 2, 3, 4, 7, 0, 2],
  mode: 'practice' as Mode,
  opponent: null as Opponent | null,
  pending: [] as MatchToSave[], // ranked results waiting for one submitMatches tx
};

export function ownedHeroes(): number[] {
  return [...new Set([...STARTERS, ...chain.heroes])].sort((a, b) => a - b);
}

export function arenaFor(trophies: number): string {
  if (trophies >= 1200) return 'Grand Festival';
  if (trophies >= 700) return 'Night Bazaar';
  if (trophies >= 300) return 'Canal Market';
  return 'Alley';
}

export function trophyDelta(mode: Mode, won: boolean): number {
  if (mode === 'practice') return 0;
  return won ? (mode === 'ranked-pvp' ? 40 : 30) : -20;
}

export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
