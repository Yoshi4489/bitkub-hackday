// The 12 heroes. Data only. Numbers start from docs/game-spec.md and are tuned
// by src/sim/balance.test.ts so an even match lasts about 2 minutes.
import type { HeroDef } from './types';

const MELEE = 8;
const RANGED = 25;

export const HEROES: readonly HeroDef[] = [
  { id: 0, name: 'Chili Imp', rarity: 'common', cost: 2, hp: 90, atk: 25, range: MELEE, speed: 9, attackEvery: 16, trait: 'fast', traitText: 'Fast' },
  { id: 1, name: 'Sticky Rice Golem', rarity: 'common', cost: 3, hp: 300, atk: 20, range: MELEE, speed: 3.5, attackEvery: 24, trait: 'slowTank', traitText: 'Slow tank' },
  { id: 2, name: 'Satay Sprite', rarity: 'common', cost: 3, hp: 100, atk: 22, range: RANGED, speed: 5, attackEvery: 20, trait: 'ranged', traitText: 'Ranged' },
  { id: 3, name: 'Mango Monk', rarity: 'common', cost: 3, hp: 120, atk: 10, range: RANGED, speed: 5, attackEvery: 20, trait: 'heal', traitText: 'Heals nearest ally' },
  { id: 4, name: 'Coconut Crab', rarity: 'rare', cost: 4, hp: 200, atk: 25, range: MELEE, speed: 5, attackEvery: 20, trait: 'shield', traitText: 'Blocks the first hit' },
  { id: 5, name: 'Boat Noodle Ghost', rarity: 'rare', cost: 4, hp: 150, atk: 30, range: 18, speed: 5, attackEvery: 24, trait: 'splash', traitText: 'Splash damage' },
  { id: 6, name: 'Durian Brute', rarity: 'rare', cost: 5, hp: 400, atk: 40, range: MELEE, speed: 4, attackEvery: 28, trait: 'reflect', traitText: 'Reflects 10 damage' },
  { id: 7, name: 'Lantern Fox', rarity: 'rare', cost: 3, hp: 110, atk: 18, range: MELEE, speed: 7, attackEvery: 16, trait: 'stun', traitText: 'Stuns on hit' },
  { id: 8, name: 'Tuk-Tuk Phantom', rarity: 'epic', cost: 4, hp: 160, atk: 35, range: MELEE, speed: 8, attackEvery: 22, trait: 'charge', traitText: 'Charges, double damage to stall' },
  { id: 9, name: 'Canal Naga', rarity: 'epic', cost: 6, hp: 350, atk: 45, range: 30, speed: 4, attackEvery: 36, trait: 'laneHit', traitText: 'Hits the whole lane' },
  { id: 10, name: 'Market Queen', rarity: 'legendary', cost: 6, hp: 300, atk: 30, range: RANGED, speed: 4.5, attackEvery: 22, trait: 'aura', traitText: '+20% attack to allies' },
  { id: 11, name: 'Parade Elephant', rarity: 'legendary', cost: 7, hp: 700, atk: 50, range: MELEE, speed: 3, attackEvery: 32, trait: 'stomp', traitText: 'Stomp hits all units in its lane' },
];

/** Heroes every account (and practice mode) gets: 4 commons, Coconut Crab, Lantern Fox. */
export const STARTER_HEROES: readonly number[] = [0, 1, 2, 3, 4, 7];

/** A ready-made 8-card deck from the starters (duplicates allowed). */
export const STARTER_DECK: readonly number[] = [0, 1, 2, 3, 4, 7, 0, 2];

export function hero(id: number): HeroDef {
  const h = HEROES[id];
  if (!h) throw new Error(`Unknown hero id ${id}`);
  return h;
}

export const RARITY_ODDS = { common: 60, rare: 28, epic: 10, legendary: 2 } as const;
