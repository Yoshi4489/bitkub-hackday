// Deploys ONLY a new Market (fixed-price listings + timed auctions) next to the existing game contracts.
// It reuses the HeroNFT and BrassHours already recorded in src/chain/deployments.json and never touches them.
//
//   npx hardhat run scripts/deploy-market.cjs --network kubTestnet          dry run: reads the chain, sends nothing
//   CONFIRM_DEPLOY=1 npx hardhat run scripts/deploy-market.cjs --network kubTestnet     deploys (needs DEPLOYER_PRIVATE_KEY)
//
// Env: MARKET_TREASURY (fee receiver, default the game's owner), DEPLOYMENTS_FILE (default src/chain/deployments.json).
// After a confirmed deploy it updates `market` in the deployments file, keeps the old address under
// `legacyMarkets`, and regenerates src/chain/abi.ts.
const { network, artifacts } = require("hardhat");
const { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createPublicClient, createWalletClient, defineChain, getAddress, http, keccak256, stringToHex, zeroAddress } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { chainDirectory, exportAbis } = require("./export-abi.cjs");

const POLL_MS = 12_000;
const ownerAbi = [{ type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }];
const gameAbi = [
  ...ownerAbi,
  { type: "function", name: "heroNFT", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
];
const nftAbi = [
  { type: "function", name: "game", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
];

function replaceJson(path, data) {
  writeFileSync(path + ".tmp", JSON.stringify(data, null, 2) + "\n");
  renameSync(path + ".tmp", path);
}

async function main() {
  const { chainId, url } = network.config;
  if (chainId !== 25925 && chainId !== 96) throw new Error("Choose kubTestnet or kubMainnet.");
  const confirm = process.env.CONFIRM_DEPLOY === "1";
  const file = process.env.DEPLOYMENTS_FILE ? resolve(process.env.DEPLOYMENTS_FILE) : resolve(chainDirectory, "deployments.json");
  const all = JSON.parse(readFileSync(file, "utf8"));
  const record = all[chainId];
  if (!record) throw new Error(`No deployment recorded for chain ${chainId} in ${file}.`);

  const chain = defineChain({
    id: chainId, name: chainId === 96 ? "KUB Mainnet" : "KUB Testnet",
    nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 }, rpcUrls: { default: { http: [url] } },
  });
  const transport = http(url, { retryCount: 0, timeout: 20_000 });
  const client = createPublicClient({ chain, transport, pollingInterval: POLL_MS });
  if (await client.getChainId() !== chainId) throw new Error("RPC responded with an unexpected chain ID.");

  // ---- 1. Check the contracts we depend on (read only) ----
  const game = getAddress(record.game);
  const nft = getAddress(record.nft);
  const oldMarket = record.market ? getAddress(record.market) : null;
  for (const [name, address] of [["BrassHours", game], ["HeroNFT", nft]]) {
    if (!await client.getCode({ address })) throw new Error(`${name} has no code at ${address} on chain ${chainId}.`);
  }
  const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
  const [nftOfGame, gameOfNft, gameOwner] = await Promise.all([
    read(game, gameAbi, "heroNFT"), read(nft, nftAbi, "game"), read(game, gameAbi, "owner"),
  ]);
  if (getAddress(nftOfGame) !== nft || getAddress(gameOfNft) !== game) throw new Error("deployments.json: game and nft do not point at each other.");
  const treasury = getAddress(process.env.MARKET_TREASURY || gameOwner);
  if (treasury === zeroAddress) throw new Error("Treasury cannot be the zero address.");
  const { abi, bytecode } = await artifacts.readArtifact("Market");
  for (const name of ["createAuction", "bid", "settle", "cancelAuction"]) {
    if (!abi.some((item) => item.name === name)) throw new Error(`Compiled Market has no ${name}. Run hardhat compile.`);
  }

  console.log(`Chain ${chainId} (${chain.name})`);
  console.log(`  BrassHours ${game}  (owner ${gameOwner})`);
  console.log(`  HeroNFT    ${nft}`);
  console.log(`  treasury   ${treasury}${process.env.MARKET_TREASURY ? "  (MARKET_TREASURY)" : "  (the game owner)"}`);
  if (treasury !== getAddress(gameOwner)) console.log("  WARNING: treasury differs from the game owner. Check this is intended.");

  // ---- 2. What the old Market still holds (it is NOT migrated: the contract has no way to move assets) ----
  const legacy = [...(record.legacyMarkets ?? [])];
  if (oldMarket && await client.getCode({ address: oldMarket })) {
    const marketRead = (functionName, args = []) => read(oldMarket, abi, functionName, args).catch(() => null);
    const [listings, auctions, heldNfts, balance, treasuryPending] = await Promise.all([
      marketRead("listingCount"), marketRead("auctionCount"), read(nft, nftAbi, "balanceOf", [oldMarket]),
      client.getBalance({ address: oldMarket }), marketRead("pending", [treasury]),
    ]);
    console.log(`Old Market ${oldMarket}`);
    console.log(`  listings ${listings ?? "n/a"}, auctions ${auctions ?? "n/a (old version)"}, heroes held ${heldNfts}, KUB held ${balance} wei, treasury pending ${treasuryPending ?? "n/a"}`);
    if (heldNfts > 0n || balance > 0n) {
      console.log("  The old Market still holds assets. Sellers cancel their listings and withdraw on the OLD address;");
      console.log("  the app will use the new Market only, so tell those users or keep a link to the old contract.");
    } else {
      console.log("  Nothing is held there: no migration needed.");
    }
    if (!legacy.includes(oldMarket)) legacy.push(oldMarket);
  }

  if (!confirm) {
    console.log("\nDRY RUN: nothing was sent. Re-run with CONFIRM_DEPLOY=1 to deploy a new Market with these parameters.");
    return;
  }

  // ---- 3. Deploy (legacy transaction, gasPrice from eth_gasPrice) ----
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-f]{64}$/i.test(key)) {
    const envPath = process.env.DEPLOY_ENV_FILE || (chainId === 96 ? ".env.mainnet.local" : ".env.testnet.local");
    if (existsSync(envPath)) process.loadEnvFile(envPath);
  }
  const deployerKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!deployerKey || !/^0x[0-9a-f]{64}$/i.test(deployerKey)) throw new Error("Set DEPLOYER_PRIVATE_KEY locally before deploying.");
  const account = privateKeyToAccount(deployerKey);
  const wallet = createWalletClient({ account, chain, transport });
  if (await client.getBalance({ address: account.address }) === 0n) throw new Error(`Deployment wallet ${account.address} has no KUB on chain ${chainId}.`);

  const dir = resolve(".deployments");
  mkdirSync(dir, { recursive: true });
  const release = keccak256(stringToHex(JSON.stringify([chainId, nft, treasury, keccak256(bytecode)]))).slice(2, 18);
  const journalPath = resolve(dir, `market-${chainId}-${account.address}-${release}.json`);
  const journal = existsSync(journalPath) ? JSON.parse(readFileSync(journalPath, "utf8")) : { transactions: {} };
  let hash = journal.transactions.Market;
  if (!hash) {
    hash = await wallet.deployContract({ abi, bytecode, args: [nft, treasury], type: "legacy", gasPrice: await client.getGasPrice() });
    journal.transactions.Market = hash;
    replaceJson(journalPath, journal); // a re-run waits for this same transaction instead of deploying twice
    console.log(`Market deploy tx: ${hash}`);
  }
  const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: POLL_MS, timeout: 180_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`Market deployment failed: ${hash}`);
  const market = getAddress(receipt.contractAddress);

  // ---- 4. Verify what was deployed before publishing the address ----
  const [heroNFT, feeReceiver, fee, count] = await Promise.all([
    read(market, abi, "heroNFT"), read(market, abi, "treasury"), read(market, abi, "FEE_BPS"), read(market, abi, "auctionCount"),
  ]);
  if (getAddress(heroNFT) !== nft || getAddress(feeReceiver) !== treasury || fee !== 500n || count !== 0n) {
    throw new Error(`The new Market at ${market} does not match the expected parameters. deployments.json was NOT updated.`);
  }
  all[chainId] = { ...record, market, legacyMarkets: legacy };
  replaceJson(file, all);
  if (!process.env.DEPLOYMENTS_FILE) await exportAbis();
  console.log(`\nNew Market ${market}. Updated ${file}${process.env.DEPLOYMENTS_FILE ? "" : " and src/chain/abi.ts"}.`);
}

main().catch((error) => {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
});
