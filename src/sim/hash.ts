// Replay hash: keccak256 of a canonical JSON of everything needed to re-run a
// match (version, seed, both decks, the player's inputs). Uses only viem's
// hashing helpers, no wallet code.
import { keccak256, stringToHex } from 'viem';
import type { MatchConfig, PlayerInput } from './types';

export const REPLAY_VERSION = 3; // 3: obstacles and sidestep routes (arena.ts)
const ZERO = '0x0000000000000000000000000000000000000000';

export function canonicalReplay(config: MatchConfig, inputs: readonly PlayerInput[]): string {
  const opp = config.opponent;
  const opponent =
    'deckId' in opp
      ? { deckId: opp.deckId }
      : { address: (opp.address ?? '0x0000000000000000000000000000000000000000').toLowerCase(), deck: [...opp.deck] };
  // Fixed key order, inputs as [tick, heroId, lane] tuples.
  return JSON.stringify({
    v: REPLAY_VERSION,
    seed: config.seed >>> 0,
    aiLevel: config.aiLevel ?? 1,
    player: (config.player ?? ZERO).toLowerCase(),
    deck: [...config.deck],
    opponent,
    inputs: inputs.map((i) => [i.tick, i.heroId, i.lane]),
  });
}

export function replayHash(config: MatchConfig, inputs: readonly PlayerInput[]): `0x${string}` {
  return keccak256(stringToHex(canonicalReplay(config, inputs)));
}

/** Parse a canonical replay string back into config + inputs (for a replay viewer or verifier). */
export function parseReplay(json: string): { config: MatchConfig; inputs: PlayerInput[] } {
  const r = JSON.parse(json);
  const opponent =
    'deckId' in r.opponent
      ? { deckId: r.opponent.deckId as number }
      : { deck: r.opponent.deck as number[], address: r.opponent.address as `0x${string}` };
  return {
    config: { deck: r.deck, opponent, seed: r.seed, aiLevel: r.aiLevel, player: r.player },
    inputs: (r.inputs as [number, number, number][]).map(([tick, heroId, lane]) => ({ tick, heroId, lane: lane as 0 | 1 | 2 })),
  };
}
