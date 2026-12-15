// The ONE file where game logic meets the chain. src/chain/ (owned by the
// contracts work) will provide a real implementation of GameChain; until then
// MockChain keeps everything playable in memory. Scenes and game logic only
// ever see the GameChain interface.

import { keccak256, stringToHex } from 'viem';

export type Address = `0x${string}`;

export const MAX_BATCH = 20; // BrassHours.MAX_BATCH

export interface MatchSubmission {
  replayHash: Address;
  won: boolean;
  /** address(0) for a scripted PVE opponent. */
  opponent: Address;
  /** Canonical replay JSON. keccak256 of its bytes must equal replayHash; the contract publishes it. */
  replay: string;
}

export interface Listing {
  tokenId: bigint;
  heroType: number;
  seller: Address;
  priceKUB: bigint; // wei
}

/** A timed English auction for one hero (Market.sol). `end` is unix seconds. */
export interface AuctionInfo {
  tokenId: bigint;
  heroType: number;
  seller: Address;
  startPrice: bigint; // wei
  highBidder: Address | null; // null until the first bid
  highBid: bigint; // wei, 0 until the first bid
  end: number;
}

export interface GameChain {
  // Account and ladder (BrassHours.sol)
  account(): Address | null; // connected wallet, or null
  hasAccount(addr: Address): Promise<boolean>;
  trophies(addr: Address): Promise<number>;
  chests(addr: Address): Promise<number>;
  topTen(): Promise<{ addr: Address; trophies: number }[]>;
  /** At most 20 results per call. Throws a revert named InvalidResult / InvalidOpponent / TooFast. Returns the tx hash. */
  submitMatches(results: MatchSubmission[]): Promise<Address>;
  /** Resolve once the tx is mined and successful; throw if it reverted. Omit if submitMatches already waits. */
  waitForTx?(txHash: Address): Promise<void>;
  /** True if this replay hash is already recorded on-chain (lets the queue drop a result that did land). */
  isSubmitted?(replayHash: Address): Promise<boolean>;
  openChest(): Promise<{ txHash: Address; heroType: number }>;
  /** Shop page: pay KUB or USDT for one chest (odds 60/28/10/2 must be shown). Optional until the adapter is wired. */
  buyChest?(payment: 'KUB' | 'USDT'): Promise<Address>;

  // Async PVP
  setDefenseDeck(deck: number[]): Promise<Address>;
  defenseDeck(addr: Address): Promise<number[] | null>; // null if never set
  playerCount(): Promise<number>;
  playerAt(i: number): Promise<Address>;

  // Heroes (HeroNFT.sol)
  ownedHeroes(addr: Address): Promise<{ tokenId: bigint; heroType: number }[]>;

  // Player market (Market.sol, stretch)
  marketFeeBps(): Promise<number>; // 500 = 5%
  isMarketApproved(addr: Address): Promise<boolean>;
  approveMarket(): Promise<Address>; // setApprovalForAll(market, true)
  listings(): Promise<Listing[]>;
  list(tokenId: bigint, priceKUB: bigint): Promise<Address>;
  buy(tokenId: bigint, priceKUB: bigint): Promise<Address>; // msg.value = price
  cancel(tokenId: bigint): Promise<Address>;
  // Auctions (Market.sol). The hero is escrowed by the market while it is for sale.
  auctions(): Promise<AuctionInfo[]>;
  createAuction(tokenId: bigint, startPrice: bigint, durationSeconds: number): Promise<Address>;
  bid(tokenId: bigint, amount: bigint): Promise<Address>; // msg.value = amount
  settleAuction(tokenId: bigint): Promise<Address>; // anyone, after the end
  cancelAuction(tokenId: bigint): Promise<Address>; // seller, before the first bid
  pending(addr: Address): Promise<bigint>; // pull-payment balance (sale proceeds and refunds of outbid bids)
  withdraw(): Promise<Address>;
}

export const ZERO_ADDRESS: Address = '0x0000000000000000000000000000000000000000';

// ---------------------------------------------------------------------------
// MockChain: in-memory stand-in with the same rules the contracts will have.
// ---------------------------------------------------------------------------

const WIN_TROPHIES_PVE = 30;
const WIN_TROPHIES_PVP = 40;
const LOSS_TROPHIES = 20;
const MAX_CHESTS = 5;

// Market.sol constants, mirrored so the UI can validate before sending a transaction.
export const AUCTION_MIN_SECONDS = 300;
export const AUCTION_MAX_SECONDS = 7 * 24 * 3600;
export const AUCTION_SNIPE_SECONDS = 120;
export const BID_STEP_BPS = 500n;
const MARKET_ESCROW: Address = '0x000000000000000000000000000000000000dEaD';

/** Lowest bid the contract accepts now: the start price, or 5% above the leading bid. */
export function minNextBid(a: Pick<AuctionInfo, 'startPrice' | 'highBidder' | 'highBid'>): bigint {
  if (!a.highBidder) return a.startPrice;
  const step = (a.highBid * BID_STEP_BPS) / 10000n;
  return a.highBid + (step > 1n ? step : 1n);
}

let txCounter = 0;
const fakeTx = (): Address => `0x${(++txCounter).toString(16).padStart(64, '0')}` as Address;

interface MockPlayer {
  account: boolean;
  trophies: number;
  chests: number;
  defense: number[] | null;
  pending: bigint;
  approved: boolean;
}

export class MockChain implements GameChain {
  me: Address | null;
  players = new Map<string, MockPlayer>();
  tokens = new Map<bigint, { owner: Address; heroType: number }>();
  market = new Map<bigint, Listing>();
  nextToken = 1n;
  auctionMap = new Map<bigint, AuctionInfo>();
  /** Unix seconds. Tests move it to end an auction. */
  clock: () => number = () => Math.floor(Date.now() / 1000);
  /** Tests can set this to simulate a confirmation that fails. */
  waitForTx?: (txHash: Address) => Promise<void>;
  claimed = new Set<string>(); // replay hashes already submitted (global, like the contract)
  feeBps = 500;
  /** Deterministic chest rolls for tests; defaults to Math.random. */
  roll: () => number;

  constructor(me: Address | null = '0x00000000000000000000000000000000000000a1', roll: () => number = Math.random) {
    this.me = me;
    this.roll = roll;
    // A few fake players so the PVP list is not empty.
    this.seed('0x00000000000000000000000000000000000000b1', 180, [0, 1, 2, 3, 4, 7, 0, 2]);
    this.seed('0x00000000000000000000000000000000000000b2', 420, [1, 2, 3, 4, 5, 7, 0, 0]);
    this.seed('0x00000000000000000000000000000000000000b3', 650, [8, 1, 2, 3, 4, 7, 0, 6]);
  }

  private seed(addr: Address, trophies: number, defense: number[]) {
    this.players.set(addr.toLowerCase(), { account: true, trophies, chests: 0, defense, pending: 0n, approved: false });
  }

  private p(addr: Address): MockPlayer {
    const k = addr.toLowerCase();
    let p = this.players.get(k);
    if (!p) {
      p = { account: false, trophies: 0, chests: 0, defense: null, pending: 0n, approved: false };
      this.players.set(k, p);
    }
    return p;
  }

  private mustMe(): Address {
    if (!this.me) throw new Error('Wallet not connected');
    return this.me;
  }

  private mustAccount(): MockPlayer {
    const p = this.p(this.mustMe());
    if (!p.account) throw new Error('No account');
    return p;
  }

  /** Mock only: what createAccountKUB/USDT will do. */
  async createAccount(): Promise<Address> {
    this.p(this.mustMe()).account = true;
    return fakeTx();
  }

  account() {
    return this.me;
  }
  async hasAccount(a: Address) {
    return this.p(a).account;
  }
  async trophies(a: Address) {
    return this.p(a).trophies;
  }
  async chests(a: Address) {
    return this.p(a).chests;
  }
  async topTen() {
    return [...this.players.entries()]
      .filter(([, p]) => p.account)
      .map(([addr, p]) => ({ addr: addr as Address, trophies: p.trophies }))
      .sort((a, b) => b.trophies - a.trophies)
      .slice(0, 10);
  }
  async submitMatches(results: MatchSubmission[]) {
    const p = this.mustAccount();
    if (results.length === 0 || results.length > MAX_BATCH) throw new Error('InvalidResult');
    const seen = new Set<string>();
    for (const r of results) {
      const h = r.replayHash.toLowerCase();
      if (this.claimed.has(h) || seen.has(h) || keccak256(stringToHex(r.replay ?? '')) !== h) throw new Error('InvalidResult');
      seen.add(h);
      if (r.opponent !== ZERO_ADDRESS && (r.opponent.toLowerCase() === this.mustMe().toLowerCase() || !this.p(r.opponent).defense)) throw new Error('InvalidOpponent');
    }
    for (const h of seen) this.claimed.add(h);
    for (const r of results) {
      const pvp = r.opponent !== ZERO_ADDRESS;
      if (r.won) {
        p.trophies += pvp ? WIN_TROPHIES_PVP : WIN_TROPHIES_PVE;
        p.chests = Math.min(MAX_CHESTS, p.chests + 1);
      } else p.trophies = Math.max(0, p.trophies - LOSS_TROPHIES);
    }
    return fakeTx();
  }
  async isSubmitted(h: Address) {
    return this.claimed.has(h.toLowerCase());
  }
  async openChest() {
    const p = this.mustAccount();
    if (p.chests === 0) throw new Error('No chests');
    p.chests--;
    const heroType = rollHero(this.roll());
    const tokenId = this.nextToken++;
    this.tokens.set(tokenId, { owner: this.mustMe(), heroType });
    return { txHash: fakeTx(), heroType };
  }
  async setDefenseDeck(deck: number[]) {
    if (deck.length !== 8) throw new Error('Deck needs 8 heroes');
    this.mustAccount().defense = [...deck];
    return fakeTx();
  }
  async defenseDeck(a: Address) {
    const d = this.p(a).defense;
    return d ? [...d] : null;
  }
  async playerCount() {
    return [...this.players.values()].filter((p) => p.account).length;
  }
  async playerAt(i: number) {
    const all = [...this.players.entries()].filter(([, p]) => p.account);
    if (!all[i]) throw new Error('Index out of range');
    return all[i][0] as Address;
  }
  async ownedHeroes(a: Address) {
    return [...this.tokens.entries()]
      .filter(([, t]) => t.owner.toLowerCase() === a.toLowerCase())
      .map(([tokenId, t]) => ({ tokenId, heroType: t.heroType }));
  }

  // ---- market ----
  async marketFeeBps() {
    return this.feeBps;
  }
  async isMarketApproved(a: Address) {
    return this.p(a).approved;
  }
  async approveMarket() {
    this.p(this.mustMe()).approved = true;
    return fakeTx();
  }
  async listings() {
    return [...this.market.values()];
  }
  async list(tokenId: bigint, priceKUB: bigint) {
    const me = this.mustMe();
    const t = this.tokens.get(tokenId);
    if (!t || t.owner.toLowerCase() !== me.toLowerCase()) throw new Error('Not your hero');
    if (!this.p(me).approved) throw new Error('Market not approved');
    if (priceKUB <= 0n) throw new Error('Price must be above 0');
    if (this.market.has(tokenId)) throw new Error('Already listed');
    this.market.set(tokenId, { tokenId, heroType: t.heroType, seller: me, priceKUB });
    return fakeTx();
  }
  async buy(tokenId: bigint, value: bigint) {
    const me = this.mustMe();
    const l = this.market.get(tokenId);
    if (!l) throw new Error('Not listed');
    if (value !== l.priceKUB) throw new Error('Wrong price');
    if (l.seller.toLowerCase() === me.toLowerCase()) throw new Error('Cannot buy your own listing');
    const fee = (l.priceKUB * BigInt(this.feeBps)) / 10000n;
    this.p(l.seller).pending += l.priceKUB - fee;
    this.tokens.get(tokenId)!.owner = me;
    this.market.delete(tokenId);
    return fakeTx();
  }
  async cancel(tokenId: bigint) {
    const l = this.market.get(tokenId);
    if (!l || l.seller.toLowerCase() !== this.mustMe().toLowerCase()) throw new Error('Not your listing');
    this.market.delete(tokenId);
    return fakeTx();
  }
  async pending(a: Address) {
    return this.p(a).pending;
  }
  async withdraw() {
    const p = this.p(this.mustMe());
    if (p.pending === 0n) throw new Error('Nothing to withdraw');
    p.pending = 0n;
    return fakeTx();
  }

  // ---- auctions (same rules as Market.sol) ----
  async auctions() {
    return [...this.auctionMap.values()];
  }
  async createAuction(tokenId: bigint, startPrice: bigint, durationSeconds: number) {
    const me = this.mustMe();
    const t = this.tokens.get(tokenId);
    if (!t || t.owner.toLowerCase() !== me.toLowerCase()) throw new Error('Not your hero');
    if (!this.p(me).approved) throw new Error('Market not approved');
    if (startPrice <= 0n || durationSeconds < AUCTION_MIN_SECONDS || durationSeconds > AUCTION_MAX_SECONDS) throw new Error('InvalidAuction');
    t.owner = MARKET_ESCROW;
    this.auctionMap.set(tokenId, { tokenId, heroType: t.heroType, seller: me, startPrice, highBidder: null, highBid: 0n, end: this.clock() + durationSeconds });
    return fakeTx();
  }
  async bid(tokenId: bigint, amount: bigint) {
    const me = this.mustMe();
    const a = this.auctionMap.get(tokenId);
    if (!a || a.seller.toLowerCase() === me.toLowerCase()) throw new Error('InvalidAuction');
    if (this.clock() >= a.end) throw new Error('AuctionEnded');
    if (amount < minNextBid(a)) throw new Error('BidTooLow');
    if (a.highBidder) this.p(a.highBidder).pending += a.highBid; // refund by withdraw
    a.highBidder = me;
    a.highBid = amount;
    if (a.end - this.clock() < AUCTION_SNIPE_SECONDS) a.end = this.clock() + AUCTION_SNIPE_SECONDS;
    return fakeTx();
  }
  async settleAuction(tokenId: bigint) {
    const a = this.auctionMap.get(tokenId);
    if (!a) throw new Error('InvalidAuction');
    if (this.clock() < a.end) throw new Error('AuctionRunning');
    this.auctionMap.delete(tokenId);
    this.tokens.get(tokenId)!.owner = a.highBidder ?? a.seller;
    if (a.highBidder) this.p(a.seller).pending += a.highBid - (a.highBid * BigInt(this.feeBps)) / 10000n;
    return fakeTx();
  }
  async cancelAuction(tokenId: bigint) {
    const a = this.auctionMap.get(tokenId);
    if (!a || a.seller.toLowerCase() !== this.mustMe().toLowerCase()) throw new Error('InvalidAuction');
    if (a.highBidder) throw new Error('HasBids');
    this.auctionMap.delete(tokenId);
    this.tokens.get(tokenId)!.owner = a.seller;
    return fakeTx();
  }

  /** Mock only: give the connected wallet a hero NFT (for testing the market). */
  mintTo(owner: Address, heroType: number): bigint {
    const id = this.nextToken++;
    this.tokens.set(id, { owner, heroType });
    return id;
  }
}

/** Chest odds from the spec: Common 60, Rare 28, Epic 10, Legendary 2. r in [0,1). */
export function rollHero(r: number): number {
  const pick = (ids: number[], x: number) => ids[Math.min(ids.length - 1, Math.floor(x * ids.length))];
  if (r < 0.6) return pick([0, 1, 2, 3], r / 0.6);
  if (r < 0.88) return pick([4, 5, 6, 7], (r - 0.6) / 0.28);
  if (r < 0.98) return pick([8, 9], (r - 0.88) / 0.1);
  return pick([10, 11], (r - 0.98) / 0.02);
}

/** The chain the app uses. src/chain/ swaps in the real one with setChain(). */
let current: GameChain = new MockChain();
export function getChain(): GameChain {
  return current;
}
export function setChain(c: GameChain) {
  current = c;
}
