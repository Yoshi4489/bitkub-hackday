import { checkRankedDeck, startPractice, startPvp, startRankedPve, type Session } from '../game/modes';
import { ARENAS, arenaFor, type Match } from '../sim';
import { player, playerChain } from './player';
import { session } from './session';

export interface BattleSetup {
  game: Session;
  match: Match;
  arena: number;
  arenaName: string;
  opponentName: string;
  ranked: boolean;
}

export async function setupBattle(): Promise<BattleSetup> {
  const { mode, opponent } = session;
  const deck = [...session.deck];
  const { address, account } = player;
  const trophies = account?.trophies ?? 0;
  const arena = mode === 'practice' ? 0 : arenaFor(trophies);
  let game: Session;
  if (mode === 'practice') {
    game = startPractice(deck, arena);
  } else {
    if (!address || !account?.hasAccount) throw new Error('Connect a ranked account to play.');
    const error = await checkRankedDeck(playerChain(), deck);
    if (error) throw new Error(error);
    if (address !== player.address) throw new Error('Wallet changed. Start the match again.');
    if (mode === 'pvp' && !opponent) throw new Error('Choose a rival first.');
    game = mode === 'pvp' && opponent
      ? startPvp(deck, opponent, undefined, address)
      : startRankedPve(deck, trophies, undefined, address);
  }
  return { game, match: game.match, arena, arenaName: ARENAS[arena].name, opponentName: game.opponentName, ranked: mode !== 'practice' };
}
