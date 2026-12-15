// The only place for network choice, displayed prices and feature flags.
// Fees and prices are placeholders: the amounts are still an open question in docs/decision-log.md.

export const NETWORK: 'mainnet' | 'testnet' = import.meta.env.VITE_NETWORK === 'testnet' ? 'testnet' : 'mainnet';

export const ACCOUNT_FEE = { KUB: '0.1', USDT: '0.1' };

export const SHOP_PRICES: Record<string, { KUB: string; USDT: string }> = {
  Rare: { KUB: '0.2', USDT: '0.2' },
  Epic: { KUB: '0.5', USDT: '0.5' },
};
/** Heroes sold in the Shop: Rare and Epic, minus the starters. Legendaries are chest-only. */
export const SHOP_HEROES = [5, 6, 8, 9];

export const FEATURES = { shop: true, auction: false };
