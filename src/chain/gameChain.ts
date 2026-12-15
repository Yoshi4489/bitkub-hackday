import { zeroAddress, zeroHash, type Address, type EIP1193Provider, type Hex } from "viem";
import { entropyKeeperUrl, POLL_INTERVAL_MS } from "./config";
import {
  createChainActions, getChainContracts, getChestRequestId, getLeaderboard, getOwnedHeroes,
  notifyEntropyKeeper, publicClient, waitForTransaction, type DefenseDeck,
} from "./contracts";

const delay = () => new Promise<void>((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
type Listing = { tokenId: bigint; heroType: number; seller: Address; priceKUB: bigint };
type ConfirmStep = (send: () => Promise<Hex>) => Promise<unknown>;
const confirmStep: ConfirmStep = async (send) => waitForTransaction(await send());
type AuctionInfo = { tokenId: bigint; heroType: number; seller: Address; startPrice: bigint; highBidder: Address | null; highBid: bigint; end: number };

export class PendingChestError extends Error {
  constructor(public readonly txHash: Hex, public readonly requestId: bigint, public readonly cause: unknown) {
    super("Your chest request is on-chain. Resume it with the original transaction hash.");
  }
}

export function createGameChain(provider: EIP1193Provider, player: Address, assertCurrent?: () => void) {
  const { game, market, nft, entropy } = getChainContracts();
  const actions = createChainActions(provider, player, assertCurrent);

  async function finishChest(txHash: Hex, requestId: bigint, confirm: ConfirmStep) {
    try {
      if (entropyKeeperUrl) void notifyEntropyKeeper(requestId).catch(() => {});
      const read = () => Promise.all([game.read.chestRequests([requestId]), entropy.read.status([requestId])]);
      let [[, heroType, opened], status] = await read();
      const maxChecks = entropyKeeperUrl ? 3 : 2;
      for (let i = 0; !opened && (status === 1 || (status === 2 && entropyKeeperUrl)) && i < maxChecks; i++) {
        await delay();
        [[, heroType, opened], status] = await read();
      }
      if (opened) return { txHash, heroType };

      if (status === 2) {
        try {
          if (entropyKeeperUrl && await entropy.read.sealedHash([requestId]) === zeroHash) {
            await confirm(() => actions.sealEntropy(requestId));
          }
          await confirm(() => actions.revealEntropy(requestId));
        } catch (error) {
          // The keeper can finish while the wallet prompt is open.
          [[, heroType, opened], status] = await read();
          if (opened) return { txHash, heroType };
          if (status !== 4 && status !== 3) throw error;
        }
        [[, heroType, opened], status] = await read();
      }

      if (!opened && (status === 3 || status === 4)) {
        try {
          await confirm(() => actions.settleChest(requestId));
        } catch (error) {
          if (!(await game.read.chestRequests([requestId]))[2]) throw error;
        }
        [, heroType, opened] = await game.read.chestRequests([requestId]);
      }
      if (!opened) throw new Error("Entropy is waiting for the target block.");
      return { txHash, heroType };
    } catch (error) {
      throw new PendingChestError(txHash, requestId, error);
    }
  }

  async function resumeChest(txHash: Hex, confirm = confirmStep) {
    const receipt = await waitForTransaction(txHash);
    return finishChest(txHash, getChestRequestId(receipt, player), confirm);
  }

  async function listings(): Promise<Listing[]> {
    const blockNumber = await publicClient.getBlockNumber();
    const total = await market.read.listingCount({ blockNumber });
    const listings: Listing[] = [];
    for (let start = 0n; start < total; start += 25n) {
      const count = Number(total - start > 25n ? 25n : total - start);
      const tokens = await Promise.all(Array.from({ length: count }, (_, i) =>
        market.read.listingAt([start + BigInt(i)], { blockNumber })));
      const page = await Promise.all(tokens.map(async (tokenId) => {
        const [[seller, priceKUB], heroType] = await Promise.all([
          market.read.listings([tokenId], { blockNumber }),
          nft.read.heroType([tokenId], { blockNumber }),
        ]);
        return { tokenId, seller, priceKUB, heroType };
      }));
      listings.push(...page);
    }
    return listings;
  }

  async function auctions(): Promise<AuctionInfo[]> {
    const blockNumber = await publicClient.getBlockNumber();
    const total = await market.read.auctionCount({ blockNumber });
    const out: AuctionInfo[] = [];
    for (let start = 0n; start < total; start += 25n) {
      const count = Number(total - start > 25n ? 25n : total - start);
      const tokens = await Promise.all(Array.from({ length: count }, (_, i) =>
        market.read.auctionAt([start + BigInt(i)], { blockNumber })));
      out.push(...await Promise.all(tokens.map(async (tokenId) => {
        const [[seller, end, startPrice, highBidder, highBid], heroType] = await Promise.all([
          market.read.auctions([tokenId], { blockNumber }),
          nft.read.heroType([tokenId], { blockNumber }),
        ]);
        return { tokenId, heroType, seller, startPrice, highBidder: highBidder === zeroAddress ? null : highBidder, highBid, end: Number(end) };
      })));
    }
    return out;
  }

  const adapter = {
    account: () => player,
    hasAccount: (addr: Address) => game.read.hasAccount([addr]),
    trophies: (addr: Address) => game.read.trophies([addr]),
    chests: (addr: Address) => game.read.chests([addr]),
    async topTen() {
      return (await getLeaderboard()).map(({ player: addr, trophies }) => ({ addr, trophies }));
    },
    submitMatches: actions.submitMatches,
    async waitForTx(txHash: Hex) {
      await waitForTransaction(txHash);
    },
    async isSubmitted(replayHash: Hex) {
      // Only my own result counts as saved; another wallet may have claimed the same hash.
      return (await game.read.submittedBy([replayHash])).toLowerCase() === player.toLowerCase();
    },
    async openChest() {
      return resumeChest(await actions.openChest());
    },
    async setDefenseDeck(deck: number[]) {
      if (deck.length !== 8) throw new Error("Deck needs 8 heroes.");
      return actions.setDefenseDeck(deck as unknown as DefenseDeck);
    },
    async defenseDeck(addr: Address) {
      const [valid, deck] = await Promise.all([game.read.hasDefenseDeck([addr]), game.read.getDefenseDeck([addr])]);
      return valid ? [...deck] : null;
    },
    async playerCount() {
      return Number(await game.read.playerCount());
    },
    playerAt: (i: number) => game.read.playerAt([BigInt(i)]),
    async ownedHeroes(addr: Address) {
      const owned: { tokenId: bigint; heroType: number }[] = [];
      const blockNumber = await publicClient.getBlockNumber({ cacheTime: 0 });
      let offset = 0n;
      let total: bigint;
      do {
        const page = await getOwnedHeroes(addr, offset, 25, blockNumber);
        owned.push(...page.heroes.map(({ tokenId, heroId: heroType }) => ({ tokenId, heroType })));
        total = page.total;
        offset += BigInt(page.heroes.length);
      } while (offset < total);
      return owned;
    },
    async marketFeeBps() {
      return Number(await market.read.FEE_BPS());
    },
    isMarketApproved: (addr: Address) => nft.read.isApprovedForAll([addr, market.address]),
    approveMarket: actions.approveMarket,
    listings,
    list: actions.listApprovedHero,
    buy: actions.buyListing,
    cancel: actions.cancelListing,
    auctions,
    async chainTime() {
      return Number((await publicClient.getBlock()).timestamp);
    },
    createAuction: (tokenId: bigint, startPrice: bigint, durationSeconds: number) =>
      actions.createAuction(tokenId, startPrice, BigInt(durationSeconds)),
    bid: actions.placeBid,
    settleAuction: actions.settleAuction,
    cancelAuction: actions.cancelAuction,
    pending: (addr: Address) => market.read.pending([addr]),
    withdraw: actions.withdrawMarketPayout,
  };

  return { ...adapter, requestChest: actions.openChest, resumeChest, createAccount: actions.createAccount, buyHero: actions.buyHero, buyChest: actions.buyChest };
}
