// Local rehearsal of scripts/deploy-market.cjs. Run against a local node that pretends to be KUB Testnet:
//   terminal 1:  HARDHAT_CHAIN_ID=25925 npx hardhat node
//   terminal 2:  npx hardhat run scripts/rehearse-market-deploy.cjs --network kubLocal
// It deploys the game contracts plus an "old" Market holding one hero into a TEMP deployments file, then runs
// the real script as a dry run and as a confirmed deploy, and checks the result. It never reads real keys
// (it uses Hardhat's public test account) and never writes src/chain/deployments.json.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { artifacts, network } = require("hardhat");
const { createPublicClient, createWalletClient, getAddress, http, defineChain, zeroAddress } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");

const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // Hardhat account #0, public
async function main() {
  const { chainId, url } = network.config;
  assert.equal(chainId, 25925, "run with --network kubLocal against `HARDHAT_CHAIN_ID=25925 npx hardhat node`");
  const chain = defineChain({ id: chainId, name: "Local", nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 }, rpcUrls: { default: { http: [url] } } });
  const transport = http(url);
  const client = createPublicClient({ chain, transport });
  const owner = privateKeyToAccount(KEY);
  const wallet = createWalletClient({ account: owner, chain, transport });
  const deploy = async (name, args = []) => {
    const { abi, bytecode } = await artifacts.readArtifact(name);
    const { contractAddress } = await client.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi, bytecode, args }) });
    return { address: getAddress(contractAddress), abi };
  };
  const call = async (c, functionName, args = [], value) =>
    client.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: c.address, abi: c.abi, functionName, args, value }) });

  const usdt = await deploy("TestnetUSDT");
  const entropy = await deploy("TestnetEntropy");
  const game = await deploy("BrassHours", [usdt.address, entropy.address, owner.address, 1000n, 500n]);
  const nft = { address: getAddress(await client.readContract({ address: game.address, abi: game.abi, functionName: "heroNFT" })), abi: (await artifacts.readArtifact("HeroNFT")).abi };
  const oldMarket = await deploy("Market", [nft.address, owner.address]);
  // Put one hero into the old market so the migration check has something to report.
  await call(game, "createAccountKUB", [], 1000n);
  await call(game, "setHeroPrice", [8, 1n, 0n]);
  await call(game, "buyHero", [8, false], 1n);
  await call(nft, "setApprovalForAll", [oldMarket.address, true]);
  await call(oldMarket, "list", [1n, 100n]);

  const file = join(mkdtempSync(join(tmpdir(), "market-rehearsal-")), "deployments.json");
  writeFileSync(file, JSON.stringify({ [chainId]: { game: game.address, nft: nft.address, market: oldMarket.address, usdt: usdt.address, entropy: entropy.address } }, null, 2));
  const run = (extra) => {
    const r = spawnSync(process.execPath, [require.resolve("hardhat/internal/cli/bootstrap"), "run", "scripts/deploy-market.cjs", "--network", "kubLocal"], {
      env: { ...process.env, DEPLOYMENTS_FILE: file, ...extra }, encoding: "utf8",
    });
    return { out: r.stdout + r.stderr, code: r.status };
  };

  const dry = run({});
  console.log(dry.out);
  assert.equal(dry.code, 0);
  assert.match(dry.out, /DRY RUN/);
  assert.match(dry.out, /heroes held 1/);
  assert.equal(JSON.parse(readFileSync(file, "utf8"))[chainId].market, oldMarket.address, "dry run must not change anything");

  const noKey = run({ CONFIRM_DEPLOY: "1", DEPLOYER_PRIVATE_KEY: "" });
  assert.notEqual(noKey.code, 0, "a confirmed deploy without a key must fail");

  const real = run({ CONFIRM_DEPLOY: "1", DEPLOYER_PRIVATE_KEY: KEY });
  console.log(real.out);
  assert.equal(real.code, 0);
  const after = JSON.parse(readFileSync(file, "utf8"))[chainId];
  assert.notEqual(after.market, oldMarket.address);
  assert.deepEqual(after.legacyMarkets, [oldMarket.address]);
  assert.equal(after.game, game.address); // everything else untouched
  assert.equal(after.nft, nft.address);
  const marketAbi = (await artifacts.readArtifact("Market")).abi;
  const read = (functionName) => client.readContract({ address: after.market, abi: marketAbi, functionName });
  assert.equal(getAddress(await read("heroNFT")), nft.address);
  assert.equal(getAddress(await read("treasury")), owner.address);
  assert.equal(await read("auctionCount"), 0n);
  console.log("REHEARSAL OK: dry run is read-only, a key is required, the new Market is wired to the existing HeroNFT, and the old address is kept as legacy.");
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
