// Public API of the sim for scenes (Korn). Import from 'src/sim' only.
//
//   const m = startMatch({ deck, opponent: { deckId: 0 } });
//   // in Phaser update(time, delta):  const events = update(m, delta);
//   playCard(m, heroId, laneForX(point.x), point); // tap or drag
//   getState(m);                    // draw units, hand, steam, tower HP
//   result(m);                      // non-null once the match is over
//
import { HEROES } from './heroes';
import { newSeed } from './rng';
import {
  MATCH_TICKS,
  TICK_RATE,
  canPlay,
  createMatch,
  drainEvents,
  matchResult,
  playerPlay,
  step,
  STEAM_TICKS,
} from './sim';
import type { Lane, Placement, MatchConfig, MatchResult, MatchState, Opponent, SimEvent, Unit } from './types';

export * from './types';
export { ULTIMATES } from './ultimates';
export { HEROES, STARTER_DECK, STARTER_HEROES, RARITY_ODDS, hero } from './heroes';
export { SCRIPTED_DECKS, BOT_DEFENSES, ARENAS, arenaFor, deckForArena, scriptedDeck } from './decks';
export { runMatch, validateDeck, TICK_RATE, MATCH_TICKS, MATCH_SECONDS, TOWER_HP, MAX_STEAM, LANE_LENGTH, DECK_SIZE, HAND_SIZE } from './sim';
export { replayHash, canonicalReplay, parseReplay } from './hash';
export { verifyReplay } from './verify';
export { crossing, deployment, laneForX, opponentTower, waypoint, LANES } from './arena';

export interface Match {
  state: MatchState;
  /** Leftover milliseconds between ticks, used by update(). */
  carryMs: number;
  /** Paused matches ignore update(). */
  paused: boolean;
}

export interface StartOptions {
  deck: number[];
  opponent: Opponent;
  seed?: number; // omit for a random seed
  aiLevel?: number;
  player?: `0x${string}`; // wallet playing, bound into the replay hash
}

export function startMatch(opts: StartOptions): Match {
  const config: MatchConfig = {
    deck: opts.deck,
    opponent: opts.opponent,
    seed: opts.seed ?? newSeed(),
    aiLevel: opts.aiLevel,
    player: opts.player,
  };
  return { state: createMatch(config), carryMs: 0, paused: false };
}

export type PlayResult = { ok: true } | { ok: false; reason: string };

/** Play a card from the player's hand at a point on your half. Omit spawn for the lane default. */
export function playCard(m: Match, heroId: number, lane: Lane, spawn?: Placement): PlayResult {
  const err = playerPlay(m.state, heroId, lane, spawn);
  return err ? { ok: false, reason: err } : { ok: true };
}

/** Same check as playCard without playing; for greying out cards. */
export function canPlayCard(m: Match, heroId: number, lane: Lane = 0): boolean {
  return canPlay(m.state, 0, heroId, lane) === null;
}

/** Advance n ticks (default 1). Returns the events that happened, for animation and sound. */
export function tick(m: Match, n = 1): SimEvent[] {
  for (let i = 0; i < n && !m.state.over; i++) step(m.state);
  return drainEvents(m.state);
}

/** Advance by real time (Phaser delta in ms). Fixed 20 ticks/s, capped to avoid a spiral after a tab switch. */
export function update(m: Match, deltaMs: number): SimEvent[] {
  if (m.paused || m.state.over) return drainEvents(m.state);
  const msPerTick = 1000 / TICK_RATE;
  m.carryMs = Math.min(m.carryMs + deltaMs, msPerTick * 10);
  const n = Math.floor(m.carryMs / msPerTick);
  m.carryMs -= n * msPerTick;
  return tick(m, n);
}

export interface UnitView extends Readonly<Unit> {
  name: string;
  /** 0 at the player's tower (bottom), 1 at the enemy tower (top). */
  progress: number;
}

export interface MatchView {
  tick: number;
  timeLeft: number; // seconds
  over: boolean;
  player: { towerHp: number; steam: number; steamFrac: number; hand: number[]; next: number };
  enemy: { towerHp: number; steam: number; handSize: number };
  units: UnitView[];
}

/** A read-only snapshot for drawing. Cheap enough to call every frame. */
export function getState(m: Match): MatchView {
  const s = m.state;
  const [p, e] = s.sides;
  return {
    tick: s.tick,
    timeLeft: Math.max(0, (MATCH_TICKS - s.tick) / TICK_RATE),
    over: s.over,
    player: {
      towerHp: p.towerHp,
      steam: p.steam,
      steamFrac: p.steamProgress / STEAM_TICKS,
      hand: [...p.hand],
      next: p.queue[0] ?? p.hand[0], // a 4-hero deck has nothing queued
    },
    enemy: { towerHp: e.towerHp, steam: e.steam, handSize: e.hand.length },
    units: s.units.map((u) => ({ ...u, name: HEROES[u.heroId].name, progress: u.pos / 100 })),
  };
}

/** Null while the match runs; the final result (with replay hash) once over. */
export function result(m: Match): MatchResult | null {
  return matchResult(m.state);
}

/** The player's accepted inputs so far (the replay). */
export function replayInputs(m: Match) {
  return [...m.state.inputs];
}
