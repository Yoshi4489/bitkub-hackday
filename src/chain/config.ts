import { defineChain, getAddress } from "viem";
import addresses from "./deployments.json";

export const POLL_INTERVAL_MS = 12_000;
const multicall3 = { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } as const;
const nativeCurrency = { name: "KUB", symbol: "KUB", decimals: 18 } as const;

const networks = {
  testnet: defineChain({
    id: 25925, name: "KUB Testnet", nativeCurrency,
    rpcUrls: { default: { http: ["https://rpc-testnet.bitkubchain.io"] } },
    blockExplorers: { default: { name: "KUB Scan Testnet", url: "https://testnet.kubscan.com" } },
    contracts: { multicall3 },
  }),
  mainnet: defineChain({
    id: 96, name: "KUB Mainnet", nativeCurrency,
    rpcUrls: { default: { http: ["https://rpc.bitkubchain.io"] } },
    blockExplorers: { default: { name: "KUB Scan", url: "https://www.kubscan.com" } },
    contracts: { multicall3 },
  }),
};

const env = (import.meta as ImportMeta & { env?: { VITE_NETWORK?: string } }).env;
const selected = env?.VITE_NETWORK || "testnet";
if (selected !== "mainnet" && selected !== "testnet") throw new Error("VITE_NETWORK must be testnet or mainnet.");

export const chain = networks[selected];
export const entropyKeeperUrl = selected === "mainnet" ? "https://keeper-v21.durianfun.xyz/reveal" : undefined;

type DeploymentRecord = Record<"game" | "nft" | "market" | "usdt" | "entropy", string>;
const deployment = (addresses as Partial<Record<number, DeploymentRecord>>)[chain.id];

export const contracts = deployment && {
  game: getAddress(deployment.game),
  nft: getAddress(deployment.nft),
  market: getAddress(deployment.market),
  usdt: getAddress(deployment.usdt),
  entropy: getAddress(deployment.entropy),
};
