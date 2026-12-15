// Brass Hours Duel: shared sim types. Pure data, no Phaser, no wallet.

export type Side = 0 | 1; // 0 = player (bottom), 1 = opponent (top)
export type Lane = 0 | 1;
export interface Placement { x: number; pos: number }
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export type Trait =
  | 'fast' // moves faster
  | 'slowTank' // moves slower
  | 'ranged' // attack range 25
  | 'heal' // heals the most wounded ally in range on each attack
  | 'shield' // blocks the first hit
  | 'splash' // damages enemies near the target
  | 'reflect' // attackers take 10 damage
  | 'stun' // chance to stun on hit
  | 'charge' // first hit double, double damage to the tower
  | 'laneHit' // hits every enemy in its lane within reach
  | 'aura' // +20% attack to allies in its lane
  | 'stomp'; // hits every enemy unit near it

export interface HeroDef {
  id: number; // 0..11, sprite is hero_<id>.png
  name: string;
  rarity: Rarity;
  cost: number; // steam
  hp: number;
  atk: number;
  range: number; // lane units (lane is 0..100)
  speed: number; // lane units per second
  attackEvery: number; // ticks between attacks
  trait: Trait;
  traitText: string;
}

export interface Unit {
  uid: number;
  side: Side;
  heroId: number;
  lane: Lane;
  /** Distance from side 0's tower (0) toward side 1's tower (100). */
  pos: number;
  hp: number;
  maxHp: number;
  cooldown: number; // ticks until next attack
  stunned: number; // ticks left stunned
  shield: boolean;
  charged: boolean; // Tuk-Tuk: true until its first hit
  energy?: number;
  castAt?: number;
  ultUsed?: boolean;
  barrier?: number;
  barrierUntil?: number;
  x: number; // 0..100 across the board
}

export interface SideState {
  towerHp: number;
  steam: number; // whole steam, 0..MAX_STEAM
  steamProgress: number; // ticks toward the next steam
  hand: number[]; // hero ids, up to 4
  queue: number[]; // hero ids waiting to be drawn
  deck: number[]; // the 8 hero ids this side brought
  played: number; // cards played, for stats
}

export interface PlayerInput {
  spawn?: Placement;
  tick: number;
  heroId: number;
  lane: Lane;
}

export type SimEvent =
  | { t: 'ultimateReady'; tick: number; uid: number; heroId: number; side: Side }
  | { t: 'ultimate'; tick: number; uid: number; heroId: number; side: Side; targets: number[] }
  | { t: 'spawn'; tick: number; uid: number; side: Side; heroId: number; lane: Lane; x: number; pos: number }
  | { t: 'hit'; tick: number; from: number; to: number; dmg: number }
  | { t: 'heal'; tick: number; from: number; to: number; amount: number }
  | { t: 'tower'; tick: number; from: number; side: Side; dmg: number }
  | { t: 'die'; tick: number; uid: number }
  | { t: 'stun'; tick: number; uid: number }
  | { t: 'block'; tick: number; uid: number; from: number }
  | { t: 'end'; tick: number; winner: Side; reason: 'tower' | 'time' };

export type Opponent =
  | { deckId: number } // scripted deck from decks.ts
  | { deck: number[]; address?: `0x${string}` }; // PVP defense deck (or any custom deck)

export interface MatchConfig {
  replayVersion?: 5 | 6; // Older matches keep their original bridge routing.
  deck: number[]; // player's 8 hero ids
  opponent: Opponent;
  seed: number; // uint32, part of the replay
  aiLevel?: number; // 0 easy, 1 normal, 2 hard. Default 1
  /** Wallet that plays side 0. Part of the replay hash so a published replay can't be claimed by someone else. */
  player?: `0x${string}`;
}

export interface MatchState {
  config: MatchConfig;
  tick: number;
  rng: number; // RNG state, uint32
  sides: [SideState, SideState];
  units: Unit[];
  nextUid: number;
  inputs: PlayerInput[]; // accepted player inputs, the replay
  events: SimEvent[]; // events produced by the last step() calls (cleared by drainEvents)
  over: boolean;
  winner: Side | null;
  endReason: 'tower' | 'time' | null;
}

export interface MatchResult {
  won: boolean;
  winner: Side;
  reason: 'tower' | 'time';
  towerHp: [number, number];
  ticks: number;
  seconds: number;
  replayHash: `0x${string}`;
}
