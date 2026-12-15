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

describe("Auction lifecycle on the real contracts", function () {
  it("seller wins a match, earns and opens a chest, auctions the hero, a buyer wins it, the seller withdraws", async function () {
    const [owner, seller, buyer, rival, stranger] = await wallet.getAddresses();
    const token = await deploy(owner, "TestnetUSDT");
    const entropy = await deploy(owner, "TestnetEntropy");
    const game = await deploy(owner, "BrassHours", [token.address, entropy.address, owner, 1000n, 500n]);
    const nft = await contract("HeroNFT", getAddress(await game.read("heroNFT")));
    const market = await deploy(owner, "Market", [nft.address, owner]);
    await game.write(owner, "setMinMatchSeconds", [0]);
    const same = (a, b) => assert.equal(a.toLowerCase(), b.toLowerCase());

    // 1. Seller earns a chest with a ranked win (self-reported result, replay published)
    await game.write(seller, "createAccountKUB", [], 1000n);
    const replay = "0x7b2276223a337d"; // any bytes whose keccak256 is the claimed hash
    const { keccak256 } = require("viem");
    await game.write(seller, "submitResult", [keccak256(replay), true, "0x0000000000000000000000000000000000000000", replay]);
    assert.equal(await game.read("chests", [seller]), 1);

    // 2. Opens it: the oracle reveals and the game mints the hero NFT to the seller
    await game.write(owner, "fundEntropy", [], (await game.read("getChestFee")) * 2n);
    const opened = await game.write(seller, "openChest");
    const [{ args: { requestId } }] = game.logs("ChestRequested", opened);
    await network.provider.send("hardhat_mine", ["0x2"]);
    const reveal = await entropy.write(stranger, "reveal", [requestId]);
    const [{ args: { heroId, tokenId } }] = game.logs("ChestOpened", reveal);
    same(await nft.read("ownerOf", [tokenId]), seller);
    assert.equal(await nft.read("heroCount", [seller, heroId]), 1n);

    // 3. Lists it: needs the market approved, then 1 transaction. Unauthorized and invalid actions fail.
    await assert.rejects(market.write(buyer, "createAuction", [tokenId, 1000n, 600n])); // not the owner
    await nft.write(seller, "setApprovalForAll", [market.address, true]);
    const created = await market.write(seller, "createAuction", [tokenId, 1000n, 600n]);
    const [{ args: { end: firstEnd } }] = market.logs("AuctionCreated", created);
    same(await nft.read("ownerOf", [tokenId]), market.address);
    assert.equal(await nft.read("heroCount", [seller, heroId]), 0n); // escrowed: not in the seller's inventory any more

    // 4. Bidding: below start, seller's own bid, then buyer, then rival outbids and buyer is refunded
    await assert.rejects(market.write(buyer, "bid", [tokenId], 999n));
    await assert.rejects(market.write(seller, "bid", [tokenId], 2000n));
    await market.write(buyer, "bid", [tokenId], 1000n);
    await assert.rejects(market.write(rival, "bid", [tokenId], 1049n)); // needs +5%
    await market.write(rival, "bid", [tokenId], 1050n);
    assert.equal(await market.read("pending", [buyer]), 1000n);
    await market.write(buyer, "withdraw"); // outbid refund
    assert.equal(await market.read("pending", [buyer]), 0n);

    // 5. Unauthorized settle/cancel, then anti-sniping: a bid with <2 minutes left extends the end
    await assert.rejects(market.write(stranger, "settle", [tokenId])); // still running
    await assert.rejects(market.write(rival, "cancelAuction", [tokenId])); // not the seller (and it has bids)
    await assert.rejects(market.write(seller, "cancelAuction", [tokenId])); // has bids
    await mine(Number(firstEnd - (await client.getBlock()).timestamp) - 30); // 30 seconds left
    const sniped = await market.write(buyer, "bid", [tokenId], 1103n); // 1050 + 52
    const [{ args: { end: extended } }] = market.logs("Bid", sniped);
    assert.ok(extended > firstEnd);
    assert.equal(extended, (await client.getBlock({ blockNumber: sniped.blockNumber })).timestamp + 120n);
    await mine(60);
    await assert.rejects(market.write(stranger, "settle", [tokenId])); // extended: still running at the old end time

    // 6. Auction ends; anyone settles; the buyer receives the hero; fees and payouts add up
    await mine(121);
    await assert.rejects(market.write(rival, "bid", [tokenId], 5000n)); // ended
    await market.write(stranger, "settle", [tokenId]);
    same(await nft.read("ownerOf", [tokenId]), buyer);
    assert.equal(await nft.read("heroCount", [buyer, heroId]), 1n);
    assert.equal(await market.read("auctionCount"), 0n);
    assert.equal(await market.read("pending", [rival]), 1050n); // the outbid rival's refund
    const fee = 1103n / 20n; // 5%, rounded down
    assert.equal(await market.read("pending", [seller]), 1103n - fee);
    assert.equal(await market.read("pending", [owner]), fee);
    await assert.rejects(market.write(stranger, "settle", [tokenId])); // no double settle

    // 7. Seller withdraws the proceeds; nothing is left stuck in the market
    const before = await client.getBalance({ address: seller });
    const w = await market.write(seller, "withdraw");
    const gas = w.gasUsed * (await client.getTransaction({ hash: w.transactionHash })).gasPrice;
    assert.equal((await client.getBalance({ address: seller })) - before + gas, 1103n - fee);
    await market.write(rival, "withdraw");
    await market.write(owner, "withdraw");
    assert.equal(await client.getBalance({ address: market.address }), 0n);
  });
});
