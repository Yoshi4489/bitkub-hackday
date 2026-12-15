// Player market (Auction page) flow logic against the GameChain interface.
// Fixed-price listings: approve once, list, buy, cancel, withdraw (pull payments).
import { HEROES } from '../sim';
import type { Address, GameChain, Listing } from './chainApi';
import { isUserCancel } from './modes';

export interface ListingView extends Listing {
  heroName: string;
  rarity: string;
  mine: boolean;
  priceText: string; // "0.25 KUB"
}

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
    return { ok: false, reason: (e as Error)?.message ?? String(e) };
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
export async function withdrawProceeds(chain: GameChain): Promise<Step> {
  const me = chain.account();
  if (!me) return { ok: false, reason: 'Connect a wallet first' };
  if ((await chain.pending(me)) === 0n) return { ok: false, reason: 'Nothing to withdraw' };
  return guard(async () => [await chain.withdraw()]);
}
