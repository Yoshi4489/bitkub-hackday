// Replay hashes, independent verification, invalid decks and match-ending conditions.
import { keccak256, stringToHex } from 'viem';
import { describe, expect, it } from 'vitest';
import { SCRIPTED_DECKS } from './decks';
import { canonicalReplay, parseReplay } from './hash';
import { STARTER_DECK } from './heroes';
import { createMatch, matchResult, runMatch, step, MATCH_TICKS, TOWER_HP } from './sim';
import { botMatch } from './testkit';
import { playCard, startMatch, verifyReplay } from './index';
import type { MatchConfig } from './types';

const PLAYER = '0x00000000000000000000000000000000000000A1' as const;
const cfg = (over: Partial<MatchConfig> = {}): MatchConfig => ({ deck: [...STARTER_DECK], opponent: { deckId: 0 }, seed: 7, player: PLAYER, ...over });

describe('replay hash', () => {
  it('is pinned: a change here means old replays no longer verify (bump REPLAY_VERSION)', () => {
    const json = canonicalReplay(cfg({ replayVersion: 6 }), [{ tick: 40, heroId: 0, lane: 1 }]);
    expect(json).toBe('{"v":6,"seed":7,"aiLevel":1,"player":"0x00000000000000000000000000000000000000a1","deck":[0,1,2,3,4,7,0,2],"opponent":{"deckId":0},"inputs":[[40,0,1]]}');
    expect(parseReplay(json).config.replayVersion).toBe(6);
    expect(keccak256(stringToHex(json))).toBe('0xb9f0be7a1f2a0ed8cda2ea158c6c43c8aca1b466ecee57d84ecf02252e020764');
  });
  it('is the same for a live match, a replay and a bot run', () => {
    const { result, inputs } = botMatch(cfg({ deck: [...STARTER_DECK] }), 3);
    expect(runMatch(cfg(), inputs).replayHash).toBe(result.replayHash);
    expect(runMatch(cfg(), inputs).replayHash).toBe(result.replayHash);
  });
  it('changes with the player wallet, so a replay cannot be claimed by someone else', () => {
    const a = runMatch(cfg(), []).replayHash;
    const b = runMatch(cfg({ player: '0x00000000000000000000000000000000000000b2' }), []).replayHash;
    expect(a).not.toBe(b);
  });
  it('is the same whether the wallet address is checksummed or lowercase', () => {
    expect(runMatch(cfg(), []).replayHash).toBe(runMatch(cfg({ player: PLAYER.toLowerCase() as `0x${string}` }), []).replayHash);
  });
});

describe('verifyReplay', () => {
  const { result, inputs } = botMatch(cfg(), 5);
  const replay = canonicalReplay(createMatch(cfg()).config, inputs);
  it('accepts an honest replay and the claimed result', () => {
    expect(keccak256(stringToHex(replay))).toBe(result.replayHash);
    expect(verifyReplay(replay, result.replayHash, { player: PLAYER, claimedWon: result.won })).toEqual({ ok: true, won: result.won });
  });
  it('catches a forged win, a copied replay, a wrong hash and a deck the wallet does not own', () => {
    expect(verifyReplay(replay, result.replayHash, { claimedWon: !result.won })).toMatchObject({ ok: false });
    expect(verifyReplay(replay, result.replayHash, { player: '0x00000000000000000000000000000000000000b2' })).toMatchObject({ ok: false, reason: /another wallet/ });
    expect(verifyReplay(replay, '0x' + '11'.repeat(32))).toMatchObject({ ok: false, reason: 'hash mismatch' });
    expect(verifyReplay(replay, result.replayHash, { ownedHeroes: [0, 1] })).toMatchObject({ ok: false, reason: /does not own/ });
    expect(verifyReplay('{bad', keccak256(stringToHex('{bad')))).toMatchObject({ ok: false, reason: 'unparseable replay' });
  });
});

describe('invalid decks and inputs', () => {
  it('startMatch throws on an empty, short, long or unknown-hero deck', () => {
    for (const deck of [[], [0, 1, 2], [0, 1, 2, 3, 4, 7, 0, 2, 1], [0, 1, 2, 3, 4, 7, 0, 99], [0, 1, 2, 3, 4, 7, 0, 1.5]])
      expect(() => startMatch({ deck, opponent: { deckId: 0 } })).toThrow();
    expect(() => startMatch({ deck: [...STARTER_DECK], opponent: { deck: [] } })).toThrow();
  });
  it('runMatch ignores impossible inputs and they stay out of the hash', () => {
    const base = runMatch(cfg(), []);
    const junk = runMatch(cfg(), [
      { tick: 0, heroId: 11, lane: 0 }, // not in hand
      { tick: 0, heroId: 0, lane: 9 as 0 }, // bad lane
      { tick: -5, heroId: 0, lane: 0 },
      { tick: MATCH_TICKS + 50, heroId: 0, lane: 0 },
    ]);
    expect(junk.replayHash).toBe(base.replayHash);
  });
  it('zero steam: a card is refused until steam arrives', () => {
    const m = startMatch(cfg());
    m.state.sides[0].steam = 0;
    const card = m.state.sides[0].hand[0];
    expect(playCard(m, card, 0)).toEqual({ ok: false, reason: 'Not enough steam' });
    expect(m.state.inputs).toHaveLength(0);
    expect(playCard(m, 99, 0).ok).toBe(false); // not in hand
  });
});

describe('match ending', () => {
  const run = (mutate: (s: ReturnType<typeof createMatch>) => void, ticks = 5) => {
    const s = createMatch(cfg());
    mutate(s);
    for (let i = 0; i < ticks && !s.over; i++) step(s);
    return s;
  };
  it('a broken enemy tower ends the match early with a player win', () => {
    const s = run((m) => (m.sides[1].towerHp = 0), 1);
    expect(matchResult(s)).toMatchObject({ won: true, reason: 'tower' });
  });
  it('a broken player tower is a loss', () => {
    expect(matchResult(run((m) => (m.sides[0].towerHp = 0), 1))).toMatchObject({ won: false, reason: 'tower' });
  });
  it('both towers broken on the same tick is a loss for the player', () => {
    expect(matchResult(run((m) => ((m.sides[0].towerHp = 0), (m.sides[1].towerHp = 0)), 1))).toMatchObject({ won: false, reason: 'tower' });
  });
  it('at 120 s the higher tower wins, and an exact tie is a loss', () => {
    const win = run((m) => ((m.tick = MATCH_TICKS - 1), (m.sides[1].towerHp = TOWER_HP - 1)), 1);
    expect(matchResult(win)).toMatchObject({ won: true, reason: 'time', ticks: MATCH_TICKS });
    const lose = run((m) => ((m.tick = MATCH_TICKS - 1), (m.sides[0].towerHp = TOWER_HP - 1)), 1);
    expect(matchResult(lose)).toMatchObject({ won: false, reason: 'time' });
    const tie = run((m) => (m.tick = MATCH_TICKS - 1), 1);
    expect(matchResult(tie)).toMatchObject({ won: false, reason: 'time' });
  });
  it('no result before the end, and step() after the end changes nothing', () => {
    const s = createMatch(cfg());
    expect(matchResult(s)).toBeNull();
    s.sides[1].towerHp = 0;
    step(s);
    const t = s.tick;
    step(s);
    expect(s.tick).toBe(t);
  });
  it('every scripted deck finishes within the time limit', () => {
    for (const d of SCRIPTED_DECKS) expect(runMatch(cfg({ opponent: { deckId: d.id } }), []).ticks).toBeLessThanOrEqual(MATCH_TICKS);
  });
});
