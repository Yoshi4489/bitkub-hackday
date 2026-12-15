// Regression tests for the ranked result queue and ranked-deck checks.
import { describe, expect, it } from 'vitest';
import { MATCH_TICKS, tick } from '../sim';
import { MAX_BATCH, MockChain, ZERO_ADDRESS, type Address, type MatchSubmission } from './chainApi';
import { ResultQueue, checkRankedDeck, classifySubmitError, finishMatch, startRankedPve } from './modes';

const ME = '0x00000000000000000000000000000000000000a1' as Address;
const OTHER = '0x00000000000000000000000000000000000000c3' as Address;
const DECK = [0, 1, 2, 3, 4, 7, 0, 2];

/** Plays one real ranked match and returns its submission (valid hash + replay). */
function realSubmission(seed: number, player: Address = ME): MatchSubmission {
  const s = startRankedPve(DECK, 0, seed, player);
  tick(s.match, MATCH_TICKS);
  return finishMatch(s)!.submission!;
}

async function setup() {
  const chain = new MockChain(ME);
  await chain.createAccount();
  return chain;
}

describe('ResultQueue', () => {
  it('sends at most MAX_BATCH results per transaction and saves them all', async () => {
    const chain = await setup();
    const sizes: number[] = [];
    const orig = chain.submitMatches.bind(chain);
    chain.submitMatches = async (r) => (sizes.push(r.length), orig(r));
    const q = new ResultQueue('t-batch');
    q.clear();
    for (let i = 1; i <= MAX_BATCH + 5; i++) q.add(realSubmission(i));
    await q.flush(chain);
    expect(sizes).toEqual([MAX_BATCH, 5]);
    expect(q.pending).toHaveLength(0);
  });

  it('keeps results per wallet', async () => {
    const a = ResultQueue.forWallet(ME);
    const b = ResultQueue.forWallet(OTHER);
    a.clear();
    b.clear();
    a.add(realSubmission(1));
    expect(a.pending).toHaveLength(1);
    expect(b.pending).toHaveLength(0);
    // Same wallet from a new tab/reload sees them (storage is absent in Node, so only the guard is checked here).
    const chainOther = new MockChain(OTHER);
    await expect(a.flush(chainOther)).rejects.toThrow(/does not match/);
    expect(a.pending).toHaveLength(1);
    a.clear();
  });

  it('runs one flush at a time', async () => {
    const chain = await setup();
    let calls = 0;
    const orig = chain.submitMatches.bind(chain);
    chain.submitMatches = async (r) => (calls++, orig(r));
    const q = new ResultQueue('t-conc');
    q.clear();
    q.add(realSubmission(1));
    const [x, y] = await Promise.all([q.flush(chain), q.flush(chain)]);
    expect(calls).toBe(1);
    expect(x).toBe(y);
    expect(q.pending).toHaveLength(0);
  });

  it('removes results only after the tx is confirmed', async () => {
    const chain = await setup();
    const submit = chain.submitMatches.bind(chain);
    let submissions = 0;
    chain.submitMatches = (results) => { submissions++; return submit(results); };
    chain.waitForTx = async () => {
      throw new Error('network dropped');
    };
    const q = new ResultQueue('t-confirm');
    q.clear();
    q.add(realSubmission(1));
    await expect(q.flush(chain)).rejects.toThrow('network dropped');
    expect(q.pending).toHaveLength(1);
    expect(q.rejected).toHaveLength(0);
    chain.waitForTx = async () => {};
    expect(await q.flush(chain)).toMatch(/^0x/);
    expect(submissions).toBe(1);
    expect(q.pending).toHaveLength(0);
  });

  it('keeps results on retryable errors (TooFast, network) and the user can try again', async () => {
    const chain = await setup();
    let fail = true;
    const orig = chain.submitMatches.bind(chain);
    chain.submitMatches = async (r) => {
      if (fail) throw new Error('execution reverted: TooFast()');
      return orig(r);
    };
    const q = new ResultQueue('t-retry');
    q.clear();
    q.add(realSubmission(1));
    await expect(q.flush(chain)).rejects.toThrow('TooFast');
    expect(q.pending).toHaveLength(1);
    expect(q.rejected).toHaveLength(0);
    fail = false;
    expect(await q.flush(chain)).toMatch(/^0x/);
    expect(q.pending).toHaveLength(0);
  });

  it('one invalid result is set aside and the rest still save', async () => {
    const chain = await setup();
    const q = new ResultQueue('t-poison');
    q.clear();
    q.add(realSubmission(1));
    q.add({ replayHash: '0x1234', won: true, opponent: ZERO_ADDRESS, replay: 'not the preimage' });
    q.add(realSubmission(3));
    await q.flush(chain);
    expect(q.pending).toHaveLength(0);
    expect(q.rejected).toHaveLength(1);
    expect(q.rejected[0].submission.replayHash).toBe('0x1234');
    expect(chain.claimed.size).toBe(2); // the two good results were saved
  });

  it('a result that already landed is dropped, not rejected', async () => {
    const chain = await setup();
    const sub = realSubmission(1);
    await chain.submitMatches([sub]); // landed, but the app never saw the confirmation
    const q = new ResultQueue('t-landed');
    q.clear();
    q.add(sub);
    await q.flush(chain);
    expect(q.pending).toHaveLength(0);
    expect(q.rejected).toHaveLength(0);
    expect(chain.claimed.size).toBe(1); // saved once
  });

  it('a cancelled wallet prompt (4001) keeps everything and does not throw', async () => {
    const chain = await setup();
    chain.submitMatches = async () => {
      throw Object.assign(new Error('rejected'), { code: 4001 });
    };
    const q = new ResultQueue('t-cancel');
    q.clear();
    q.add(realSubmission(1));
    expect(await q.flush(chain)).toBeNull();
    expect(q.pending).toHaveLength(1);
    expect(q.rejected).toHaveLength(0);
  });

  it('classifies errors, including viem-style nested causes and raw selectors', () => {
    expect(classifySubmitError({ code: 4001 })).toBe('cancelled');
    expect(classifySubmitError(new Error('The contract function reverted with InvalidResult()'))).toBe('permanent');
    expect(classifySubmitError({ message: 'x', cause: { data: { errorName: 'InvalidOpponent' } } })).toBe('permanent');
    expect(classifySubmitError(new Error('reverted: TooFast()'))).toBe('retry');
    expect(classifySubmitError(new Error('fetch failed'))).toBe('retry');
  });
});

describe('MockChain mirrors the contract limits', () => {
  it('rejects wrong preimage, duplicates (even across wallets), oversize batches and bad opponents', async () => {
    const chain = await setup();
    const good = realSubmission(1);
    await expect(chain.submitMatches([{ ...good, replay: good.replay + ' ' }])).rejects.toThrow('InvalidResult');
    await chain.submitMatches([good]);
    await expect(chain.submitMatches([good])).rejects.toThrow('InvalidResult');
    await expect(chain.submitMatches([])).rejects.toThrow('InvalidResult');
    const many = Array.from({ length: MAX_BATCH + 1 }, (_, i) => realSubmission(100 + i));
    await expect(chain.submitMatches(many)).rejects.toThrow('InvalidResult');
    await expect(chain.submitMatches([{ ...realSubmission(2), opponent: ME }])).rejects.toThrow('InvalidOpponent');
  });
});

describe('ranked deck ownership', () => {
  it('allows starters, rejects heroes the wallet does not own, accepts owned NFTs', async () => {
    const chain = await setup();
    expect(await checkRankedDeck(chain, DECK)).toBeNull();
    expect(await checkRankedDeck(chain, [11, 11, 11, 11, 11, 11, 11, 11])).toMatch(/do not own Brass Elephant/);
    chain.mintTo(ME, 11);
    expect(await checkRankedDeck(chain, [11, ...DECK.slice(1)])).toBeNull();
  });
  it('rejects bad decks and a missing wallet', async () => {
    const chain = await setup();
    expect(await checkRankedDeck(chain, [])).toMatch(/needs 4 to 8/);
    expect(await checkRankedDeck(chain, [99, 0, 0, 0, 0, 0, 0, 0])).toMatch(/Unknown hero/);
    expect(await checkRankedDeck(new MockChain(null), DECK)).toMatch(/Connect/);
  });
});
