// Player market (Auction page) flow logic against the GameChain interface.
// Fixed-price listings: approve once, list, buy, cancel, withdraw (pull payments).
import { HEROES } from '../sim';
import { AUCTION_MAX_SECONDS, AUCTION_MIN_SECONDS, minNextBid, type Address, type AuctionInfo, type GameChain, type Listing } from './chainApi';
import { errorText } from '../ui/walletErrors';
import { isUserCancel } from './modes';

export interface ListingView extends Listing {
  heroName: string;
  rarity: string;
  mine: boolean;
  priceText: string; // "0.25 KUB"
}

/** What the auction flows need. The real wallet adapter and MockChain both fit. */
export type MarketChain = Pick<GameChain, 'account' | 'ownedHeroes' | 'isMarketApproved' | 'approveMarket' | 'auctions' | 'createAuction' | 'bid' | 'settleAuction' | 'cancelAuction' | 'pending' | 'withdraw'> &
  Partial<Pick<GameChain, 'waitForTx'>>;

export type Step = { ok: true; txHashes: Address[] } | { ok: false; reason: string; cancelled?: boolean };

const WEI = 10n ** 18n;

/** "0.25" -> 250000000000000000n. Up to 18 decimals, no negatives. */
export function parseKub(text: string): bigint | null {
  const m = /^\s*(\d+)(?:\.(\d{1,18}))?\s*$/.exec(text);
  if (!m) return null;
  return BigInt(m[1]) * WEI + BigInt((m[2] ?? '').padEnd(18, '0') || '0');
}

export function formatKub(wei: bigint, decimals = 4): string {
  const whole = wei / WEI;
  let frac = (wei % WEI).toString().padStart(18, '0').slice(0, decimals).replace(/0+$/, '');
  return `${whole}${frac ? '.' + frac : ''} KUB`;
}

/** Seller receives price minus the market fee. */
export function sellerProceeds(price: bigint, feeBps: number): bigint {
  return price - (price * BigInt(feeBps)) / 10000n;
}

export async function loadListings(chain: GameChain): Promise<ListingView[]> {
  const me = chain.account()?.toLowerCase();
  const ls = await chain.listings();
  return ls
    .map((l) => ({
      ...l,
      heroName: HEROES[l.heroType]?.name ?? `Hero ${l.heroType}`,
      rarity: HEROES[l.heroType]?.rarity ?? 'common',
      mine: !!me && l.seller.toLowerCase() === me,
      priceText: formatKub(l.priceKUB),
    }))
    .sort((a, b) => (a.priceKUB < b.priceKUB ? -1 : a.priceKUB > b.priceKUB ? 1 : 0));
}

async function guard(fn: () => Promise<Address[]>): Promise<Step> {
  try {
    return { ok: true, txHashes: await fn() };
  } catch (e) {
    if (isUserCancel(e)) return { ok: false, reason: 'Cancelled', cancelled: true };
    return { ok: false, reason: errorText(e) }; // names contract reverts (BidTooLow, ...) in plain words
  }
}

/** List a hero NFT. Sends the approval transaction first if needed (2 txs the first time). */
export async function listHero(chain: GameChain, tokenId: bigint, priceText: string): Promise<Step> {
  const me = chain.account();
  if (!me) return { ok: false, reason: 'Connect a wallet first' };
  const price = parseKub(priceText);
  if (price === null || price <= 0n) return { ok: false, reason: 'Enter a price above 0' };
  const owned = await chain.ownedHeroes(me);
  if (!owned.some((h) => h.tokenId === tokenId)) return { ok: false, reason: 'You do not own this hero' };
  if ((await chain.listings()).some((l) => l.tokenId === tokenId)) return { ok: false, reason: 'Already listed' };
  return guard(async () => {
    const txs: Address[] = [];
    if (!(await chain.isMarketApproved(me))) txs.push(await chain.approveMarket());
    txs.push(await chain.list(tokenId, price));
    return txs;
  });
}

export async function buyListing(chain: GameChain, l: Listing): Promise<Step> {
  const me = chain.account();
  if (!me) return { ok: false, reason: 'Connect a wallet first' };
  if (l.seller.toLowerCase() === me.toLowerCase()) return { ok: false, reason: 'This is your own listing' };
  return guard(async () => [await chain.buy(l.tokenId, l.priceKUB)]);
}

export async function cancelListing(chain: GameChain, l: Listing): Promise<Step> {
  const me = chain.account();
  if (!me || l.seller.toLowerCase() !== me.toLowerCase()) return { ok: false, reason: 'Only the seller can cancel' };
  return guard(async () => [await chain.cancel(l.tokenId)]);
}

/** Sellers collect sale proceeds here (KUB Wallet smart accounts can't receive pushed transfers). */
export async function withdrawProceeds(chain: MarketChain): Promise<Step> {
  const me = chain.account();
  if (!me) return { ok: false, reason: 'Connect a wallet first' };
  if ((await chain.pending(me)) === 0n) return { ok: false, reason: 'Nothing to withdraw' };
  return guard(async () => [await chain.withdraw()]);
}

// ---------------------------------------------------------------------------
// Auctions: timed bidding on heroes (Market.sol). Same escrow and pull payments as listings.
// ---------------------------------------------------------------------------

export interface AuctionView extends AuctionInfo {
  heroName: string;
  rarity: string;
  mine: boolean; // I am the seller
  leading: boolean; // I hold the highest bid
  minBid: bigint;
  minBidText: string;
  bidText: string; // "No bids" or "1.5 KUB"
  secondsLeft: number; // 0 once ended (waiting to be settled)
}

export const toAuctionView = (a: AuctionInfo, me: string | undefined, now: number): AuctionView => ({
  ...a,
  heroName: HEROES[a.heroType]?.name ?? `Hero ${a.heroType}`,
  rarity: HEROES[a.heroType]?.rarity ?? 'common',
  mine: !!me && a.seller.toLowerCase() === me,
  leading: !!me && !!a.highBidder && a.highBidder.toLowerCase() === me,
  minBid: minNextBid(a),
  minBidText: formatKub(minNextBid(a)),
  bidText: a.highBidder ? formatKub(a.highBid) : 'No bids',
  secondsLeft: Math.max(0, a.end - now),
});

/** Soonest-ending first, with finished ones (waiting for settle) at the top. */
export async function loadAuctions(chain: MarketChain, now = Math.floor(Date.now() / 1000)): Promise<AuctionView[]> {
  const me = chain.account()?.toLowerCase();
  return (await chain.auctions()).map((a) => toAuctionView(a, me, now)).sort((a, b) => a.end - b.end);
}

export const DURATIONS = [
  { label: '5 min', seconds: 300 },
  { label: '1 hour', seconds: 3600 },
  { label: '24 hours', seconds: 86400 },
] as const;

/** Put a hero up for auction. First time also asks the wallet to approve the market (2 txs). */
export async function startAuction(chain: MarketChain, tokenId: bigint, startPriceText: string, durationSeconds: number): Promise<Step> {
  const me = chain.account();
  if (!me) return { ok: false, reason: 'Connect a wallet first' };
  const price = parseKub(startPriceText);
  if (price === null || price <= 0n) return { ok: false, reason: 'Enter a start price above 0' };
  if (durationSeconds < AUCTION_MIN_SECONDS || durationSeconds > AUCTION_MAX_SECONDS) return { ok: false, reason: 'Pick a duration' };
  const owned = await chain.ownedHeroes(me);
  if (!owned.some((h) => h.tokenId === tokenId)) return { ok: false, reason: 'You do not own this hero' };
  return guard(async () => {
    const txs: Address[] = [];
    if (!(await chain.isMarketApproved(me))) {
      const approval = await chain.approveMarket();
      await chain.waitForTx?.(approval); // the auction transaction fails to estimate until the approval is mined
      txs.push(approval);
    }
    txs.push(await chain.createAuction(tokenId, price, durationSeconds));
    return txs;
  });
}

export async function placeBid(chain: MarketChain, a: AuctionView, amountText: string, now = Math.floor(Date.now() / 1000)): Promise<Step> {
  const me = chain.account();
  if (!me) return { ok: false, reason: 'Connect a wallet first' };
  if (a.mine) return { ok: false, reason: 'You cannot bid on your own hero' };
  if (now >= a.end) return { ok: false, reason: 'This auction has ended' };
  const amount = parseKub(amountText);
  if (amount === null) return { ok: false, reason: 'Enter an amount like 1.5' };
  if (amount < a.minBid) return { ok: false, reason: `Bid at least ${a.minBidText}` };
  return guard(async () => [await chain.bid(a.tokenId, amount)]);
}

export async function settleAuction(chain: MarketChain, a: AuctionView, now = Math.floor(Date.now() / 1000)): Promise<Step> {
  if (!chain.account()) return { ok: false, reason: 'Connect a wallet first' };
  if (now < a.end) return { ok: false, reason: 'The auction is still running' };
  return guard(async () => [await chain.settleAuction(a.tokenId)]);
}

export async function cancelAuction(chain: MarketChain, a: AuctionView): Promise<Step> {
  if (!a.mine) return { ok: false, reason: 'Only the seller can cancel' };
  if (a.highBidder) return { ok: false, reason: 'Someone has bid, so it cannot be cancelled' };
  return guard(async () => [await chain.cancelAuction(a.tokenId)]);
}
