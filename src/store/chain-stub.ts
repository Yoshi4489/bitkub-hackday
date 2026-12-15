// TEMPORARY mock of the chain object agreed in docs/project-structure.md ("Chain to scenes").
// Scenes only talk to `chain`, so when Yoshi's src/chain/ and Frong's wallet.ts land,
// replace the export at the bottom with the real object. Nothing here touches a real network.

export type Token = 'KUB' | 'USDT';
export type MatchToSave = { won: boolean; replayHash: `0x${string}`; opponent: string; pvp: boolean };
export type Opponent = { address: string; trophies: number; deck: number[]; bot: boolean };
export type Leader = { address: string; trophies: number };

export interface Chain {
  account: string | null;
  hasAccount: boolean;
  trophies: number;
  chests: number;
  heroes: number[]; // hero types the wallet owns as NFTs (starters are implicit)
  defenseDeck: number[];
  connect(): Promise<void>;
  createAccount(token: Token): Promise<void>;
  submitMatches(results: MatchToSave[]): Promise<string>; // returns the tx hash
  openChest(): Promise<number>; // returns the new hero type
  setDefenseDeck(deck: number[]): Promise<void>;
  buyHero(heroType: number, token: Token): Promise<void>;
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

function rollHero(): number {
  const r = Math.random() * 100;
  const pick = (ids: number[]) => ids[Math.floor(Math.random() * ids.length)];
  if (r < 60) return pick([0, 1, 2, 3]);
  if (r < 88) return pick([4, 5, 6, 7]);
  if (r < 98) return pick([8, 9]);
  return pick([10, 11]);
}

const mockChain: Chain = {
  account: null,
  hasAccount: false,
  trophies: 0,
  chests: 0,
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
      if (r.won) this.chests = Math.min(5, this.chests + 1);
    }
    return '0x' + 'mock'.repeat(16);
  },
  async openChest() {
    if (this.chests < 1) throw new Error('No chests to open');
    await wait(900);
    this.chests--;
    const hero = rollHero();
    this.heroes.push(hero);
    return hero;
  },
  async setDefenseDeck(deck) {
    await wait();
    this.defenseDeck = [...deck];
  },
  async buyHero(heroType) {
    await wait(900);
    this.heroes.push(heroType);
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
