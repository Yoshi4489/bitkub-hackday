// The only place for network choice, displayed prices and feature flags.
// Fees and prices are placeholders: the amounts are still an open question in docs/decision-log.md.

export const NETWORK: 'mainnet' | 'testnet' = import.meta.env.VITE_NETWORK === 'testnet' ? 'testnet' : 'mainnet';

export const ACCOUNT_FEE = { KUB: '0.1', USDT: '0.1' };

// Chest tiers, odds and prices live in src/store/chests.ts.

export const FEATURES = { shop: true, auction: false };
