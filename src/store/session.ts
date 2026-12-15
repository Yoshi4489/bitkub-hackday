import { ARENAS, STARTER_DECK, STARTER_HEROES, arenaFor as arenaIndex } from '../sim';
import type { Mode, PvpOpponent } from '../game/modes';
import { player } from './player';

export const STARTERS = STARTER_HEROES;
const decks = new Map<string, number[]>();
export const session = {
  mode: 'practice' as Mode,
  opponent: null as PvpOpponent | null,
  get deck() {
    const wallet = player.address ?? 'practice';
    let deck = decks.get(wallet);
    if (!deck) {
      deck = [...STARTER_DECK];
      decks.set(wallet, deck);
    }
    return deck;
  },
};

export function ownedHeroes(): number[] {
  return [...new Set([...STARTERS, ...player.heroes.map(({ heroType }) => heroType)])].sort((a, b) => a - b);
}

export const arenaFor = (trophies: number) => ARENAS[arenaIndex(trophies)].name;
export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
