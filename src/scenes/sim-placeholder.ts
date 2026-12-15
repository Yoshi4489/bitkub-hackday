// TEMPORARY stand-in for src/sim/ (owned by Yoshi), so the Battle scene can be built now.
// Follows the match rules in docs/game-spec.md, trimmed: only the Fast, Slow and Ranged traits.
// Placement (decision 18): pick a card, then tap a point on your half of the field.
// The hero appears on the nearest lane at that depth and walks that lane. No randomness.
// Battle.ts only uses createMatch, playCard, step and HEROES, so switching to the real sim
// means changing one import. Delete this file once src/sim/ lands.

export type Lane = 0 | 1 | 2;
export type Side = 0 | 1; // 0 = player (bottom), 1 = rival (top)
export type PlayerInput = { tick: number; heroId: number; lane: Lane; pos: number };
export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';

export type Hero = {
  name: string;
  rarity: Rarity;
  cost: number;
  hp: number;
  atk: number;
  range: number; // lane units: melee 8, ranged 25
  speed: number; // lane units per second
  trait: string;
  color: number; // placeholder colour until Frong's sprites arrive
};

export const HEROES: Hero[] = [
  { name: 'Chili Imp', rarity: 'Common', cost: 2, hp: 90, atk: 25, range: 8, speed: 14, trait: 'Fast', color: 0xe53935 },
  { name: 'Sticky Rice Golem', rarity: 'Common', cost: 3, hp: 300, atk: 20, range: 8, speed: 5, trait: 'Slow tank', color: 0xefe6cf },
  { name: 'Satay Sprite', rarity: 'Common', cost: 3, hp: 100, atk: 22, range: 25, speed: 8, trait: 'Ranged', color: 0xc77d3a },
  { name: 'Mango Monk', rarity: 'Common', cost: 3, hp: 120, atk: 10, range: 8, speed: 8, trait: 'Heals nearest ally', color: 0xffb300 },
  { name: 'Coconut Crab', rarity: 'Rare', cost: 4, hp: 200, atk: 25, range: 8, speed: 7, trait: 'Blocks the first hit', color: 0x8d6e63 },
  { name: 'Boat Noodle Ghost', rarity: 'Rare', cost: 4, hp: 150, atk: 30, range: 8, speed: 8, trait: 'Splash damage', color: 0x80cbc4 },
  { name: 'Durian Brute', rarity: 'Rare', cost: 5, hp: 400, atk: 40, range: 8, speed: 6, trait: 'Reflects 10 damage', color: 0x9ccc65 },
  { name: 'Lantern Fox', rarity: 'Rare', cost: 3, hp: 110, atk: 18, range: 8, speed: 10, trait: 'Stuns on hit', color: 0xff7043 },
  { name: 'Tuk-Tuk Phantom', rarity: 'Epic', cost: 4, hp: 160, atk: 35, range: 8, speed: 12, trait: 'Double damage to stall', color: 0x7e57c2 },
  { name: 'Canal Naga', rarity: 'Epic', cost: 6, hp: 350, atk: 45, range: 8, speed: 6, trait: 'Hits the whole lane', color: 0x26a69a },
  { name: 'Market Queen', rarity: 'Legendary', cost: 6, hp: 300, atk: 30, range: 25, speed: 7, trait: '+20% attack to allies', color: 0xec407a },
  { name: 'Parade Elephant', rarity: 'Legendary', cost: 7, hp: 700, atk: 50, range: 8, speed: 5, trait: 'Stomp hits its lane', color: 0x78909c },
];

export const TICKS_PER_SECOND = 20;
export const MATCH_TICKS = 120 * TICKS_PER_SECOND;
export const LANE_LENGTH = 100;
export const STALL_HP = 1000;
export const CHILI_MAX = 10;
export const CHILI_EVERY = 28; // 1.4 s
const CHILI_START = 5;
const AI_EVERY = 40; // 2 s
const ATTACK_EVERY = 20; // 1 attack per second
/** A side may deploy from its own stall up to this far along the lane (its half, minus a gap). */
export const DEPLOY_MAX = 45;
const SPAWN_MIN = 4;
/** Clamps a requested lane position into the side's deploy zone, or returns null if it is outside. */
export function deployPos(side: Side, pos: number): number | null {
  const own = side === 0 ? pos : LANE_LENGTH - pos; // distance from your own stall
  if (own > DEPLOY_MAX) return null;
  const clamped = Math.max(SPAWN_MIN, own);
  return side === 0 ? clamped : LANE_LENGTH - clamped;
}

export type Unit = { id: number; side: Side; heroId: number; lane: Lane; pos: number; hp: number; cooldown: number };

export type MatchState = {
  tick: number;
  chili: [number, number];
  hands: [number[], number[]];
  queues: [number[], number[]];
  units: Unit[];
  stallHp: [number, number];
  nextId: number;
  over: boolean;
  inputs: PlayerInput[];
};

export function createMatch(playerDeck: number[], rivalDeck: number[]): MatchState {
  return {
    tick: 0,
    chili: [CHILI_START, CHILI_START],
    hands: [playerDeck.slice(0, 4), rivalDeck.slice(0, 4)],
    queues: [playerDeck.slice(4), rivalDeck.slice(4)],
    units: [],
    stallHp: [STALL_HP, STALL_HP],
    nextId: 1,
    over: false,
    inputs: [],
  };
}

/** Plays the card in hand slot `slot` on `lane` at lane position `pos` (snapped into the deploy zone).
 *  Returns false if there is not enough chili or `pos` is on the rival's half. */
export function playCard(s: MatchState, side: Side, slot: number, lane: Lane, pos: number): boolean {
  const heroId = s.hands[side][slot];
  const hero = HEROES[heroId];
  const at = deployPos(side, pos);
  if (s.over || hero === undefined || at === null || s.chili[side] < hero.cost) return false;
  s.chili[side] -= hero.cost;
  s.units.push({ id: s.nextId++, side, heroId, lane, pos: at, hp: hero.hp, cooldown: 0 });
  s.hands[side][slot] = s.queues[side].shift()!;
  s.queues[side].push(heroId);
  if (side === 0) s.inputs.push({ tick: s.tick, heroId, lane, pos: at });
  return true;
}

function rivalTurn(s: MatchState) {
  const hand = s.hands[1];
  let best = -1;
  hand.forEach((h, i) => {
    if (HEROES[h].cost <= s.chili[1] && (best < 0 || HEROES[h].cost < HEROES[hand[best]].cost)) best = i;
  });
  if (best < 0) return;
  const counts = [0, 0, 0];
  for (const u of s.units) if (u.side === 0) counts[u.lane]++;
  const lane = counts.indexOf(Math.max(...counts)) as Lane;
  playCard(s, 1, best, lane, LANE_LENGTH); // at its own stall
}

export function step(s: MatchState) {
  if (s.over) return;
  s.tick++;
  if (s.tick % CHILI_EVERY === 0) s.chili = [Math.min(CHILI_MAX, s.chili[0] + 1), Math.min(CHILI_MAX, s.chili[1] + 1)];
  if (s.tick % AI_EVERY === 0) rivalTurn(s);

  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const hero = HEROES[u.heroId];
    const dir = u.side === 0 ? 1 : -1;
    if (u.cooldown > 0) u.cooldown--;

    let target: Unit | null = null;
    let dist = Infinity;
    for (const e of s.units) {
      if (e.side === u.side || e.lane !== u.lane || e.hp <= 0) continue;
      const d = (e.pos - u.pos) * dir;
      if (d >= 0 && d < dist) { dist = d; target = e; }
    }
    const stallDist = u.side === 0 ? LANE_LENGTH - u.pos : u.pos;

    if (target && dist <= hero.range) {
      if (u.cooldown === 0) { target.hp -= hero.atk; u.cooldown = ATTACK_EVERY; }
    } else if (!target && stallDist <= hero.range) {
      if (u.cooldown === 0) {
        const foe = u.side === 0 ? 1 : 0;
        s.stallHp[foe] = Math.max(0, s.stallHp[foe] - hero.atk);
        u.cooldown = ATTACK_EVERY;
      }
    } else {
      u.pos = Math.min(LANE_LENGTH, Math.max(0, u.pos + (dir * hero.speed) / TICKS_PER_SECOND));
    }
  }
  s.units = s.units.filter((u) => u.hp > 0);
  if (s.stallHp[0] === 0 || s.stallHp[1] === 0 || s.tick >= MATCH_TICKS) s.over = true;
}

/** Placeholder only. The real replay hash is keccak256 of canonical JSON, from src/sim/hash.ts. */
export function placeholderHash(data: unknown): `0x${string}` {
  const str = JSON.stringify(data);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  return `0x${h.toString(16).padStart(8, '0').repeat(8)}`;
}
