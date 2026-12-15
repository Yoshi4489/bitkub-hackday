const { network, artifacts } = require("hardhat");
const { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createPublicClient, createWalletClient, defineChain, getAddress, http, keccak256, parseEther, stringToHex } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");
const { chainDirectory, exportAbis } = require("./export-abi.cjs");

const MAINNET_USDT = "0x21CdC3706B8C7B1836Df0E533Dd884069521350B";
const MAINNET_ENTROPY = "0xa32236611eC11980B1F15760eB3432f7e25EFdC8";
const POLL_MS = 12_000;

function value(name, fallback) {
  const input = process.env[name] ?? fallback;
  if (input === undefined || !/^\d+$/.test(input)) throw new Error(`${name} must be set in base units.`);
  return BigInt(input);
}

function replaceJson(path, data) {
  writeFileSync(path + ".tmp", JSON.stringify(data, null, 2) + "\n");
  renameSync(path + ".tmp", path);
}

async function deploy() {
  const { chainId, url } = network.config;
  const testnet = chainId === 25925;
  if (!testnet && chainId !== 96) throw new Error("Choose kubTestnet or kubMainnet.");
  const envPath = testnet ? ".env.testnet.local" : ".env.mainnet.local";
  if (existsSync(envPath)) process.loadEnvFile(envPath);
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-f]{64}$/i.test(key)) throw new Error("Set DEPLOYER_PRIVATE_KEY locally before deploying.");
  const account = privateKeyToAccount(key);
  const owner = getAddress(process.env.BRASS_HOURS_OWNER || account.address);
  const accountKub = value("ACCOUNT_KUB_WEI", testnet ? parseEther("0.01").toString() : undefined);
  const accountUsdt = value("ACCOUNT_USDT_UNITS", testnet ? "10000" : undefined);
  const reserve = value("ENTROPY_RESERVE_WEI", testnet ? parseEther("0.02").toString() : undefined);
  const chestPrices = [
    value("CHEST_KUB_WEI", testnet ? parseEther("0.005").toString() : undefined),
    value("CHEST_USDT_UNITS", testnet ? "2500" : undefined),
  ];
  const shopPrices = [
    value("RARE_KUB_WEI", testnet ? "0" : undefined),
    value("RARE_USDT_UNITS", testnet ? "0" : undefined),
    value("EPIC_KUB_WEI", testnet ? "0" : undefined),
    value("EPIC_USDT_UNITS", testnet ? "0" : undefined),
  ];

  const chain = defineChain({
    id: chainId, name: testnet ? "KUB Testnet" : "KUB Mainnet",
    nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 },
    rpcUrls: { default: { http: [url] } },
  });
  const transport = http(url, { retryCount: 0, timeout: 20_000 });
  const client = createPublicClient({ chain, transport, pollingInterval: POLL_MS });
  const wallet = createWalletClient({ account, chain, transport });
  if (await client.getChainId() !== chainId) throw new Error("RPC responded with an unexpected chain ID.");
  if (await client.getBalance({ address: account.address }) === 0n) {
    throw new Error(`Deployment wallet ${account.address} has no KUB on chain ${chainId}.`);
  }

  const dir = resolve(".deployments");
  mkdirSync(dir, { recursive: true });
  const config = [owner, accountKub, accountUsdt, reserve, ...chestPrices, ...shopPrices].map(String);
  const names = testnet ? ["TestnetUSDT", "TestnetEntropy", "BrassHours", "Market"] : ["BrassHours", "Market"];
  const artifactHashes = await Promise.all(names.map(async (name) => keccak256((await artifacts.readArtifact(name)).bytecode)));
  const release = keccak256(stringToHex(JSON.stringify([config, artifactHashes]))).slice(2, 18);
  const journalPath = resolve(dir, `${chainId}-${account.address}-${release}.json`);
  const journal = existsSync(journalPath)
    ? JSON.parse(readFileSync(journalPath, "utf8"))
    : { config, transactions: {} };
  if (JSON.stringify(journal.config) !== JSON.stringify(config)) {
    throw new Error(`Deployment parameters differ from the saved journal ${journalPath}.`);
  }

  async function send(label, broadcast) {
    let hash = journal.transactions[label];
    if (!hash) {
      hash = await broadcast({ type: "legacy", gasPrice: await client.getGasPrice() });
      journal.transactions[label] = hash;
      replaceJson(journalPath, journal);
      console.log(`${label}: ${hash}`);
    }
    const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: POLL_MS, timeout: 180_000 });
    if (receipt.status !== "success") {
      delete journal.transactions[label];
      replaceJson(journalPath, journal);
      throw new Error(`${label} reverted: ${hash}`);
    }
    return receipt;
  }

  async function create(name, args) {
    const { abi, bytecode } = await artifacts.readArtifact(name);
    const { contractAddress } = await send(name, (fees) => wallet.deployContract({ abi, bytecode, args, ...fees }));
    if (!contractAddress || !await client.getCode({ address: contractAddress })) {
      throw new Error(`No contract deployed for ${name}.`);
    }
    return getAddress(contractAddress);
  }

  const usdt = testnet ? await create("TestnetUSDT", []) : getAddress(MAINNET_USDT);
  const entropy = testnet ? await create("TestnetEntropy", []) : getAddress(MAINNET_ENTROPY);
  const game = await create("BrassHours", [usdt, entropy, account.address, accountKub, accountUsdt]);
  const { abi } = await artifacts.readArtifact("BrassHours");
  const nft = getAddress(await client.readContract({ address: game, abi, functionName: "heroNFT" }));

  const write = (label, functionName, args, amount) => send(label, (fees) =>
    wallet.writeContract({ address: game, abi, functionName, args, value: amount, ...fees }));
  if (reserve > 0n) await write("Fund chest oracle", "fundEntropy", [], reserve);
  if (chestPrices[0] || chestPrices[1]) await write("Price chest", "setChestPrice", chestPrices);
  for (let heroId = 4; heroId <= 9; ++heroId) {
    const [kub, usdtUnits] = heroId < 8 ? shopPrices.slice(0, 2) : shopPrices.slice(2);
    if (kub || usdtUnits) await write(`Price hero ${heroId}`, "setHeroPrice", [heroId, kub, usdtUnits]);
  }
  if (owner !== account.address) await write("Transfer ownership", "transferOwnership", [owner]);
  const market = await create("Market", [nft, owner]);
  await exportAbis();
  const addressPath = resolve(chainDirectory, "deployments.json");
  const addresses = existsSync(addressPath) ? JSON.parse(readFileSync(addressPath, "utf8")) : {};
  addresses[chainId] = { game, nft, market, usdt, entropy };
  replaceJson(addressPath, addresses);
  console.log(JSON.stringify(addresses[chainId], null, 2));
}

deploy().catch((error) => {
  console.error(error.shortMessage ?? error.message);
  process.exitCode = 1;
});
