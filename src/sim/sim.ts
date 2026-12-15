// The deterministic battle sim. Pure TypeScript: no Phaser, no wallet, no Date,
// no Math.random. Same config + same inputs => same result, in the browser and in Node.
import { aiDecide } from './ai';
import { advance, deployment, distance, opponentTower, pursue, validPlacement } from './arena';
import { scriptedDeck } from './decks';
import { replayHash } from './hash';
import { HEROES, hero } from './heroes';
import { nextRandom, shuffle } from './rng';
import { ULTIMATES, castUltimate } from './ultimates';
import type { Lane, Placement, MatchConfig, MatchResult, MatchState, PlayerInput, Side, SideState, SimEvent, Unit } from './types';

// ---- Tunables (see balance.test.ts) ----
export const TICK_RATE = 20; // ticks per second
export const MATCH_SECONDS = 120;
export const MATCH_TICKS = MATCH_SECONDS * TICK_RATE;
export const LANE_LENGTH = 100;
export const TOWER_HP = 1000;
export const START_STEAM = 5;
export const MAX_STEAM = 10;
export const STEAM_TICKS = 28; // +1 steam every 1.4 s
export const HAND_SIZE = 4;
export const DECK_SIZE = 8;
export const SPAWN_OFFSET = 3; // units spawn this far in front of their tower
/** Each tower shoots the nearest enemy hero within this distance of it. */
export const TOWER_RANGE = 20;
export const TOWER_DAMAGE = 30;
export const TOWER_ATTACK_EVERY = 20;
export const STUN_CHANCE = 0.3;
export const STUN_TICKS = 20;
export const REFLECT_DAMAGE = 10;
export const HEAL_AMOUNT = 25;
export const SPLASH_RADIUS = 10;
export const STOMP_RADIUS = 15;
export const AURA_MULT = 1.2;

const towerPos = (side: Side) => (side === 0 ? 0 : LANE_LENGTH);
const other = (side: Side): Side => (side === 0 ? 1 : 0);

export function opponentDeck(config: MatchConfig): number[] {
  const o = config.opponent;
  return 'deckId' in o ? [...scriptedDeck(o.deckId).heroes] : [...o.deck];
}

export function opponentAiLevel(config: MatchConfig): number {
  if (config.aiLevel !== undefined) return config.aiLevel;
  const o = config.opponent;
  return 'deckId' in o ? scriptedDeck(o.deckId).aiLevel : 1;
}

export function validateDeck(deck: readonly number[]): string | null {
  if (deck.length < HAND_SIZE || deck.length > DECK_SIZE) return `Deck needs ${HAND_SIZE} to ${DECK_SIZE} heroes, got ${deck.length}`;
  for (const id of deck) if (!Number.isInteger(id) || !HEROES[id]) return `Unknown hero id ${id}`;
  return null;
}

function makeSide(deck: number[], state: MatchState): SideState {
  const order = shuffle([...deck], () => nextRandom(state));
  return {
    towerHp: TOWER_HP,
    steam: START_STEAM,
    steamProgress: 0,
    hand: order.slice(0, HAND_SIZE),
    queue: order.slice(HAND_SIZE),
    deck: [...deck],
    played: 0,
  };
}

export function createMatch(config: MatchConfig): MatchState {
  const err = validateDeck(config.deck) ?? validateDeck(opponentDeck(config));
  if (err) throw new Error(err);
  const state: MatchState = {
    config: { ...config, deck: [...config.deck], seed: config.seed >>> 0, aiLevel: opponentAiLevel(config) },
    tick: 0,
    rng: (config.seed >>> 0) || 1,
    sides: [] as unknown as [SideState, SideState],
    units: [],
    nextUid: 1,
    inputs: [],
    events: [],
    over: false,
    winner: null,
    endReason: null,
  };
  state.sides = [makeSide(config.deck, state), makeSide(opponentDeck(config), state)];
  return state;
}

/** Why a card can't be played right now, or null if it can. */
export function canPlay(state: MatchState, side: Side, heroId: number, lane: number): string | null {
  if (state.over) return 'Match is over';
  if (lane !== 0 && lane !== 1) return 'Bad lane';
  const s = state.sides[side];
  if (!s.hand.includes(heroId)) return 'Card not in hand';
  if (s.steam < hero(heroId).cost) return 'Not enough steam';
  return null;
}

/** Play a card for either side. Returns an error string or null. Does not record inputs. */
export function applyPlay(state: MatchState, side: Side, heroId: number, lane: Lane, spawn?: Placement): string | null {
  if (spawn !== undefined && (!spawn || !validPlacement(spawn, lane, side))) return 'Outside deployment zone';
  const err = canPlay(state, side, heroId, lane);
  if (err) return err;
  const s = state.sides[side];
  const h = hero(heroId);
  const point = deployment(spawn ?? {
    x: lane === 0 ? 25 : 75,
    pos: side === 0 ? SPAWN_OFFSET : LANE_LENGTH - SPAWN_OFFSET,
  }, lane, side, state.units);
  if (!point) return 'Deployment zone full';
  s.steam -= h.cost;
  s.hand.splice(s.hand.indexOf(heroId), 1);
  s.queue.push(heroId);
  s.hand.push(s.queue.shift()!);
  s.played++;
  const u: Unit = {
    uid: state.nextUid++,
    side,
    heroId,
    lane,
    ...point,
    hp: h.hp,
    maxHp: h.hp,
    cooldown: 0,
    stunned: 0,
    shield: h.trait === 'shield',
    charged: h.trait === 'charge',
    energy: 0,
  };
  state.units.push(u);
  state.events.push({ t: 'spawn', tick: state.tick, uid: u.uid, side, heroId, lane, x: u.x, pos: u.pos });
  return null;
}

/** Player (side 0) plays a card at the current tick. Recorded into the replay if valid. */
export function playerPlay(state: MatchState, heroId: number, lane: Lane, spawn?: Placement): string | null {
  const err = applyPlay(state, 0, heroId, lane, spawn);
  if (!err) state.inputs.push({ tick: state.tick, heroId, lane, ...(spawn ? { spawn: { ...spawn } } : {}) });
  return err;
}

function damageUnit(state: MatchState, target: Unit, dmg: number, attacker: Unit | null) {
  if (target.hp <= 0) return;
  if (target.shield) {
    target.shield = false;
    state.events.push({ t: 'block', tick: state.tick, uid: target.uid, from: attacker?.uid ?? -1 - other(target.side) });
    return;
  }
  if (target.barrier) {
    const absorbed = Math.min(dmg, target.barrier);
    target.barrier -= absorbed;
    dmg -= absorbed;
    if (!dmg) {
      state.events.push({ t: 'block', tick: state.tick, uid: target.uid, from: attacker?.uid ?? -1 - other(target.side) });
      return;
    }
  }
  target.hp -= dmg;
  state.events.push({ t: 'hit', tick: state.tick, from: attacker ? attacker.uid : -1 - other(target.side), to: target.uid, dmg });
  if (attacker && hero(target.heroId).trait === 'reflect' && attacker.hp > 0) {
    attacker.hp -= REFLECT_DAMAGE;
    state.events.push({ t: 'hit', tick: state.tick, from: target.uid, to: attacker.uid, dmg: REFLECT_DAMAGE });
  }
}

function enemiesInLane(state: MatchState, u: Unit): Unit[] {
  return state.units.filter((e) => e.side !== u.side && e.lane === u.lane && e.hp > 0);
}

/** Engage nearby enemies in either direction. Use the UID to break ties. */
function nearestEnemy(state: MatchState, u: Unit): { e: Unit; d: number } | null {
  let best: { e: Unit; d: number } | null = null;
  for (const e of state.units) {
    if (e.side === u.side || e.hp <= 0) continue;
    const d = distance(e, u);
    if (d > Math.max(24, hero(u.heroId).range)) continue;
    if (!best || d < best.d || (d === best.d && e.uid < best.e.uid)) best = { e, d };
  }
  return best;
}

function attackPower(state: MatchState, u: Unit): number {
  const h = hero(u.heroId);
  let atk = h.atk;
  const queen = state.units.some(
    (q) => q !== u && q.side === u.side && q.lane === u.lane && q.hp > 0 && hero(q.heroId).trait === 'aura',
  );
  if (queen) atk = Math.round(atk * AURA_MULT);
  return atk;
}

function heal(state: MatchState, u: Unit): boolean {
  const h = hero(u.heroId);
  let best: Unit | null = null;
  for (const a of state.units) {
    if (a === u || a.side !== u.side || a.lane !== u.lane || a.hp <= 0 || a.hp >= a.maxHp) continue;
    if (distance(a, u) > h.range) continue;
    if (!best || a.maxHp - a.hp > best.maxHp - best.hp) best = a;
  }
  if (!best) return false;
  const amount = Math.min(HEAL_AMOUNT, best.maxHp - best.hp);
  best.hp += amount;
  state.events.push({ t: 'heal', tick: state.tick, from: u.uid, to: best.uid, amount });
  return true;
}

function hitUnit(state: MatchState, u: Unit, target: Unit) {
  const h = hero(u.heroId);
  let dmg = attackPower(state, u);
  if (u.charged) {
    dmg *= 2;
    u.charged = false;
  }
  switch (h.trait) {
    case 'laneHit':
      for (const e of enemiesInLane(state, u)) if (e !== target) damageUnit(state, e, dmg, u);
      damageUnit(state, target, dmg, u);
      return;
    case 'stomp':
      for (const e of state.units) if (e.side !== u.side && distance(e, u) <= STOMP_RADIUS) damageUnit(state, e, dmg, u);
      return;
    case 'splash': {
      damageUnit(state, target, dmg, u);
      const half = Math.round(dmg / 2);
      for (const e of state.units)
        if (e.side !== u.side && e !== target && distance(e, target) <= SPLASH_RADIUS) damageUnit(state, e, half, u);
      return;
    }
    case 'stun':
      damageUnit(state, target, dmg, u);
      if (target.hp > 0 && nextRandom(state) < STUN_CHANCE) {
        target.stunned = STUN_TICKS;
        state.events.push({ t: 'stun', tick: state.tick, uid: target.uid });
      }
      return;
    default:
      damageUnit(state, target, dmg, u);
  }
}

function hitTower(state: MatchState, u: Unit) {
  const h = hero(u.heroId);
  let dmg = attackPower(state, u);
  if (h.trait === 'charge') dmg *= 2;
  u.charged = false;
  const side = other(u.side);
  state.sides[side].towerHp = Math.max(0, state.sides[side].towerHp - dmg);
  state.events.push({ t: 'tower', tick: state.tick, from: u.uid, side, dmg });
}

function finishBasic(state: MatchState, u: Unit) {
  u.cooldown = hero(u.heroId).attackEvery;
  if (state.config.replayVersion === 5 || u.ultUsed || u.hp <= 0) return;
  const hits = ULTIMATES[u.heroId].hits;
  const before = u.energy ?? 0;
  u.energy = Math.min(before + 1, hits);
  // A killing blow or a tower hit can fill the meter without a legal skill target.
  if (before < hits && u.energy === hits) {
    state.events.push({ t:'ultimateReady', tick:state.tick, uid:u.uid, heroId:u.heroId, side:u.side });
  }
  castUltimate(state,u,damageUnit);
}

function stepUnit(state: MatchState, u: Unit) {
  if (u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown--;
  if (u.stunned > 0) {
    u.castAt = undefined;
    u.stunned--;
    return;
  }
  if (castUltimate(state,u,damageUnit)) return;
  const h = hero(u.heroId);
  const near = nearestEnemy(state, u);
  const towerDist = distance(u, opponentTower(u.side));

  if (near && near.d <= h.range) {
    if (u.cooldown === 0) {
      if (h.trait === 'heal') heal(state, u);
      hitUnit(state, u, near.e);
      finishBasic(state, u);
    }
    return;
  }
  if (towerDist <= h.range) {
    if (u.cooldown === 0) {
      if (h.trait === 'heal') heal(state, u);
      hitTower(state, u);
      finishBasic(state, u);
    }
    return;
  }
  // Healers keep patching allies while walking.
  if (h.trait === 'heal' && u.cooldown === 0 && heal(state, u)) u.cooldown = h.attackEvery;

  const legacy = state.config.replayVersion !== undefined;
  const dest = pursue(u, u.lane, near?.e ?? opponentTower(u.side), legacy);
  advance(u, dest, h.speed / TICK_RATE, state.units, legacy);
}

function stepTowers(state: MatchState) {
  // Towers fire on a fixed beat derived from the tick, so MatchState stays plain data.
  if (state.tick % TOWER_ATTACK_EVERY !== 0) return;
  for (const side of [0, 1] as Side[]) {
    const sp = towerPos(side);
    let best: Unit | null = null;
    let bestD = Infinity;
    for (const e of state.units) {
      if (e.side === side || e.hp <= 0) continue;
      const d = distance(e, { x: 50, pos: sp });
      if (d <= TOWER_RANGE && d < bestD) {
        best = e;
        bestD = d;
      }
    }
    if (best) damageUnit(state, best, TOWER_DAMAGE, null);
  }
}

function endMatch(state: MatchState, winner: Side, reason: 'tower' | 'time') {
  state.over = true;
  state.winner = winner;
  state.endReason = reason;
  state.events.push({ t: 'end', tick: state.tick, winner, reason });
}

/** Advance one tick. Side 1 is always driven by the scripted AI. */
export function step(state: MatchState): void {
  if (state.over) return;

  const move = aiDecide(state, 1, () => nextRandom(state));
  if (move) applyPlay(state, 1, move.heroId, move.lane);

  for (const s of state.sides) {
    if (s.steam >= MAX_STEAM) {
      s.steamProgress = 0;
      continue;
    }
    if (++s.steamProgress >= STEAM_TICKS) {
      s.steamProgress = 0;
      s.steam++;
    }
  }

  // Iterate over a snapshot so spawns this tick act next tick.
  for (const u of state.units) if (u.barrierUntil === state.tick) u.barrier = 0;
  for (const u of [...state.units]) stepUnit(state, u);
  stepTowers(state);

  const alive: Unit[] = [];
  for (const u of state.units) {
    if (u.hp > 0) alive.push(u);
    else state.events.push({ t: 'die', tick: state.tick, uid: u.uid });
  }
  state.units = alive;

  const [a, b] = state.sides;
  state.tick++;
  if (a.towerHp <= 0 || b.towerHp <= 0) {
    // Both broken on the same tick counts as a loss for the player.
    endMatch(state, b.towerHp <= 0 && a.towerHp > 0 ? 0 : 1, 'tower');
  } else if (state.tick >= MATCH_TICKS) {
    endMatch(state, a.towerHp > b.towerHp ? 0 : 1, 'time'); // a tie is a loss
  }
}

export function matchResult(state: MatchState): MatchResult | null {
  if (!state.over || state.winner === null || !state.endReason) return null;
  return {
    won: state.winner === 0,
    winner: state.winner,
    reason: state.endReason,
    towerHp: [state.sides[0].towerHp, state.sides[1].towerHp],
    ticks: state.tick,
    seconds: state.tick / TICK_RATE,
    replayHash: replayHash(state.config, state.inputs),
  };
}

/**
 * Run a whole match from a replay: the player's inputs are applied at their
 * tick, in order. Invalid inputs are skipped (and so are not in the hash).
 */
export function runMatch(config: MatchConfig, inputs: readonly PlayerInput[]): MatchResult {
  const state = createMatch(config);
  const sorted = [...inputs].sort((x, y) => x.tick - y.tick);
  let i = 0;
  while (!state.over) {
    while (i < sorted.length && sorted[i].tick <= state.tick) {
      const inp = sorted[i++];
      if (inp.tick === state.tick) playerPlay(state, inp.heroId, inp.lane, inp.spawn);
    }
    step(state);
    state.events.length = 0;
  }
  return matchResult(state)!;
}

export function drainEvents(state: MatchState): SimEvent[] {
  const ev = state.events;
  state.events = [];
  return ev;
}
