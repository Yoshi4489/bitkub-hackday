import { describe, expect, it } from 'vitest';
import { MATCH_TICKS, runMatch, tick } from '../sim';
import { MockChain, ZERO_ADDRESS, rollHero, type Address } from './chainApi';
import { buyListing, cancelAuction, cancelListing, formatKub, listHero, loadAuctions, loadListings, parseKub, placeBid, sellerProceeds, settleAuction, startAuction, withdrawProceeds } from './market';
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

describe('auctions', () => {
  const BOB = '0x00000000000000000000000000000000000000c1' as Address;
  const CAROL = '0x00000000000000000000000000000000000000c2' as Address;
  const setup = () => {
    const chain = new MockChain(ME);
    let now = 1_000_000;
    chain.clock = () => now;
    const token = chain.mintTo(ME, 9);
    return { chain, token, tick: (s: number) => (now += s), now: () => now };
  };
  const as = (chain: MockChain, who: Address) => void (chain.me = who);

  it('sells a hero: approves once, escrows it, and shows it with a minimum bid', async () => {
    const { chain, token, now } = setup();
    const r = await startAuction(chain, token, '1', 3600);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.txHashes).toHaveLength(2);
    expect(await chain.ownedHeroes(ME)).toHaveLength(0); // held by the market
    const [a] = await loadAuctions(chain, now());
    expect(a).toMatchObject({ heroName: 'Pipe Serpent', mine: true, bidText: 'No bids', secondsLeft: 3600, minBid: 10n ** 18n });
    expect((await startAuction(chain, token, '1', 3600)).ok).toBe(false); // no longer yours
  });

  it('validates what the seller types', async () => {
    const { chain, token } = setup();
    expect((await startAuction(chain, token, '0', 3600)).ok).toBe(false);
    expect((await startAuction(chain, token, 'abc', 3600)).ok).toBe(false);
    expect((await startAuction(chain, token, '1', 10)).ok).toBe(false); // under 5 minutes
    expect((await startAuction(chain, 99n, '1', 3600)).ok).toBe(false);
  });

  it('bids: start price, 5% step, no self-bids, refunds the outbid bidder', async () => {
    const { chain, token, now } = setup();
    await startAuction(chain, token, '1', 3600);
    let [a] = await loadAuctions(chain, now());
    expect((await placeBid(chain, a, '2', now())).ok).toBe(false); // seller
    as(chain, BOB);
    [a] = await loadAuctions(chain, now());
    expect(await placeBid(chain, a, '0.99', now())).toMatchObject({ ok: false, reason: 'Bid at least 1 KUB' });
    expect((await placeBid(chain, a, '1', now())).ok).toBe(true);
    [a] = await loadAuctions(chain, now());
    expect(a).toMatchObject({ leading: true, bidText: '1 KUB', minBidText: '1.05 KUB' });
    as(chain, CAROL);
    [a] = await loadAuctions(chain, now());
    expect((await placeBid(chain, a, '1.04', now())).ok).toBe(false);
    expect((await placeBid(chain, a, '1.05', now())).ok).toBe(true);
    expect(await chain.pending(BOB)).toBe(10n ** 18n); // Bob gets his bid back via withdraw
    as(chain, BOB);
    expect((await withdrawProceeds(chain)).ok).toBe(true);
  });

  it('settles after the end: winner gets the hero, seller gets price minus 5%', async () => {
    const { chain, token, tick, now } = setup();
    await startAuction(chain, token, '1', 3600);
    as(chain, BOB);
    let [a] = await loadAuctions(chain, now());
    await placeBid(chain, a, '2', now());
    [a] = await loadAuctions(chain, now());
    expect((await settleAuction(chain, a, now())).ok).toBe(false); // still running
    tick(3601);
    [a] = await loadAuctions(chain, now());
    expect(a.secondsLeft).toBe(0);
    expect((await placeBid(chain, a, '3', now())).ok).toBe(false); // ended
    as(chain, CAROL);
    expect((await settleAuction(chain, a, now())).ok).toBe(true); // anyone can settle
    expect((await chain.ownedHeroes(BOB)).map((h) => h.tokenId)).toContain(token);
    expect(await chain.pending(ME)).toBe(sellerProceeds(2n * 10n ** 18n, 500));
    expect(await loadAuctions(chain, now())).toHaveLength(0);
  });

  it('a bid in the last two minutes extends the end', async () => {
    const { chain, token, tick, now } = setup();
    await startAuction(chain, token, '1', 300);
    tick(290);
    as(chain, BOB);
    const [a] = await loadAuctions(chain, now());
    await placeBid(chain, a, '1', now());
    const [b] = await loadAuctions(chain, now());
    expect(b.secondsLeft).toBe(120);
  });

  it('returns the hero when nobody bids, and cancel only works before a bid', async () => {
    const { chain, token, tick, now } = setup();
    await startAuction(chain, token, '1', 300);
    let [a] = await loadAuctions(chain, now());
    as(chain, BOB);
    [a] = await loadAuctions(chain, now());
    expect((await cancelAuction(chain, a)).ok).toBe(false); // not the seller
    await placeBid(chain, a, '1', now());
    as(chain, ME);
    [a] = await loadAuctions(chain, now());
    expect((await cancelAuction(chain, a)).ok).toBe(false); // has a bid

    const second = setup();
    await startAuction(second.chain, second.token, '1', 300);
    [a] = await loadAuctions(second.chain, second.now());
    expect((await cancelAuction(second.chain, a)).ok).toBe(true);
    expect(await second.chain.ownedHeroes(ME)).toHaveLength(1);

    await startAuction(second.chain, second.token, '1', 300);
    second.tick(301);
    [a] = await loadAuctions(second.chain, second.now());
    await settleAuction(second.chain, a, second.now());
    expect(await second.chain.ownedHeroes(ME)).toHaveLength(1); // came back, no bids
  });
});
