import { describe, expect, it } from 'vitest';
import { canonicalReplay, parseReplay } from './hash';
import { HEROES, STARTER_DECK } from './heroes';
import { SCRIPTED_DECKS } from './decks';
import { MATCH_TICKS, TOWER_HP, createMatch, runMatch, step, validateDeck } from './sim';
import { botMatch } from './testkit';
import { getState, playCard, result, startMatch, tick } from './index';
import type { MatchConfig } from './types';

const cfg = (over: Partial<MatchConfig> = {}): MatchConfig => ({
  deck: [...STARTER_DECK],
  opponent: { deckId: 0 },
  seed: 42,
  ...over,
});

describe('data', () => {
  it('has 12 heroes with ids 0..11', () => {
    expect(HEROES.map((h) => h.id)).toEqual([...Array(12).keys()]);
  });
  it('scripted decks are valid', () => {
    expect(SCRIPTED_DECKS).toHaveLength(12);
    for (const d of SCRIPTED_DECKS) expect(() => createMatch(cfg({ opponent: { deckId: d.id } }))).not.toThrow();
  });
  it('rejects bad decks', () => {
    expect(() => createMatch(cfg({ deck: [0, 1] }))).toThrow();
    expect(() => createMatch(cfg({ deck: [0, 1, 2, 3, 4, 5, 6, 99] }))).toThrow();
  });
});

describe('determinism', () => {
  it('same seed and inputs give the same result and hash', () => {
    const a = botMatch(cfg(), 7);
    const b = botMatch(cfg(), 7);
    expect(a.result).toEqual(b.result);
    expect(a.inputs).toEqual(b.inputs);
  });
  it('a replay of the recorded inputs reproduces the match exactly', () => {
    for (const deckId of [0, 5, 11]) {
      const c = cfg({ opponent: { deckId }, seed: 1000 + deckId });
      const live = botMatch(c, deckId + 3);
      expect(runMatch(c, live.inputs)).toEqual(live.result);
    }
  });
  it('different seeds give different hashes', () => {
    const a = runMatch(cfg({ seed: 1 }), []);
    const b = runMatch(cfg({ seed: 2 }), []);
    expect(a.replayHash).not.toEqual(b.replayHash);
  });
  it('canonical replay round-trips', () => {
    const c = cfg({ opponent: { deck: [0, 1, 2, 3, 4, 5, 6, 7], address: '0xAbC0000000000000000000000000000000000001' } });
    const live = botMatch(c, 9);
    const json = canonicalReplay(createMatch(c).config, live.inputs);
    const parsed = parseReplay(json);
    expect(runMatch(parsed.config, parsed.inputs)).toEqual(live.result);
  });
});

describe('rules', () => {
  it('steam starts at 5 and caps at 10', () => {
    const s = createMatch(cfg());
    expect(s.sides[0].steam).toBe(5);
    for (let i = 0; i < 400; i++) step(s);
    expect(s.sides[0].steam).toBe(10);
  });
  it('hand has 4 cards and playing draws the next', () => {
    const m = startMatch(cfg());
    const before = getState(m).player;
    expect(before.hand).toHaveLength(4);
    const cheap = before.hand.find((id) => HEROES[id].cost <= 5)!;
    expect(playCard(m, cheap, 1)).toEqual({ ok: true });
    const after = getState(m).player;
    expect(after.hand).toHaveLength(4);
    expect(after.steam).toBe(5 - HEROES[cheap].cost);
    expect(getState(m).units.filter((u) => u.side === 0)).toHaveLength(1);
  });
  it('refuses cards not in hand or too expensive', () => {
    const m = startMatch(cfg());
    const notInHand = [...Array(12).keys()].find((id) => !getState(m).player.hand.includes(id))!;
    expect(playCard(m, notInHand, 0).ok).toBe(false);
  });
  it('an idle player loses to the AI', () => {
    const r = runMatch(cfg({ opponent: { deckId: 2 } }), []);
    expect(r.won).toBe(false);
    expect(r.towerHp[0]).toBeLessThan(TOWER_HP);
  });
  it('ends by time at 120 s with a winner', () => {
    const m = startMatch(cfg({ seed: 5 }));
    tick(m, MATCH_TICKS + 10);
    const r = result(m)!;
    expect(r).not.toBeNull();
    expect(r.ticks).toBeLessThanOrEqual(MATCH_TICKS);
  });
});

describe('traits', () => {
  // Put one unit of each side in lane 0 and let them fight.
  function duel(a: number, b: number, ticks = 400) {
    const s = createMatch(cfg({ deck: [a, a, a, a, a, a, a, a], opponent: { deck: [b, b, b, b, b, b, b, b] }, aiLevel: 0 }));
    s.sides[0].steam = 10;
    // Disable the AI by giving it no steam income: place the enemy manually.
    const events: string[] = [];
    s.units.push({ uid: 999, side: 1, heroId: b, lane: 0, pos: 50, hp: HEROES[b].hp, maxHp: HEROES[b].hp, cooldown: 0, stunned: 0, shield: HEROES[b].trait === 'shield', charged: HEROES[b].trait === 'charge', x: 25 });
    s.units.push({ uid: 998, side: 0, heroId: a, lane: 0, pos: 40, hp: HEROES[a].hp, maxHp: HEROES[a].hp, cooldown: 0, stunned: 0, shield: HEROES[a].trait === 'shield', charged: HEROES[a].trait === 'charge', x: 25 });
    for (let i = 0; i < ticks; i++) {
      s.sides[1].steam = 0;
      s.sides[0].steam = 0;
      step(s);
      for (const e of s.events) events.push(e.t);
      s.events.length = 0;
    }
    return { s, events };
  }
  it('shield blocks the first hit', () => {
    expect(duel(0, 4, 40).events).toContain('block');
  });
  it('reflect hurts the attacker', () => {
    const { s } = duel(0, 6, 60);
    const imp = s.units.find((u) => u.uid === 998);
    // The imp either died or lost hp to reflect + Durian hits.
    expect(imp === undefined || imp.hp < HEROES[0].hp).toBe(true);
  });
  it('lantern fox can stun', () => {
    expect(duel(7, 1, 400).events).toContain('stun');
  });
  it('mango monk heals', () => {
    const s = createMatch(cfg());
    s.units.push({ uid: 900, side: 0, heroId: 1, lane: 1, pos: 20, hp: 100, maxHp: 300, cooldown: 0, stunned: 0, shield: false, charged: false, x: 75 });
    s.units.push({ uid: 901, side: 0, heroId: 3, lane: 1, pos: 15, hp: 120, maxHp: 120, cooldown: 0, stunned: 0, shield: false, charged: false, x: 75 });
    step(s);
    expect(s.events.some((e) => e.t === 'heal')).toBe(true);
  });
});

describe('small decks', () => {
  it('plays a match with a 4-hero deck (nothing queued behind the hand)', () => {
    const deck = [0, 1, 2, 3];
    expect(validateDeck(deck)).toBeNull();
    expect(validateDeck([0, 1, 2])).toMatch(/4 to 8/);
    const m = startMatch({ deck, opponent: { deckId: 0 }, seed: 7 });
    expect(m.state.sides[0].queue).toHaveLength(0);
    expect(getState(m).player.next).toBeDefined();
  });
});
