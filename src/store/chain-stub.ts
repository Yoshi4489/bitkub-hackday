// TEMPORARY mock of the chain object agreed in docs/project-structure.md ("Chain to scenes").
// Scenes only talk to `chain`, so when Yoshi's src/chain/ and Frong's wallet.ts land,
// replace the export at the bottom with the real object. Nothing here touches a real network.
import { CHEST_MAX, HEROES_BY_RARITY, chestInfo, chestTotal, chestsForWin, type ChestCounts, type ChestTier } from './chests';

export type Token = 'KUB' | 'USDT';
export type MatchToSave = { won: boolean; replayHash: `0x${string}`; opponent: string; pvp: boolean; replay?: string };
export type Opponent = { address: string; trophies: number; deck: number[]; bot: boolean };
export type Leader = { address: string; trophies: number };

export interface Chain {
  account: string | null;
  hasAccount: boolean;
  trophies: number;
  chests: ChestCounts; // earned chests waiting to be opened, by tier
  wins: number; // ranked wins ever (drives the chest earn rule)
  bestTrophies: number; // highest trophies ever (a new arena gives a Royal Chest)
  heroes: number[]; // hero types the wallet owns as NFTs (starters are implicit)
  defenseDeck: number[];
  connect(): Promise<void>;
  createAccount(token: Token): Promise<void>;
  submitMatches(results: MatchToSave[]): Promise<string>; // returns the tx hash
  openChest(tier: ChestTier): Promise<number>; // opens an earned chest, returns the new hero type
  buyChest(tier: ChestTier, token: Token): Promise<number>; // pays and opens in one tx, returns the hero type
  setDefenseDeck(deck: number[]): Promise<void>;
  topTen(): Promise<Leader[]>;
  opponents(): Promise<Opponent[]>;
}

const wait = (ms = 600) => new Promise((r) => setTimeout(r, ms));
const BOTS: Opponent[] = [
  { address: '0xB0700000000000000000000000000000000000a1', trophies: 40, deck: [0, 0, 1, 2, 3, 4, 7, 2], bot: true },
  { address: '0xB0700000000000000000000000000000000000b2', trophies: 180, deck: [1, 1, 2, 2, 4, 7, 3, 0], bot: true },
  { address: '0xB0700000000000000000000000000000000000c3', trophies: 320, deck: [5, 6, 2, 3, 4, 7, 0, 1], bot: true },
  { address: '0xB0700000000000000000000000000000000000d4', trophies: 610, deck: [8, 6, 5, 2, 4, 7, 0, 1], bot: true },
  { address: '0xB0700000000000000000000000000000000000e5', trophies: 900, deck: [9, 8, 6, 5, 4, 7, 2, 0], bot: true },
];

/** Mock roll with the tier's odds. On-chain this is Durian Entropy (or Plan B). */
function rollHero(tier: ChestTier): number {
  const odds = chestInfo(tier).odds;
  let r = Math.random() * 100;
  let rarity = odds.findIndex((p) => (r -= p) < 0);
  while (rarity < 0 || odds[rarity] === 0) rarity = rarity < 0 ? odds.length - 1 : rarity - 1; // rounding guard
  const ids = HEROES_BY_RARITY[rarity];
  return ids[Math.floor(Math.random() * ids.length)];
}

const mockChain: Chain = {
  account: null,
  hasAccount: false,
  trophies: 0,
  chests: { market: 0, festival: 0, royal: 0 },
  wins: 0,
  bestTrophies: 0,
  heroes: [],
  defenseDeck: [],
  async connect() {
    await wait();
    this.account = '0xDe00000000000000000000000000000000000001';
  },
  async createAccount() {
    await wait(900);
    this.hasAccount = true;
  },
  async submitMatches(results) {
    await wait(900);
    for (const r of results) {
      this.trophies = Math.max(0, this.trophies + (r.won ? (r.pvp ? 40 : 30) : -20));
      if (!r.won) continue;
      this.wins++;
      for (const tier of chestsForWin(this.wins, this.bestTrophies, this.trophies)) {
        if (chestTotal(this.chests) < CHEST_MAX) this.chests[tier]++;
      }
      this.bestTrophies = Math.max(this.bestTrophies, this.trophies);
    }
    return '0x' + 'mock'.repeat(16);
  },
  async openChest(tier) {
    if (this.chests[tier] < 1) throw new Error('No chest of that kind to open');
    await wait(900);
    this.chests[tier]--;
    const hero = rollHero(tier);
    this.heroes.push(hero);
    return hero;
  },
  async buyChest(tier) {
    if (!this.hasAccount) throw new Error('Create an account first');
    await wait(900);
    const hero = rollHero(tier);
    this.heroes.push(hero);
    return hero;
  },
  async setDefenseDeck(deck) {
    await wait();
    this.defenseDeck = [...deck];
  },
  async topTen() {
    await wait(300);
    const list: Leader[] = BOTS.map((b) => ({ address: b.address, trophies: b.trophies }));
    if (this.account && this.hasAccount) list.push({ address: this.account, trophies: this.trophies });
    return list.sort((a, b) => b.trophies - a.trophies).slice(0, 10);
  },
  async opponents() {
    await wait(300);
    return BOTS;
  },
};

export const chain: Chain = mockChain;
