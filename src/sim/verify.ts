// Independent check of a published replay (the bytes in the on-chain ReplayPublished event).
// Anyone can run this: no wallet, no chain, same sim as the game.
import { keccak256, stringToHex } from 'viem';
import { parseReplay } from './hash';
import { runMatch, validateDeck } from './sim';

export interface VerifyOptions {
  /** The wallet that submitted it (event `player`). The replay must name the same wallet. */
  player?: string;
  /** The result the wallet claimed on-chain. */
  claimedWon?: boolean;
  /** Hero types the wallet owned (starters + NFTs). If given, the deck must be a subset. */
  ownedHeroes?: readonly number[];
}

export type VerifyResult = { ok: true; won: boolean } | { ok: false; reason: string };

export function verifyReplay(replayJson: string, replayHash: string, opts: VerifyOptions = {}): VerifyResult {
  if (keccak256(stringToHex(replayJson)).toLowerCase() !== replayHash.toLowerCase()) return { ok: false, reason: 'hash mismatch' };
  let parsed;
  try {
    parsed = parseReplay(replayJson);
  } catch {
    return { ok: false, reason: 'unparseable replay' };
  }
  const { config, inputs } = parsed;
  if (opts.player && (config.player ?? '').toLowerCase() !== opts.player.toLowerCase()) return { ok: false, reason: 'replay belongs to another wallet' };
  if (validateDeck(config.deck)) return { ok: false, reason: 'invalid player deck' };
  if (opts.ownedHeroes && config.deck.some((h) => !opts.ownedHeroes!.includes(h))) return { ok: false, reason: 'deck uses heroes the wallet does not own' };
  let won: boolean;
  try {
    won = runMatch(config, inputs).won;
  } catch (e) {
    return { ok: false, reason: `replay does not run: ${(e as Error).message}` };
  }
  if (opts.claimedWon !== undefined && won !== opts.claimedWon) return { ok: false, reason: `claimed ${opts.claimedWon ? 'win' : 'loss'}, replay is a ${won ? 'win' : 'loss'}` };
  return { ok: true, won };
}
