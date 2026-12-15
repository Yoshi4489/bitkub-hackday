// Scripted opponent. Used for PVE decks and for PVP defense decks (async PVP).
// Deterministic: it only reads the match state and the random function it is given.
import { scriptedDeck } from './decks';
import { LANES } from './arena';
import { hero } from './heroes';
import type { Lane, MatchState, Side } from './types';

/** Ticks between decisions, by AI level. */
export const AI_THINK_EVERY = [50, 40, 30] as const;
/** Steam the AI saves up to before it attacks (when not defending), by level. */
const PUSH_AT = [0, 7, 9] as const;
/** An enemy this close to the AI's tower counts as a threat. */
const THREAT_DISTANCE = 55;

export interface AiMove {
  heroId: number;
  lane: Lane;
}


/**
 * Decide a move for `side`, or null to wait. Level 0 follows the spec rule:
 * every 2.5 s, play the cheapest affordable hero on the lane where the enemy has
 * the most units. Levels 1 and 2 defend threatened lanes and save up to push.
 */
export function aiDecide(state: MatchState, side: Side, rand: () => number, levelOverride?: number): AiMove | null {
  const level = Math.max(0, Math.min(2, levelOverride ?? aiLevelFor(state, side)));
  const every = AI_THINK_EVERY[level];
  // Small offset so the AI does not act on the very first tick.
  if (state.tick < 10 || (state.tick - 10) % every !== 0) return null;

  const me = state.sides[side];
  const affordable = me.hand.filter((id) => hero(id).cost <= me.steam);
  if (affordable.length === 0) return null;

  const myTower = side === 0 ? 0 : 100;
  const enemyCount = LANES.map(() => 0);
  const threat = LANES.map(() => 0);
  const mine = LANES.map(() => 0);
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    if (u.side === side) mine[u.lane] += u.hp;
    else {
      enemyCount[u.lane]++;
      if (Math.abs(u.pos - myTower) <= THREAT_DISTANCE) threat[u.lane] += u.hp;
    }
  }

  const byCostAsc = [...affordable].sort((a, b) => hero(a).cost - hero(b).cost || a - b);
  const cheapest = byCostAsc[0];
  const priciest = byCostAsc[byCostAsc.length - 1];

  if (level === 0) {
    return { heroId: cheapest, lane: pickLane(enemyCount, 'max', rand) };
  }

  // Defend: the lane with the biggest uncovered threat.
  const pressure = LANES.map((l) => threat[l] - mine[l]);
  const worst = pickLane(pressure, 'max', rand);
  if (pressure[worst] > 0) {
    // Answer with the strongest card we can afford, a tank if we have one.
    const tank = affordable.find((id) => hero(id).hp >= 300);
    return { heroId: level === 2 && tank !== undefined ? tank : priciest, lane: worst };
  }

  // Push: save steam, then hit the weakest-defended lane.
  if (me.steam >= PUSH_AT[level]) {
    return { heroId: priciest, lane: pickLane(enemyCount, 'min', rand) };
  }
  return null;
}

function aiLevelFor(state: MatchState, side: Side): number {
  if (side === 0) return 1;
  const cfg = state.config;
  if (cfg.aiLevel !== undefined) return cfg.aiLevel;
  return 'deckId' in cfg.opponent ? scriptedDeck(cfg.opponent.deckId).aiLevel : 1;
}

function pickLane(values: number[], mode: 'max' | 'min', rand: () => number): Lane {
  const target = mode === 'max' ? Math.max(...values) : Math.min(...values);
  const ties = LANES.filter((l) => values[l] === target);
  return ties.length === 1 ? ties[0] : ties[Math.floor(rand() * ties.length)];
}
