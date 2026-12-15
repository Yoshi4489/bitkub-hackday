const assert = require("node:assert/strict");
const { artifacts, network } = require("hardhat");
const { createPublicClient, createWalletClient, custom, getAddress, parseEventLogs } = require("viem");

const transport = custom({ request: ({ method, params }) => network.provider.send(method, params) });
const chain = { id: 31337, name: "Hardhat", nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 }, rpcUrls: { default: { http: [] } } };
const client = createPublicClient({ chain, transport });
const wallet = createWalletClient({ chain, transport });
const mine = async (seconds) => {
  await network.provider.send("evm_increaseTime", [seconds]);
  await network.provider.send("evm_mine");
};

async function deploy(account, name, args = []) {
  const { abi, bytecode } = await artifacts.readArtifact(name);
  const tx = await client.getTransactionReceipt({ hash: await wallet.deployContract({ account, abi, bytecode, args }) });
  return contract(name, tx.contractAddress);
}
async function contract(name, address) {
  const { abi } = await artifacts.readArtifact(name);
  return {
    address,
    read: (functionName, args = []) => client.readContract({ address, abi, functionName, args }),
    write: async (account, functionName, args = [], value) => {
      const hash = await wallet.writeContract({ account, address, abi, functionName, args, value });
      const r = await client.getTransactionReceipt({ hash });
      assert.equal(r.status, "success");
      return r;
    },
    logs: (eventName, r) => parseEventLogs({ abi, eventName, logs: r.logs }),
  };
}

describe("Market auctions", function () {
  let owner, alice, bob, carol, game, nft, market;
  const HOUR = 3600;

  beforeEach(async function () {
    [owner, alice, bob, carol] = await wallet.getAddresses();
    const token = await deploy(owner, "TestnetUSDT");
    const entropy = await deploy(owner, "TestnetEntropy");
    game = await deploy(owner, "BrassHours", [token.address, entropy.address, owner, 1000n, 500n]);
    nft = await contract("HeroNFT", getAddress(await game.read("heroNFT")));
    market = await deploy(owner, "Market", [nft.address, owner]);
    await game.write(owner, "setHeroPrice", [8, 1n, 0n]);
    await game.write(alice, "createAccountKUB", [], 1000n);
    await game.write(alice, "buyHero", [8, false], 1n); // token 1
    await game.write(alice, "buyHero", [8, false], 1n); // token 2
    await nft.write(alice, "setApprovalForAll", [market.address, true]);
  });

  const start = (price = 100n, duration = HOUR) => market.write(alice, "createAuction", [1n, price, BigInt(duration)]);
  const failsWith = (promise, name) =>
    assert.rejects(promise, (e) => { if (!e.message.includes(name)) console.log("REVERT TEXT:", e.shortMessage ?? e.message.slice(0, 300)); return e.message.includes(name); }, name);

  it("escrows the hero and lists the auction", async function () {
    await start();
    assert.equal((await nft.read("ownerOf", [1n])).toLowerCase(), market.address.toLowerCase());
    assert.equal(await market.read("auctionCount"), 1n);
    assert.equal(await market.read("auctionAt", [0n]), 1n);
    const a = await market.read("auctions", [1n]);
    assert.equal(a[0].toLowerCase(), alice.toLowerCase());
    assert.equal(a[2], 100n);
    assert.equal(a[3], "0x0000000000000000000000000000000000000000"); // no bidder yet
  });

  it("rejects bad durations, a zero start price, and reusing a hero already for sale", async function () {
    await failsWith(market.write(alice, "createAuction", [1n, 0n, 3600n]), "InvalidAuction");
    await failsWith(market.write(alice, "createAuction", [1n, 100n, 60n]), "InvalidAuction"); // under 5 minutes
    await failsWith(market.write(alice, "createAuction", [1n, 100n, BigInt(8 * 24 * HOUR)]), "InvalidAuction");
    await assert.rejects(market.write(bob, "createAuction", [2n, 100n, 3600n])); // not the owner
    await start();
    await assert.rejects(market.write(alice, "list", [1n, 50n])); // escrowed: no longer alice's to list
    await assert.rejects(start());
  });

  it("enforces the start price, the 5% step, ending, and no self-bidding", async function () {
    await start(100n);
    await failsWith(market.write(bob, "bid", [1n], 99n), "BidTooLow");
    await failsWith(market.write(alice, "bid", [1n], 200n), "InvalidAuction"); // seller
    await market.write(bob, "bid", [1n], 100n); // exactly the start price
    await failsWith(market.write(carol, "bid", [1n], 104n), "BidTooLow"); // needs 105
    await market.write(carol, "bid", [1n], 105n);
    const a = await market.read("auctions", [1n]);
    assert.equal(a[3].toLowerCase(), carol.toLowerCase());
    assert.equal(a[4], 105n);
    await mine(HOUR + 1);
    await failsWith(market.write(bob, "bid", [1n], 500n), "AuctionEnded");
  });

  it("refunds an outbid bidder through withdraw and holds exactly what it owes", async function () {
    await start(100n);
    await market.write(bob, "bid", [1n], 100n);
    await market.write(carol, "bid", [1n], 200n);
    assert.equal(await market.read("pending", [bob]), 100n);
    await market.write(bob, "withdraw");
    assert.equal(await market.read("pending", [bob]), 0n);
    assert.equal(await client.getBalance({ address: market.address }), 200n); // only the leading bid is held
  });

  it("extends the end when a bid lands in the last two minutes", async function () {
    await start(100n, 600);
    const before = (await market.read("auctions", [1n]))[1];
    await mine(590); // 10 s left
    const r = await market.write(bob, "bid", [1n], 100n);
    const after = (await market.read("auctions", [1n]))[1];
    assert.ok(after > before);
    const block = await client.getBlock({ blockNumber: r.blockNumber });
    assert.equal(after, block.timestamp + 120n);
    assert.equal(market.logs("Bid", r)[0].args.end, after);
  });

  it("settles to the winner, pays the seller minus 5%, and fees the treasury", async function () {
    await start(100n);
    await market.write(bob, "bid", [1n], 1000n);
    await failsWith(market.write(carol, "settle", [1n]), "AuctionRunning");
    await mine(HOUR + 1);
    await market.write(carol, "settle", [1n]); // anyone can settle
    assert.equal(await nft.read("ownerOf", [1n]), bob);
    assert.equal(await market.read("pending", [alice]), 950n);
    assert.equal(await market.read("pending", [owner]), 50n);
    assert.equal(await market.read("auctionCount"), 0n);
    await failsWith(market.write(carol, "settle", [1n]), "InvalidAuction"); // cannot settle twice
    await market.write(alice, "withdraw");
    await market.write(owner, "withdraw");
    assert.equal(await client.getBalance({ address: market.address }), 0n);
  });

  it("returns the hero to the seller when nobody bids", async function () {
    await start();
    await mine(HOUR + 1);
    await market.write(bob, "settle", [1n]);
    assert.equal(await nft.read("ownerOf", [1n]), alice);
    assert.equal(await market.read("auctionCount"), 0n);
  });

  it("lets only the seller cancel, and only before the first bid", async function () {
    await start();
    await failsWith(market.write(bob, "cancelAuction", [1n]), "InvalidAuction");
    await market.write(alice, "cancelAuction", [1n]);
    assert.equal(await nft.read("ownerOf", [1n]), alice);
    await start(); // can be auctioned again
    await market.write(bob, "bid", [1n], 100n);
    await failsWith(market.write(alice, "cancelAuction", [1n]), "HasBids");
  });

  it("keeps the active list correct with several auctions and a mix with fixed-price listings", async function () {
    await market.write(alice, "createAuction", [1n, 100n, 3600n]);
    await market.write(alice, "createAuction", [2n, 100n, 3600n]);
    await market.write(alice, "cancelAuction", [1n]);
    assert.equal(await market.read("auctionCount"), 1n);
    assert.equal(await market.read("auctionAt", [0n]), 2n);
    await market.write(alice, "list", [1n, 77n]); // token 1 is back with alice
    assert.equal(await market.read("listingCount"), 1n);
    await assert.rejects(market.write(alice, "createAuction", [1n, 100n, 3600n]));
  });
});
