// The market the Auction screen talks to while the real chain adapter (src/chain/gameChain.ts) is not
// wired into the scenes: a shared in-memory MockChain with the same rules as Market.sol, a few
// auctions from other players, and your heroes mirrored from the UI chain object.
// When the real adapter is wired in, only `openMarket` changes: return createGameChain(...) instead.
import { MockChain, type Address, type GameChain } from '../game/chainApi';
import { chain } from './chain-stub';

let world: MockChain | null = null;

const sameAddr = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function seed(m: MockChain) {
  const npc = (n: number) => `0x00000000000000000000000000000000000000b${n}` as Address;
  const add = async (who: Address, heroType: number, price: bigint, seconds: number) => {
    m.me = who;
    const id = m.mintTo(who, heroType);
    await m.approveMarket();
    await m.createAuction(id, price, seconds);
  };
  await add(npc(1), 5, 3n * 10n ** 17n, 300); // ends in 5 min (the minimum): stay and watch it finish
  await add(npc(2), 8, 2n * 10n ** 18n, 900);
  await add(npc(3), 10, 5n * 10n ** 18n, 3 * 3600);
}

/** Mirror the heroes the UI chain says you own into market tokens (chest openings add heroes there). */
function syncIn(m: MockChain, me: Address) {
  const have = new Map<number, number>();
  for (const t of m.tokens.values()) if (sameAddr(t.owner, me)) have.set(t.heroType, (have.get(t.heroType) ?? 0) + 1);
  const want = new Map<number, number>();
  for (const h of chain.heroes) want.set(h, (want.get(h) ?? 0) + 1);
  for (const [type, n] of want) for (let i = have.get(type) ?? 0; i < n; i++) m.mintTo(me, type);
}

/** After a sale, a win or a cancel: the hero collection follows the market tokens. */
export function syncOut() {
  const me = chain.account;
  if (!world || !me) return;
  chain.heroes = [...world.tokens.values()].filter((t) => sameAddr(t.owner, me)).map((t) => t.heroType);
}

export async function openMarket(): Promise<GameChain> {
  if (!world) {
    const m = new MockChain(null);
    await seed(m);
    world = m; // only keep it once seeding worked
  }
  const me = (chain.account as Address | null) ?? null;
  world.me = me;
  if (me) syncIn(world, me);
  return world;
}
