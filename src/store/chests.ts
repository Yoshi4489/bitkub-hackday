// Chest tiers, their odds and prices, and the rule for earning chests by playing (decision 19).
// The contract must use the same odds and earn rule. Prices are placeholders until the team sets them.

export type ChestTier = 'market' | 'festival' | 'royal';
export type ChestCounts = Record<ChestTier, number>;

export type ChestInfo = {
  id: ChestTier;
  name: string;
  color: number;
  /** Percent chance of Common, Rare, Epic, Legendary. Shown to the player before buying. */
  odds: [number, number, number, number];
  price: { KUB: string; USDT: string };
};

export const CHEST_TIERS: ChestInfo[] = [
  { id: 'market', name: 'Market Chest', color: 0xa86b34, odds: [70, 25, 5, 0], price: { KUB: '0.05', USDT: '0.05' } },
  { id: 'festival', name: 'Festival Chest', color: 0x1e88e5, odds: [35, 45, 17, 3], price: { KUB: '0.2', USDT: '0.2' } },
  { id: 'royal', name: 'Royal Chest', color: 0x8e24aa, odds: [0, 50, 40, 10], price: { KUB: '0.5', USDT: '0.5' } },
];

/** Hero ids by rarity: Common, Rare, Epic, Legendary. */
export const HEROES_BY_RARITY = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9], [10, 11]];

/** At most this many earned chests are stored (all tiers together). Bought chests open at once. */
export const CHEST_MAX = 5;
/** Reaching each of these trophy counts for the first time gives a Royal Chest (a new arena). */
export const ARENA_STEPS = [300, 700, 1200];

/**
 * Chests earned by one ranked win, so earning is steady but not free:
 * - the 1st win ever, then every 3rd win: Market Chest (about one per 10 minutes of play)
 * - every 10th win: Festival Chest
 * - the first time you reach a new arena: Royal Chest
 */
export function chestsForWin(totalWins: number, bestTrophiesBefore: number, trophiesAfter: number): ChestTier[] {
  const earned: ChestTier[] = [];
  if (totalWins === 1 || totalWins % 3 === 0) earned.push('market');
  if (totalWins % 10 === 0) earned.push('festival');
  for (const step of ARENA_STEPS) if (bestTrophiesBefore < step && trophiesAfter >= step) earned.push('royal');
  return earned;
}

/** Ranked wins still needed for the next Market Chest. */
export function winsToNextChest(totalWins: number): number {
  return totalWins === 0 ? 1 : 3 - (totalWins % 3);
}

export const chestTotal = (c: ChestCounts) => c.market + c.festival + c.royal;
export const chestInfo = (id: ChestTier) => CHEST_TIERS.find((t) => t.id === id)!;
