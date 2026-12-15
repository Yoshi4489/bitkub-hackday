// Game modes on top of the sim: Practice, Ranked PVE, Ranked PVP (async).
// Practice never touches the chain. Ranked results queue up locally and are
// saved in one transaction (submitMatches) when the player taps Save.
import { toFunctionSelector } from 'viem';
import { BOT_DEFENSES, HEROES, STARTER_DECK, STARTER_HEROES, arenaFor, canonicalReplay, deckForArena, result as simResult, startMatch, validateDeck } from '../sim';
import type { Match, MatchResult } from '../sim';
import { newSeed } from '../sim/rng';
import { MAX_BATCH, ZERO_ADDRESS, type Address, type GameChain, type MatchSubmission } from './chainApi';

export type Mode = 'practice' | 'pve' | 'pvp';

export const TROPHIES = { pveWin: 30, pvpWin: 40, loss: -20 } as const;

export interface PvpOpponent {
  address: Address; // ZERO_ADDRESS for a bot
  name: string;
  trophies: number;
  deck: number[];
  bot: boolean;
}

export interface Session {
  mode: Mode;
  match: Match;
  opponentName: string;
  opponentAddress: Address; // ZERO_ADDRESS for scripted/bot
  player?: Address; // wallet playing, bound into the replay hash
}

export interface Outcome {
  mode: Mode;
  result: MatchResult;
  trophyDelta: number; // what the ladder will do once saved (0 in practice)
  /** Present for ranked modes: what goes into submitMatches. */
  submission?: MatchSubmission;
}

// ---- starting matches ----

/** Free practice: starter deck by default, an Gear Alley deck, no wallet, nothing saved. */
export function startPractice(deck: number[] = [...STARTER_DECK], arena = 0, seed = newSeed()): Session {
  const opp = deckForArena(arena, seed);
  return { mode: 'practice', match: startMatch({ deck, opponent: { deckId: opp.id }, seed }), opponentName: opp.name, opponentAddress: ZERO_ADDRESS };
}

/** Ranked PVE: a scripted deck matched to the player's arena. */
export function startRankedPve(deck: number[], trophies: number, seed = newSeed(), player?: Address): Session {
  const opp = deckForArena(arenaFor(trophies), seed);
  return { mode: 'pve', match: startMatch({ deck, opponent: { deckId: opp.id }, seed, player }), opponentName: opp.name, opponentAddress: ZERO_ADDRESS, player };
}

/** Ranked PVP: the opponent's saved defense deck, played by the scripted AI. */
export function startPvp(deck: number[], opp: PvpOpponent, seed = newSeed(), player?: Address): Session {
  const err = validateDeck(opp.deck);
  if (err) throw new Error(`Opponent deck invalid: ${err}`);
  return {
    mode: opp.bot ? 'pve' : 'pvp',
    match: startMatch({ deck, opponent: { deck: opp.deck, address: opp.address }, seed, aiLevel: 1, player }),
    opponentName: opp.name,
    opponentAddress: opp.bot ? ZERO_ADDRESS : opp.address,
    player,
  };
}

// ---- PVP opponent list ----

const short = (a: Address) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Opponents: the top 10 plus players within 200 trophies, who have a defense
 * deck, excluding me. Bots fill the list up to 5. Reads go through the chain
 * layer, which should batch them (Multicall3).
 */
export async function loadPvpOpponents(chain: GameChain, me: Address | null, myTrophies: number, maxScan = 50): Promise<PvpOpponent[]> {
  const count = Math.min(await chain.playerCount(), maxScan);
  const addrs = await Promise.all(Array.from({ length: count }, (_, i) => chain.playerAt(i)));
  const top = new Set((await chain.topTen()).map((t) => t.addr.toLowerCase()));
  const rows = await Promise.all(
    addrs.map(async (address) => ({ address, trophies: await chain.trophies(address), deck: await chain.defenseDeck(address) })),
  );
  const real: PvpOpponent[] = rows
    .filter((r) => r.deck && validateDeck(r.deck) === null)
    .filter((r) => !me || r.address.toLowerCase() !== me.toLowerCase())
    .filter((r) => top.has(r.address.toLowerCase()) || Math.abs(r.trophies - myTrophies) <= 200)
    .map((r) => ({ address: r.address, name: short(r.address), trophies: r.trophies, deck: r.deck!, bot: false }));
  const bots: PvpOpponent[] = BOT_DEFENSES.map((b) => ({ address: ZERO_ADDRESS, name: b.name, trophies: b.trophies, deck: [...b.deck], bot: true }));
  const list = [...real];
  for (const b of bots.sort((x, y) => Math.abs(x.trophies - myTrophies) - Math.abs(y.trophies - myTrophies))) {
    if (list.length >= 5) break;
    list.push(b);
  }
  return list.sort((a, b) => b.trophies - a.trophies);
}

// ---- finishing and saving ----

/** Call once result(match) is non-null. Ranked outcomes are queued for saving. */
export function finishMatch(s: Session, queue?: ResultQueue): Outcome | null {
  const r = simResult(s.match);
  if (!r) return null;
  if (s.mode === 'practice') return { mode: s.mode, result: r, trophyDelta: 0 };
  const trophyDelta = r.won ? (s.mode === 'pvp' ? TROPHIES.pvpWin : TROPHIES.pveWin) : TROPHIES.loss;
  const replay = canonicalReplay(s.match.state.config, s.match.state.inputs);
  const submission: MatchSubmission = { replayHash: r.replayHash, won: r.won, opponent: s.opponentAddress, replay };
  queue?.add(submission);
  return { mode: s.mode, result: r, trophyDelta, submission };
}

/** Trophies after a set of results, with the floor at 0 (matches the contract). */
export function applyTrophies(start: number, subs: MatchSubmission[]): number {
  let t = start;
  for (const s of subs) t = s.won ? t + (s.opponent === ZERO_ADDRESS ? TROPHIES.pveWin : TROPHIES.pvpWin) : Math.max(0, t + TROPHIES.loss);
  return t;
}

/**
 * Ranked decks must only use heroes the wallet owns: the 6 starters plus its hero NFTs.
 * The contract can't check this for the player's own deck (decks live in the browser),
 * so scenes call this before starting a ranked match or saving a defense deck, and
 * verifyReplay(..., { ownedHeroes }) lets anyone check it afterwards.
 */
export async function checkRankedDeck(chain: GameChain, deck: number[]): Promise<string | null> {
  const err = validateDeck(deck);
  if (err) return err;
  const me = chain.account();
  if (!me) return 'Connect a wallet first';
  const owned = new Set<number>([...STARTER_HEROES, ...(await chain.ownedHeroes(me)).map((h) => h.heroType)]);
  const missing = deck.find((id) => !owned.has(id));
  return missing === undefined ? null : `You do not own ${HEROES[missing].name}`;
}

// ---- saving results ----

export interface RejectedResult {
  submission: MatchSubmission;
  reason: string;
}

/** Contract reverts that will never succeed for that result (bad or duplicate replay, bad opponent). */
const PERMANENT = ['InvalidResult', 'InvalidOpponent'].map((name) => ({ name, selector: toFunctionSelector(`${name}()`) }));

function errorText(e: unknown): string {
  const parts: string[] = [];
  for (let cur = e as Record<string, unknown> | undefined, depth = 0; cur && depth < 6; cur = cur.cause as typeof cur, depth++) {
    for (const k of ['message', 'shortMessage', 'details', 'name']) if (typeof cur[k] === 'string') parts.push(cur[k] as string);
    const data = cur.data as { errorName?: string } | string | undefined;
    if (typeof data === 'string') parts.push(data);
    else if (data?.errorName) parts.push(data.errorName);
  }
  return parts.join(' ');
}

/** 'permanent': this result can never be saved. 'retry': keep it and try again later (TooFast, network, unknown). */
export function classifySubmitError(e: unknown): 'cancelled' | 'permanent' | 'retry' {
  if (isUserCancel(e)) return 'cancelled';
  const text = errorText(e);
  return PERMANENT.some((p) => text.includes(p.name) || text.toLowerCase().includes(p.selector)) ? 'permanent' : 'retry';
}

/**
 * Unsaved ranked results, one queue per wallet (use ResultQueue.forWallet). Kept in
 * localStorage so a reload does not lose them. flush() sends them in transactions of at
 * most MAX_BATCH, one at a time, and only drops a result once its tx is confirmed.
 * A result the contract will never accept moves to `rejected` instead of blocking the rest.
 */
export class ResultQueue {
  private items: MatchSubmission[] = [];
  private bad: RejectedResult[] = [];
  private inflight: Promise<Address | null> | null = null;
  private wallet: string | null = null;
  private submitted: { hash: Address; replays: Address[] } | null = null;
  constructor(private storageKey = 'bhd.pendingResults') {
    this.items = this.load(storageKey) ?? [];
    this.bad = this.load(storageKey + '.rejected') ?? [];
    try {
      const sent = JSON.parse(globalThis.localStorage?.getItem(storageKey + '.sent') ?? 'null');
      if (sent && /^0x[0-9a-f]{64}$/i.test(sent.hash) && Array.isArray(sent.replays)) this.submitted = sent;
    } catch { /* Storage can be unavailable. */ }
  }
  /** Queue for one wallet, so results never get submitted from another account. */
  static forWallet(address: Address, deployment?: string): ResultQueue {
    const namespace = deployment ? `${deployment}.` : '';
    const q = new ResultQueue(`bhd.pending.${namespace}${address.toLowerCase()}`);
    q.wallet = address.toLowerCase();
    return q;
  }
  get pending(): readonly MatchSubmission[] {
    return this.items;
  }
  get rejected(): readonly RejectedResult[] {
    return this.bad;
  }
  get busy(): boolean {
    return this.inflight !== null;
  }
  add(s: MatchSubmission) {
    if (this.items.some((i) => i.replayHash === s.replayHash)) return; // no double submits
    this.items.push(s);
    this.save();
  }
  /**
   * Returns the last confirmed tx hash, or null if nothing was sent or the user cancelled (4001).
   * A second call while one is running returns the same promise. Retryable errors (TooFast,
   * network) are thrown with the results still queued.
   */
  flush(chain: GameChain): Promise<Address | null> {
    if (this.inflight) return this.inflight;
    this.inflight = this.run(chain).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }
  clear() {
    this.items = [];
    this.bad = [];
    this.track(null);
    this.save();
  }

  private async run(chain: GameChain): Promise<Address | null> {
    if (this.wallet && chain.account()?.toLowerCase() !== this.wallet) throw new Error('Connected wallet does not match this result queue');
    let last = await this.confirmSent(chain);
    while (this.items.length > 0) {
      const tx = await this.sendBatch(chain, this.items.slice(0, MAX_BATCH));
      if (tx === 'stop') return last;
      if (tx) last = tx;
    }
    return last;
  }

  /** Sends one batch. Returns the tx hash, null if nothing was sent, or 'stop' when the user cancelled. */
  private async sendBatch(chain: GameChain, batch: MatchSubmission[]): Promise<Address | null | 'stop'> {
    try {
      const tx = await chain.submitMatches(batch);
      if (chain.waitForTx) {
        this.track({ hash: tx, replays: batch.map((entry) => entry.replayHash) });
        return await this.confirmSent(chain);
      }
      this.drop(batch);
      return tx;
    } catch (e) {
      const kind = classifySubmitError(e);
      if (kind === 'cancelled') return 'stop';
      if (kind === 'retry') throw e;
      // Permanent: find the culprit(s) by sending one at a time so the good ones still save.
      if (batch.length > 1) {
        let last: Address | null = null;
        for (const one of batch) {
          const r = await this.sendBatch(chain, [one]);
          if (r === 'stop') return 'stop';
          if (r) last = r;
        }
        return last;
      }
      // A single result: if it already landed (e.g. the app closed mid-confirmation) it is saved, not bad.
      if (await chain.isSubmitted?.(batch[0].replayHash).catch(() => false)) this.drop(batch);
      else {
        this.bad.push({ submission: batch[0], reason: errorText(e).slice(0, 200) || 'rejected' });
        this.drop(batch);
      }
      return null;
    }
  }

  private async confirmSent(chain: GameChain): Promise<Address | null> {
    const sent = this.submitted;
    if (!sent) return null;
    if (!chain.waitForTx) throw new Error('Cannot check the submitted ranked transaction.');
    try {
      await chain.waitForTx(sent.hash);
    } catch (error) {
      if ((error as Error)?.name === 'TransactionRevertedError') this.track(null);
      throw error;
    }
    this.drop(this.items.filter((entry) => sent.replays.includes(entry.replayHash)));
    this.track(null);
    return sent.hash;
  }

  private track(sent: typeof this.submitted) {
    this.submitted = sent;
    try {
      if (sent) globalThis.localStorage?.setItem(this.storageKey + '.sent', JSON.stringify(sent));
      else globalThis.localStorage?.removeItem(this.storageKey + '.sent');
    } catch { /* Keep the hash in memory while the game is open. */ }
  }

  private drop(batch: MatchSubmission[]) {
    const hashes = new Set(batch.map((b) => b.replayHash));
    this.items = this.items.filter((i) => !hashes.has(i.replayHash));
    this.save();
  }
  private load(key: string): any[] | null {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null; // no storage (Node tests) or corrupt data
    }
  }
  private save() {
    try {
      globalThis.localStorage?.setItem(this.storageKey, JSON.stringify(this.items));
      globalThis.localStorage?.setItem(this.storageKey + '.rejected', JSON.stringify(this.bad));
    } catch {
      /* ignore */
    }
  }
}

export function isUserCancel(e: unknown): boolean {
  const err = e as { code?: number; cause?: { code?: number } } | null;
  return err?.code === 4001 || err?.cause?.code === 4001;
}
