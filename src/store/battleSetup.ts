// Builds the real sim match for the Battle scene from the session (mode, deck, opponent).
// The only place the Battle scene touches session/chain state, so wiring changes stay here.
import { ARENAS, STARTER_DECK, arenaFor, deckForArena, startMatch, validateDeck, type Match } from '../sim';
import { newSeed } from '../sim/rng';
import { chain } from './chain-stub';
import { session } from './session';

export interface BattleSetup {
  match: Match;
  arena: number; // index into ARENAS, picks the background
  arenaName: string;
  opponentName: string;
  ranked: boolean;
  /** Present for ranked PVP: the rival's address, saved with the result. */
  rivalAddress: string | null;
}

export function setupBattle(): BattleSetup {
  const ranked = session.mode !== 'practice';
  const deck = validateDeck(session.deck) === null ? [...session.deck] : [...STARTER_DECK];
  const seed = newSeed();
  const player = ranked && chain.account ? (chain.account as `0x${string}`) : undefined;
  const arena = ranked ? arenaFor(chain.trophies) : 0;

  if (session.mode === 'ranked-pvp' && session.opponent && validateDeck(session.opponent.deck) === null) {
    const o = session.opponent;
    const match = startMatch({ deck, opponent: { deck: o.deck, address: o.address as `0x${string}` }, seed, aiLevel: 1, player });
    return { match, arena, arenaName: ARENAS[arena].name, opponentName: o.bot ? 'Clockwork bot' : `${o.address.slice(0, 6)}…${o.address.slice(-4)}`, ranked, rivalAddress: o.bot ? null : o.address };
  }
  const scripted = deckForArena(arena, seed);
  const match = startMatch({ deck, opponent: { deckId: scripted.id }, seed, player });
  return { match, arena, arenaName: ARENAS[arena].name, opponentName: scripted.name, ranked, rivalAddress: null };
}
