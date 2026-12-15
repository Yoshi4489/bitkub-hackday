// Helpers for tests and balance runs: a bot plays side 0 with its own RNG,
// so the recorded inputs replay exactly without the bot.
import { aiDecide } from './ai';
import { makeRng } from './rng';
import { createMatch, matchResult, playerPlay, step } from './sim';
import type { MatchConfig, MatchResult, PlayerInput } from './types';

export function botMatch(config: MatchConfig, botSeed = 1, botLevel = 1): { result: MatchResult; inputs: PlayerInput[] } {
  const state = createMatch(config);
  const rand = makeRng(botSeed);
  while (!state.over) {
    const mv = aiDecide(state, 0, rand, botLevel);
    if (mv) playerPlay(state, mv.heroId, mv.lane);
    step(state);
    state.events.length = 0;
  }
  return { result: matchResult(state)!, inputs: state.inputs };
}
