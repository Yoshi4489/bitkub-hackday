// Replay hash: keccak256 of a canonical JSON of everything needed to re-run a
// match (version, seed, both decks, the player's inputs). Uses only viem's
// hashing helpers, no wallet code.
import { keccak256, stringToHex } from 'viem';
import { validPlacement } from './arena';
import type { MatchConfig, PlayerInput } from './types';

export const REPLAY_VERSION = 7; // full-width bridge approaches
const ZERO = '0x0000000000000000000000000000000000000000';

export function canonicalReplay(config: MatchConfig, inputs: readonly PlayerInput[]): string {
  const opp = config.opponent;
  const opponent =
    'deckId' in opp
      ? { deckId: opp.deckId }
      : { address: (opp.address ?? '0x0000000000000000000000000000000000000000').toLowerCase(), deck: [...opp.deck] };
  // Fixed key order, inputs as [tick, heroId, lane] with optional x, pos.
  return JSON.stringify({
    v: config.replayVersion ?? REPLAY_VERSION,
    seed: config.seed >>> 0,
    aiLevel: config.aiLevel ?? 1,
    player: (config.player ?? ZERO).toLowerCase(),
    deck: [...config.deck],
    opponent,
    inputs: inputs.map(i => i.spawn ? [i.tick, i.heroId, i.lane, i.spawn.x, i.spawn.pos] : [i.tick, i.heroId, i.lane]),
  });
}

export function replayHash(config: MatchConfig, inputs: readonly PlayerInput[]): `0x${string}` {
  return keccak256(stringToHex(canonicalReplay(config, inputs)));
}

/** Parse a canonical replay string back into config + inputs (for a replay viewer or verifier). */
export function parseReplay(json: string): { config: MatchConfig; inputs: PlayerInput[] } {
  const r = JSON.parse(json);
  if (r.v !== REPLAY_VERSION && r.v !== 6 && r.v !== 5) throw new Error('Unsupported replay version');
  const opponent =
    'deckId' in r.opponent
      ? { deckId: r.opponent.deckId as number }
      : { deck: r.opponent.deck as number[], address: r.opponent.address as `0x${string}` };
  return {
    config: { deck: r.deck, opponent, seed: r.seed, aiLevel: r.aiLevel, player: r.player,
      ...(r.v === 5 || r.v === 6 ? { replayVersion: r.v } : {}) },
    inputs: (r.inputs as number[][]).map(row => {
      if (row.length !== 3 && row.length !== 5) throw new Error('Bad deployment');
      const [tick, heroId, lane, x, pos] = row;
      if (lane !== 0 && lane !== 1) throw new Error('Bad lane');
      if (row.length === 3) return { tick, heroId, lane };
      const spawn = { x, pos };
      if (!validPlacement(spawn, lane, 0)) throw new Error('Bad deployment');
      return { tick, heroId, lane, spawn };
    }),
  };
}
