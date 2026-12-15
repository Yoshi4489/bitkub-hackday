import { describe, expect, it } from 'vitest';
import { MATCH_TICKS, runMatch, tick } from '../sim';
import { MockChain, ZERO_ADDRESS, rollHero, type Address } from './chainApi';
import { buyListing, cancelListing, formatKub, listHero, loadListings, parseKub, sellerProceeds, withdrawProceeds } from './market';
import { ResultQueue, applyTrophies, finishMatch, loadPvpOpponents, startPractice, startPvp, startRankedPve } from './modes';

const ME = '0x00000000000000000000000000000000000000a1' as Address;

describe('modes', () => {
  it('practice works with no chain and gives no trophies', () => {
    const s = startPractice(undefined, 0, 123);
    tick(s.match, MATCH_TICKS);
    const o = finishMatch(s)!;
    expect(o.mode).toBe('practice');
    expect(o.trophyDelta).toBe(0);
    expect(o.submission).toBeUndefined();
  });

  it('ranked PVE queues a submission and saves it in one tx', async () => {
    const chain = new MockChain(ME);
    await chain.createAccount();
    const q = new ResultQueue('test1');
    q.clear();
    for (const seed of [1, 2]) {
      const s = startRankedPve([0, 1, 2, 3, 4, 7, 0, 2], 0, seed);
      tick(s.match, MATCH_TICKS);
      finishMatch(s, q);
    }
    expect(q.pending).toHaveLength(2);
    const expected = applyTrophies(0, [...q.pending]);
    expect(await q.flush(chain)).toMatch(/^0x/);
    expect(q.pending).toHaveLength(0);
    expect(await chain.trophies(ME)).toBe(expected);
  });

  it('a cancelled save keeps the results', async () => {
    const chain = new MockChain(ME);
    chain.submitMatches = async () => {
      throw Object.assign(new Error('User rejected'), { code: 4001 });
    };
    const q = new ResultQueue('test2');
    q.clear();
    q.add({ replayHash: '0x01', won: true, opponent: ZERO_ADDRESS, replay: 'x' });
    expect(await q.flush(chain)).toBeNull();
    expect(q.pending).toHaveLength(1);
  });

  it('PVP loads real defense decks plus bots and the replay verifies', async () => {
    const chain = new MockChain(ME);
    await chain.createAccount();
    await chain.setDefenseDeck([0, 1, 2, 3, 4, 7, 0, 2]);
    const opps = await loadPvpOpponents(chain, ME, 300);
    expect(opps.length).toBeGreaterThanOrEqual(5);
    expect(opps.some((o) => o.address.toLowerCase() === ME)).toBe(false);
    const real = opps.find((o) => !o.bot)!;
    expect(real).toBeDefined();
    const s = startPvp([0, 1, 2, 3, 4, 7, 0, 2], real, 77);
    tick(s.match, MATCH_TICKS);
    const o = finishMatch(s)!;
    expect(o.mode).toBe('pvp');
    expect(o.submission!.opponent).toBe(real.address);
    expect(runMatch(s.match.state.config, s.match.state.inputs).replayHash).toBe(o.result.replayHash);
  });

  it('trophies never go below 0', () => {
    expect(applyTrophies(10, [{ replayHash: '0x1', won: false, opponent: ZERO_ADDRESS, replay: 'x' }])).toBe(0);
  });

  it('chest odds map to the right rarities', () => {
    expect(rollHero(0)).toBe(0);
    expect(rollHero(0.7)).toBeGreaterThanOrEqual(4);
    expect(rollHero(0.9)).toBeGreaterThanOrEqual(8);
    expect(rollHero(0.999)).toBeGreaterThanOrEqual(10);
  });
});

describe('market', () => {
  it('parses and formats KUB', () => {
    expect(parseKub('0.25')).toBe(250000000000000000n);
    expect(parseKub('abc')).toBeNull();
    expect(formatKub(1500000000000000000n)).toBe('1.5 KUB');
    expect(sellerProceeds(1000n, 500)).toBe(950n);
  });

  it('list (with approval), buy, withdraw', async () => {
    const chain = new MockChain(ME);
    const token = chain.mintTo(ME, 9);
    const r = await listHero(chain, token, '1');
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.txHashes).toHaveLength(2); // approve + list
    const [l] = await loadListings(chain);
    expect(l.heroName).toBe('Pipe Serpent');
    expect(l.mine).toBe(true);
    expect((await buyListing(chain, l)).ok).toBe(false); // own listing

    const BUYER = '0x00000000000000000000000000000000000000c1' as Address;
    chain.me = BUYER;
    expect((await buyListing(chain, l)).ok).toBe(true);
    expect((await chain.ownedHeroes(BUYER)).map((h) => h.tokenId)).toContain(token);

    chain.me = ME;
    expect(await chain.pending(ME)).toBe(sellerProceeds(10n ** 18n, 500));
    expect((await withdrawProceeds(chain)).ok).toBe(true);
    expect((await withdrawProceeds(chain)).ok).toBe(false);
  });

  it('cancel and guards', async () => {
    const chain = new MockChain(ME);
    const token = chain.mintTo(ME, 4);
    expect((await listHero(chain, token, '0')).ok).toBe(false);
    expect((await listHero(chain, 999n, '1')).ok).toBe(false);
    await listHero(chain, token, '0.5');
    const [l] = await loadListings(chain);
    expect((await cancelListing(chain, l)).ok).toBe(true);
    expect(await loadListings(chain)).toHaveLength(0);
  });
});
