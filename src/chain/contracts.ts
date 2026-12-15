import {
  createPublicClient,
  encodeFunctionData,
  getContract,
  http,
  parseAbi,
  parseEventLogs,
  stringToHex,
  toHex,
  zeroAddress,
  type Abi,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionName,
  type EIP1193Provider,
  type EncodeFunctionDataParameters,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { entropyAbi, heroNftAbi, marketAbi, brassHoursAbi } from "./abi";
import { chain, contracts, entropyKeeperUrl, POLL_INTERVAL_MS } from "./config";
import { checkWallet } from "./wallet";

const usdtAbi = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount)",
]);

let resumeRpcAt = 0;
export const publicClient = createPublicClient({
  chain,
  pollingInterval: POLL_INTERVAL_MS,
  batch: { multicall: { wait: 16 } },
  transport: http(undefined, {
    retryCount: 0,
    onFetchRequest() {
      if (Date.now() < resumeRpcAt) throw new Error("KUB RPC rate limit. Try again shortly.");
    },
    onFetchResponse(response) {
      if (response.status === 403 || response.status === 429) {
        resumeRpcAt = Date.now() + 2 * POLL_INTERVAL_MS;
      }
    },
  }),
});

export type DefenseDeck = readonly [number, number, number, number, number, number, number, number];
/** `replay` is the canonical replay JSON; keccak256 of its UTF-8 bytes must equal `replayHash`. */
export type RankedResult = { replayHash: Hex; won: boolean; opponent?: Address; replay: string };
export type Payment = "KUB" | "USDT";
type WriteMutability = "nonpayable" | "payable";
type ContractWrite<T extends Abi> = {
  [Name in ContractFunctionName<T, WriteMutability>]:
    { functionName: Name } & (ContractFunctionArgs<T, WriteMutability, Name> extends readonly []
      ? { args?: readonly [] }
      : { args: ContractFunctionArgs<T, WriteMutability, Name> });
}[ContractFunctionName<T, WriteMutability>];

export function getChainContracts() {
  if (!contracts) throw new Error(`Brass Hours Duel has no deployment for ${chain.name}.`);
  const client = publicClient;
  return {
    game: getContract({ address: contracts.game, abi: brassHoursAbi, client }),
    nft: getContract({ address: contracts.nft, abi: heroNftAbi, client }),
    market: getContract({ address: contracts.market, abi: marketAbi, client }),
    usdt: getContract({ address: contracts.usdt, abi: usdtAbi, client }),
    entropy: getContract({ address: contracts.entropy, abi: entropyAbi, client }),
  };
}

export async function getAccount(player: Address) {
  const { game } = getChainContracts();
  const [hasAccount, trophies, chests, hasDefenseDeck, defenseDeck] = await Promise.all([
    game.read.hasAccount([player]),
    game.read.trophies([player]),
    game.read.chests([player]),
    game.read.hasDefenseDeck([player]),
    game.read.getDefenseDeck([player]),
  ]);
  return { hasAccount, trophies, chests, hasDefenseDeck, defenseDeck };
}

export async function getOwnedHeroes(player: Address, offset = 0n, pageSize = 25, snapshot?: bigint) {
  if (offset < 0n || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    throw new RangeError("Use a non-negative token offset and a page size from 1 to 50.");
  }
  const { nft } = getChainContracts();
  const blockNumber = snapshot ?? await publicClient.getBlockNumber();
  const total = await nft.read.balanceOf([player], { blockNumber });
  const remaining = total > offset ? total - offset : 0n;
  const count = remaining > BigInt(pageSize) ? pageSize : Number(remaining);
  const tokenIds = await Promise.all(Array.from({ length: count }, (_, i) =>
    nft.read.tokenOfOwnerByIndex([player, offset + BigInt(i)], { blockNumber })));
  const heroIds = await Promise.all(tokenIds.map((id) => nft.read.heroType([id], { blockNumber })));
  return { total, heroes: tokenIds.map((tokenId, i) => ({ tokenId, heroId: heroIds[i] })) };
}

export async function getLeaderboard() {
  const [players, scores] = await getChainContracts().game.read.getLeaderboard();
  return players.map((player, i) => ({ player, trophies: scores[i] })).filter(({ player }) => player !== zeroAddress);
}

export class TransactionRevertedError extends Error {
  constructor(hash: Hex) {
    super(`KUB transaction reverted: ${hash}`);
    this.name = "TransactionRevertedError";
  }
}

export async function waitForTransaction(hash: Hex) {
  let superseded = false;
  const receipt = await publicClient.waitForTransactionReceipt({
    hash, timeout: 180_000,
    onReplaced({ reason, replacedTransaction, transaction }) {
      superseded = reason === "cancelled" || transaction.input !== replacedTransaction.input ||
        transaction.to !== replacedTransaction.to || transaction.value !== replacedTransaction.value;
    },
  });
  if (superseded || receipt.status !== "success") throw new TransactionRevertedError(hash);
  return receipt;
}

export class MissingChestEventError extends Error {
  constructor() {
    super("The confirmed transaction did not perform the requested chest action.");
  }
}

export function getChestRequestId(receipt: TransactionReceipt, player?: Address) {
  if (!contracts) throw new Error("Brass Hours Duel is not deployed on the selected network.");
  const game = contracts.game.toLowerCase();
  const [event] = parseEventLogs({
    abi: brassHoursAbi,
    eventName: "ChestRequested",
    logs: receipt.logs.filter(({ address }) => address.toLowerCase() === game),
  });
  if (!event || (player && event.args.player.toLowerCase() !== player.toLowerCase())) throw new MissingChestEventError();
  return event.args.requestId;
}

export function verifyChestPurchase(receipt: TransactionReceipt, player: Address) {
  const game = contracts?.game.toLowerCase();
  const events = parseEventLogs({
    abi: brassHoursAbi, eventName: "ChestPurchased",
    logs: receipt.logs.filter(({ address }) => address.toLowerCase() === game),
  });
  if (!events.some(({ args }) => args.player.toLowerCase() === player.toLowerCase())) throw new MissingChestEventError();
}

export async function notifyEntropyKeeper(requestId: bigint) {
  if (!entropyKeeperUrl) return false;
  const response = await fetch(entropyKeeperUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: requestId.toString() }),
    keepalive: true,
    signal: AbortSignal.timeout(12_000),
  });
  return response.ok;
}

export function createChainActions(provider: EIP1193Provider, account: Address, assertCurrent?: () => void) {
  const { game, usdt, nft, entropy, market } = getChainContracts();

  const bind = <const T extends Abi>(abi: T, to: Address) =>
    async (call: ContractWrite<T>, value?: bigint, gas?: bigint) => {
      const data = encodeFunctionData({ abi, ...call } as EncodeFunctionDataParameters<Abi>);
      const gasPrice = await publicClient.getGasPrice();
      assertCurrent?.();
      await checkWallet(provider, account);
      assertCurrent?.();
      // Send straight to the wallet as a legacy tx; the wallet fills nonce and gas itself.
      const send = () => provider.request({
        method: "eth_sendTransaction",
        params: [{
          from: account, to, data, type: "0x0", gasPrice: toHex(gasPrice),
          ...(value ? { value: toHex(value) } : {}), ...(gas ? { gas: toHex(gas) } : {}),
        }],
      });
      try {
        return await send();
      } catch (error) {
        // MetaMask answers 4100 when the site is connected but not allowed on this network
        // (e.g. the network was switched inside MetaMask). Ask again for the account and network, then retry once.
        if ((error as { code?: number }).code !== 4100) throw error;
        await provider.request({ method: "eth_requestAccounts" });
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: toHex(chain.id) }] });
        await checkWallet(provider, account);
        return send();
      }
    };

  const writeGame = bind(brassHoursAbi, game.address);
  const writeUSDT = bind(usdtAbi, usdt.address);
  const writeNFT = bind(heroNftAbi, nft.address);
  const writeMarket = bind(marketAbi, market.address);
  const writeEntropy = bind(entropyAbi, entropy.address);

  async function prepareUSDT(amount: bigint) {
    const allowance = await usdt.read.allowance([account, game.address]);
    if (allowance >= amount) return;
    if (allowance !== 0n) {
      await waitForTransaction(await writeUSDT({ functionName: "approve", args: [game.address, 0n] }));
    }
    await waitForTransaction(await writeUSDT({ functionName: "approve", args: [game.address, amount] }));
  }

  return {
    async createAccount(payment: Payment) {
      const [kub, token] = await game.read.accountPrice();
      if (payment === "USDT") await prepareUSDT(token);
      return writeGame({ functionName: "createAccount", args: [payment === "USDT"] }, payment === "KUB" ? kub : undefined);
    },
    submitResult: ({ replayHash, won, opponent = zeroAddress, replay }: RankedResult) =>
      writeGame({ functionName: "submitResult", args: [replayHash, won, opponent, stringToHex(replay)] }),
    submitMatches: (matches: readonly RankedResult[]) => writeGame({
      functionName: "submitMatches",
      args: [matches.map(({ replayHash }) => replayHash), matches.map(({ won }) => won),
        matches.map(({ opponent }) => opponent ?? zeroAddress), matches.map(({ replay }) => stringToHex(replay))],
    }),
    setDefenseDeck: (deck: DefenseDeck) => writeGame({ functionName: "setDefenseDeck", args: [deck] }),
    openChest: () => writeGame({ functionName: "openChest" }),
    settleChest: (id: bigint) => writeGame({ functionName: "settleChest", args: [id] }),
    sealEntropy: (id: bigint) => writeEntropy({ functionName: "seal", args: [id] }),
    async revealEntropy(id: bigint) {
      const call = { functionName: "reveal", args: [id] } as const;
      const [estimate, callbackGas] = await Promise.all([
        publicClient.estimateContractGas({ address: entropy.address, abi: entropyAbi, account, ...call }),
        game.read.CALLBACK_GAS(),
      ]);
      // The oracle can swallow a failed callback, so its estimate may exclude the full callback budget.
      return writeEntropy(call, undefined, estimate + (BigInt(callbackGas) * 64n + 62n) / 63n);
    },
    async buyHero(heroId: number, payment: Payment) {
      const [kub, token] = await game.read.heroPrices([heroId]);
      const price = payment === "KUB" ? kub : token;
      if (price === 0n) throw new Error("Hero unavailable in that currency.");
      if (payment === "USDT") await prepareUSDT(price);
      return writeGame({ functionName: "buyHero", args: [heroId, payment === "USDT"] }, payment === "KUB" ? price : undefined);
    },
    /** Buy one chest (random hero when opened, odds 60/28/10/2). */
    async buyChest(payment: Payment) {
      const [kub, token] = await game.read.chestPrice();
      const price = payment === "KUB" ? kub : token;
      if (price === 0n) throw new Error("Chests are not for sale in that currency.");
      if (payment === "USDT") await prepareUSDT(price);
      return writeGame({ functionName: "buyChest", args: [payment === "USDT"] }, payment === "KUB" ? price : undefined);
    },
    setChestPrice: (kubPrice: bigint, usdtPrice: bigint) =>
      writeGame({ functionName: "setChestPrice", args: [kubPrice, usdtPrice] }),
    setPrices: (kubFee: bigint, usdtFee: bigint) => writeGame({ functionName: "setPrices", args: [kubFee, usdtFee] }),
    setHeroPrice: (heroId: number, kubPrice: bigint, usdtPrice: bigint) =>
      writeGame({ functionName: "setHeroPrice", args: [heroId, kubPrice, usdtPrice] }),
    fundEntropy: (amount: bigint) => writeGame({ functionName: "fundEntropy" }, amount),
    withdrawGameRevenue: () => writeGame({ functionName: "withdraw" }),
    transferGameOwnership: (owner: Address) => writeGame({ functionName: "transferOwnership", args: [owner] }),
    approveMarket: () => writeNFT({ functionName: "setApprovalForAll", args: [market.address, true] }),
    listApprovedHero: (tokenId: bigint, price: bigint) =>
      writeMarket({ functionName: "list", args: [tokenId, price] }),
    async listHero(tokenId: bigint, price: bigint) {
      const [operatorApproved, approved] = await Promise.all([
        nft.read.isApprovedForAll([account, market.address]),
        nft.read.getApproved([tokenId]),
      ]);
      if (!operatorApproved && approved.toLowerCase() !== market.address.toLowerCase()) {
        await waitForTransaction(await writeNFT({ functionName: "approve", args: [market.address, tokenId] }));
      }
      return writeMarket({ functionName: "list", args: [tokenId, price] });
    },
    async buyListing(tokenId: bigint, quotedPrice?: bigint) {
      const [seller, price] = await market.read.listings([tokenId]);
      if (seller === zeroAddress) throw new Error("Listing unavailable.");
      if (quotedPrice !== undefined && price !== quotedPrice) throw new Error("Listing price changed.");
      return writeMarket({ functionName: "buy", args: [tokenId] }, price);
    },
    createAuction: (tokenId: bigint, startPrice: bigint, duration: bigint) =>
      writeMarket({ functionName: "createAuction", args: [tokenId, startPrice, duration] }),
    placeBid: (tokenId: bigint, amount: bigint) => writeMarket({ functionName: "bid", args: [tokenId] }, amount),
    settleAuction: (tokenId: bigint) => writeMarket({ functionName: "settle", args: [tokenId] }),
    cancelAuction: (tokenId: bigint) => writeMarket({ functionName: "cancelAuction", args: [tokenId] }),
    cancelListing: (tokenId: bigint) => writeMarket({ functionName: "cancel", args: [tokenId] }),
    withdrawMarketPayout: () => writeMarket({ functionName: "withdraw" }),
  };
}
