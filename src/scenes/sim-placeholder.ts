// TEMPORARY stand-in for src/sim/ (owned by Yoshi), so the Battle scene can be built now.
// Follows the match rules in docs/game-spec.md, trimmed: only the Fast, Slow and Ranged traits.
// Map and movement (decision 18):
// - One road leaves each stall and splits into 3 lanes in the middle, then joins again.
// - Pick a card, then tap a spot on your half. The hero appears there, walks to the nearest
//   lane, and follows it toward the rival stall.
// - If an enemy comes within AGGRO range, the hero leaves the lane to chase and fight it,
//   then returns to its lane. No randomness, so the same inputs always give the same match.
// Battle.ts only uses the exports below, so switching to the real sim means changing one import.
// Delete this file once src/sim/ lands.

export type Lane = 0 | 1 | 2;
export type Side = 0 | 1; // 0 = player (bottom), 1 = rival (top)
/** x, y in field units: x 0..FIELD_W across, y 0..FIELD_LEN from your stall to the rival's. */
export type PlayerInput = { tick: number; heroId: number; x: number; y: number };
export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';

export type Hero = {
  name: string;
  rarity: Rarity;
  cost: number;
  hp: number;
  atk: number;
  range: number; // field units: melee 8, ranged 25
  speed: number; // field units per second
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
export const STALL_HP = 1000;
export const CHILI_MAX = 10;
export const CHILI_EVERY = 28; // 1.4 s
const CHILI_START = 5;
const AI_EVERY = 40; // 2 s
const ATTACK_EVERY = 20; // 1 attack per second

// Field geometry, in field units (1 unit is the same length across and along, so distances are fair)
export const FIELD_LEN = 100;
export const FIELD_W = 106;
export const CENTER_X = FIELD_W / 2;
export const LANE_X = [20, CENTER_X, FIELD_W - 20];
export const ROAD = 15; // the single road runs this far out of each stall
export const BEND = 12; // then bends out to its lane over this distance
export const DEPLOY_MAX = 45; // you deploy from your stall up to here (your half, minus a gap)
export const AGGRO = 26; // a hero chases enemies this close (just past ranged reach)
const EDGE = 4;

/** x of a lane's path at depth y. On the road near either stall all lanes share the centre. */
export function laneX(lane: number, y: number): number {
  const d = Math.min(y, FIELD_LEN - y);
  if (d <= ROAD) return CENTER_X;
  if (d >= ROAD + BEND) return LANE_X[lane];
  return CENTER_X + ((LANE_X[lane] - CENTER_X) * (d - ROAD)) / BEND;
}

/** The lane whose path passes closest to (x, y). On the shared road, the lane column nearest x. */
export function nearestLane(x: number, y: number): Lane {
  let best: Lane = 0;
  let bestD = Infinity;
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(laneX(i, y) - x) + Math.abs(LANE_X[i] - x) * 0.001; // tie-break by column
    if (d < bestD) { bestD = d; best = i as Lane; }
  }
  return best;
}

/** Clamps a tap into the side's deploy zone, or returns null if it is on the rival's half. */
export function deployPoint(side: Side, x: number, y: number): { x: number; y: number } | null {
  const own = side === 0 ? y : FIELD_LEN - y; // distance from your own stall
  if (own > DEPLOY_MAX) return null;
  const cy = Math.max(EDGE, own);
  return { x: Math.min(FIELD_W - EDGE, Math.max(EDGE, x)), y: side === 0 ? cy : FIELD_LEN - cy };
}

export type Unit = { id: number; side: Side; heroId: number; lane: Lane; x: number; y: number; hp: number; cooldown: number };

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

/** Plays the card in hand slot `slot` at (x, y), clamped into the deploy zone.
 *  The hero takes the lane nearest that point, unless `lane` is given (the scripted rival uses it).
 *  Returns false if there is not enough chili or the point is on the rival's half. */
export function playCard(s: MatchState, side: Side, slot: number, x: number, y: number, lane?: Lane): boolean {
  const heroId = s.hands[side][slot];
  const hero = HEROES[heroId];
  const at = deployPoint(side, x, y);
  if (s.over || hero === undefined || at === null || s.chili[side] < hero.cost) return false;
  s.chili[side] -= hero.cost;
  s.units.push({ id: s.nextId++, side, heroId, lane: lane ?? nearestLane(at.x, at.y), x: at.x, y: at.y, hp: hero.hp, cooldown: 0 });
  s.hands[side][slot] = s.queues[side].shift()!;
  s.queues[side].push(heroId);
  if (side === 0) s.inputs.push({ tick: s.tick, heroId, x: at.x, y: at.y });
  return true;
}

/** The scripted rival plays its cheapest affordable hero at its stall, on your busiest lane. */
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
  playCard(s, 1, best, CENTER_X, FIELD_LEN, lane);
}

function moveToward(u: Unit, tx: number, ty: number, dist: number) {
  const dx = tx - u.x;
  const dy = ty - u.y;
  const len = Math.hypot(dx, dy);
  if (len <= dist) { u.x = tx; u.y = ty; return; }
  u.x += (dx / len) * dist;
  u.y += (dy / len) * dist;
}

export function step(s: MatchState) {
  if (s.over) return;
  s.tick++;
  if (s.tick % CHILI_EVERY === 0) s.chili = [Math.min(CHILI_MAX, s.chili[0] + 1), Math.min(CHILI_MAX, s.chili[1] + 1)];
  if (s.tick % AI_EVERY === 0) rivalTurn(s);

  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const hero = HEROES[u.heroId];
    const fwd = u.side === 0 ? 1 : -1;
    const stepLen = hero.speed / TICKS_PER_SECOND;
    if (u.cooldown > 0) u.cooldown--;

    // 1. Nearest enemy within aggro range, in any lane
    let target: Unit | null = null;
    let dist = Infinity;
    for (const e of s.units) {
      if (e.side === u.side || e.hp <= 0) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d <= AGGRO && d < dist) { dist = d; target = e; }
    }
    const stallDist = u.side === 0 ? FIELD_LEN - u.y : u.y;

    if (target) {
      if (dist <= hero.range) {
        if (u.cooldown === 0) { target.hp -= hero.atk; u.cooldown = ATTACK_EVERY; }
      } else {
        moveToward(u, target.x, target.y, stepLen);
      }
    } else if (stallDist <= hero.range) {
      // 2. Hit the rival stall
      if (u.cooldown === 0) {
        const foe = u.side === 0 ? 1 : 0;
        s.stallHp[foe] = Math.max(0, s.stallHp[foe] - hero.atk);
        u.cooldown = ATTACK_EVERY;
      }
    } else {
      // 3. Walk to a point a little ahead on its own lane: this joins the lane, then follows it
      const ty = Math.min(FIELD_LEN, Math.max(0, u.y + fwd * 4));
      moveToward(u, laneX(u.lane, ty), ty, stepLen);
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
