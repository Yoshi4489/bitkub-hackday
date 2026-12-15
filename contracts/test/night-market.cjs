const assert = require("node:assert/strict");
const { artifacts, network } = require("hardhat");
const {
  createPublicClient, createWalletClient, custom, getAddress,
  keccak256, parseEventLogs, stringToHex, toHex, zeroAddress,
} = require("viem");

const transport = custom({ request: ({ method, params }) => network.provider.send(method, params) });
const chain = { id: 31337, name: "Hardhat", nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 }, rpcUrls: { default: { http: [] } } };
const client = createPublicClient({ chain, transport });
const wallet = createWalletClient({ chain, transport });
const kubFee = 1000n;
const usdtFee = 500n;
const starters = [0, 1, 2, 3, 4, 7, 0, 1];
const replayOf = (number) => stringToHex(`{\"v\":1,\"n\":${number}}`);
const hashOf = (number) => keccak256(replayOf(number));
const mine = async (seconds) => {
  await network.provider.send("evm_increaseTime", [seconds]);
  await network.provider.send("evm_mine");
};

async function receipt(hash) {
  const tx = await client.getTransactionReceipt({ hash });
  assert.equal(tx.status, "success");
  return tx;
}

async function deploy(account, name, args = []) {
  const { abi, bytecode } = await artifacts.readArtifact(name);
  const tx = await receipt(await wallet.deployContract({ account, abi, bytecode, args }));
  assert.ok(tx.contractAddress);
  return contract(name, tx.contractAddress);
}

async function contract(name, address) {
  const { abi } = await artifacts.readArtifact(name);
  return {
    address,
    read: (functionName, args = []) => client.readContract({ address, abi, functionName, args }),
    write: async (account, functionName, args = [], value) =>
      receipt(await wallet.writeContract({ account, address, abi, functionName, args, value })),
    logs: (eventName, { logs }) => parseEventLogs({ abi, eventName, logs }),
  };
}

describe("Night Market Duel", function () {
  let accounts, owner, alice, bob, token, entropy, game, nft, market;

  beforeEach(async function () {
    accounts = await wallet.getAddresses();
    [owner, alice, bob] = accounts;
    token = await deploy(owner, "TestnetUSDT");
    entropy = await deploy(owner, "TestnetEntropy");
    game = await deploy(owner, "NightMarket", [token.address, entropy.address, owner, kubFee, usdtFee]);
    nft = await contract("HeroNFT", getAddress(await game.read("heroNFT")));
    market = await deploy(owner, "Market", [nft.address, owner]);
    await game.write(owner, "setMinMatchSeconds", [0]); // rate limit has its own tests below
  });

  const join = (account) => game.write(account, "createAccountKUB", [], kubFee);
  const result = (account, id, won, opponent = zeroAddress) =>
    game.write(account, "submitResult", [hashOf(id), won, opponent, replayOf(id)]);

  it("charges KUB or six-decimal USDT once and grants the named starters", async function () {
    await assert.rejects(game.write(alice, "createAccount", [false], kubFee - 1n));
    assert.equal(await game.read("hasAccount", [alice]), false);
    await game.write(alice, "createAccount", [false], kubFee);
    await assert.rejects(join(alice));
    assert.deepEqual(await game.read("starterHeroIds"), starters.slice(0, 6));
    assert.equal(await game.read("hasHero", [alice, 7]), true);
    assert.equal(await game.read("hasHero", [alice, 5]), false);
    assert.equal(await nft.read("balanceOf", [alice]), 0n);
    await token.write(owner, "mint", [bob, usdtFee]);
    await assert.rejects(game.write(bob, "createAccountUSDT"));
    await token.write(bob, "approve", [game.address, usdtFee]);
    await game.write(bob, "createAccountUSDT");
    assert.equal(await token.read("balanceOf", [game.address]), usdtFee);
    assert.equal(await game.read("playerCount"), 2n);
    assert.equal(await game.read("playerAt", [1n]), bob);
  });

  it("handles PVE, saved PVP decks, duplicate submissions and chest caps", async function () {
    await join(alice);
    await join(bob);
    await assert.rejects(game.write(bob, "setDefenseDeck", [[...starters.slice(0, 7), 9]]));
    await assert.rejects(result(alice, 1, true, bob));
    await game.write(bob, "setDefenseDeck", [starters]);
    assert.deepEqual(await game.read("getDefenseDeck", [bob]), starters);
    await result(alice, 1, false);
    assert.equal(await game.read("trophies", [alice]), 0);
    await result(alice, 2, true, bob);
    assert.equal(await game.read("trophies", [alice]), 40);
    assert.equal(await game.read("trophies", [bob]), 0);
    await assert.rejects(result(alice, 2, true));
    await assert.rejects(game.write(alice, "submitMatches", [
      [hashOf(10), hashOf(10)], [true, true], [zeroAddress, zeroAddress], [replayOf(10), replayOf(10)],
    ]));
    assert.equal(await game.read("submittedBy", [hashOf(10)]), zeroAddress);
    await game.write(alice, "submitMatches", [
      [3, 4, 5, 6, 7, 8].map(hashOf), [true, true, true, true, true, false], Array(6).fill(zeroAddress),
      [3, 4, 5, 6, 7, 8].map(replayOf),
    ]);
    assert.equal(await game.read("trophies", [alice]), 170);
    assert.equal(await game.read("chests", [alice]), 5);
  });

  it("keeps the exact top ten when an incumbent drops below another player", async function () {
    for (const [i, account] of accounts.slice(0, 12).entries()) {
      await join(account);
      await result(account, i + 1, true);
    }
    const [leaders, scores] = await game.read("getLeaderboard");
    assert.deepEqual(leaders, accounts.slice(0, 10));
    assert.deepEqual(scores, Array(10).fill(30));
    await result(accounts[0], 99, false);
    await result(accounts[11], 100, true);
    assert.deepEqual((await game.read("topTen"))[0], [accounts[11], ...accounts.slice(1, 10)]);
  });

  it("spends an earned chest and pays entropy from the separate reserve", async function () {
    await join(alice);
    await assert.rejects(game.write(alice, "openChest"));
    await result(alice, 1, true);
    await assert.rejects(game.write(alice, "openChest"));
    assert.equal(await game.read("chests", [alice]), 1);
    const fee = await game.read("getChestFee");
    await game.write(owner, "fundEntropy", [], fee * 2n);
    await game.write(owner, "withdraw");
    assert.equal(await client.getBalance({ address: game.address }), fee * 2n);
    const opened = await game.write(alice, "openChest");
    const [{ args: { requestId } }] = game.logs("ChestRequested", opened);
    assert.equal(await game.read("chests", [alice]), 0);
    assert.equal(await game.read("entropyReserve"), fee);
    await assert.rejects(game.write(alice, "onRandomness", [requestId, 99n]));
    await assert.rejects(game.write(alice, "settleChest", [requestId]));
    await network.provider.send("hardhat_mine", ["0x2"]);
    const reveal = await entropy.write(bob, "reveal", [requestId]);
    const [{ args: { heroId, tokenId, player } }] = game.logs("ChestOpened", reveal);
    assert.equal(player, alice);
    assert.equal(await nft.read("heroType", [tokenId]), heroId);
    assert.equal(await nft.read("ownerOf", [tokenId]), alice);
    await assert.rejects(game.write(alice, "settleChest", [requestId]));

    await result(alice, 2, true);
    const expired = await game.write(alice, "openChest");
    const [{ args: { requestId: expiredId } }] = game.logs("ChestRequested", expired);
    await network.provider.send("hardhat_mine", ["0x103"]);
    await game.write(bob, "settleChest", [expiredId]);
    assert.deepEqual(await game.read("chestRequests", [expiredId]), [alice, 0, true]);
  });

  it("sells specific heroes in KUB or USDT and restricts pricing and withdrawals", async function () {
    await join(alice);
    await assert.rejects(game.write(alice, "setHeroPrice", [9, 20n, 40n]));
    await assert.rejects(game.write(owner, "setHeroPrice", [11, 20n, 40n]));
    await assert.rejects(game.write(alice, "buyHero", [9, false]));
    await game.write(owner, "setHeroPrice", [9, 20n, 40n]);
    await game.write(alice, "buyHero", [9, false], 20n);
    await token.write(owner, "mint", [alice, 40n]);
    await token.write(alice, "approve", [game.address, 40n]);
    await game.write(alice, "buyHero", [9, true]);
    assert.equal(await nft.read("heroCount", [alice, 9]), 2n);
    assert.equal(await game.read("kubRevenue"), kubFee + 20n);
    await assert.rejects(game.write(alice, "withdraw"));
    await game.write(owner, "withdraw");
    assert.equal(await token.read("balanceOf", [owner]), 40n);
    assert.equal(await game.read("kubRevenue"), 0n);
  });

  it("escrows listings, cancels them, and credits seller and treasury for withdrawal", async function () {
    await join(alice);
    await game.write(owner, "setHeroPrice", [8, 1n, 0n]);
    await game.write(alice, "buyHero", [8, false], 1n);
    await game.write(alice, "setDefenseDeck", [[...starters.slice(0, 7), 8]]);
    await nft.write(alice, "setApprovalForAll", [market.address, true]);
    await market.write(alice, "list", [1n, 100n]);
    await game.write(alice, "buyHero", [8, false], 1n);
    await market.write(alice, "list", [2n, 150n]);
    assert.equal(await market.read("listingCount"), 2n);
    assert.equal(await game.read("hasDefenseDeck", [alice]), false);
    await assert.rejects(market.write(bob, "cancel", [1n]));
    await market.write(alice, "cancel", [1n]);
    assert.equal(await market.read("listingAt", [0n]), 2n);
    assert.equal(await game.read("hasDefenseDeck", [alice]), true);
    await market.write(alice, "list", [1n, 100n]);
    await assert.rejects(market.write(bob, "buy", [1n], 99n));
    await market.write(bob, "buy", [1n], 100n);
    assert.equal(await market.read("listingCount"), 1n);
    assert.equal(await nft.read("ownerOf", [1n]), bob);
    assert.equal(await market.read("pending", [alice]), 95n);
    assert.equal(await market.read("pending", [owner]), 5n);
    await market.write(alice, "withdraw");
    assert.equal(await market.read("pending", [alice]), 0n);
    assert.equal(await client.getBalance({ address: market.address }), 5n);
  });

  describe("result submission limits", function () {
    const batch = (ids) => [ids.map(hashOf), ids.map(() => true), ids.map(() => zeroAddress), ids.map(replayOf)];

    it("rejects a replay that does not hash to the claimed hash, empty or oversized replays", async function () {
      await join(alice);
      await assert.rejects(game.write(alice, "submitResult", [hashOf(1), true, zeroAddress, replayOf(2)]));
      await assert.rejects(game.write(alice, "submitResult", [keccak256("0x"), true, zeroAddress, "0x"]));
      const big = toHex("a".repeat(4097));
      await assert.rejects(game.write(alice, "submitResult", [keccak256(big), true, zeroAddress, big]));
      assert.equal(await game.read("trophies", [alice]), 0);
    });

    it("publishes the replay in an event and binds it to the submitter", async function () {
      await join(alice);
      const tx = await result(alice, 1, true);
      const [event] = game.logs("ReplayPublished", tx);
      assert.equal(event.args.replayHash, hashOf(1));
      assert.equal(event.args.player, alice);
      assert.equal(event.args.replay, replayOf(1));
      assert.equal(await game.read("submittedBy", [hashOf(1)]), alice);
    });

    it("lets a replay be claimed once across all wallets", async function () {
      await join(alice);
      await join(bob);
      await result(alice, 1, true);
      await assert.rejects(result(bob, 1, true));
      assert.equal(await game.read("trophies", [bob]), 0);
    });

    it("limits submissions to one result per minMatchSeconds, with no burst for new accounts", async function () {
      await game.write(owner, "setMinMatchSeconds", [30]);
      await join(alice);
      await assert.rejects(result(alice, 1, true)); // TooFast: account was just created
      await mine(61);
      await result(alice, 1, true); // 61 s banked pays for 2 results, 1 spent
      await assert.rejects(game.write(alice, "submitMatches", batch([2, 3]))); // only 1 left
      await mine(30);
      await game.write(alice, "submitMatches", batch([2, 3]));
      assert.equal(await game.read("trophies", [alice]), 90);
      await assert.rejects(result(alice, 4, true));
    });

    it("caps banked time at MAX_BATCH matches and a batch at MAX_BATCH results", async function () {
      await game.write(owner, "setMinMatchSeconds", [30]);
      await join(alice);
      await mine(30 * 100);
      await assert.rejects(game.write(alice, "submitMatches", batch(Array.from({ length: 21 }, (_, i) => i + 1))));
      await game.write(alice, "submitMatches", batch(Array.from({ length: 20 }, (_, i) => i + 1)));
      await assert.rejects(result(alice, 99, true)); // bank was capped, nothing left
    });

    it("only the owner can tune the limit, within bounds", async function () {
      await assert.rejects(game.write(alice, "setMinMatchSeconds", [10]));
      await assert.rejects(game.write(owner, "setMinMatchSeconds", [601]));
      await game.write(owner, "setMinMatchSeconds", [600]);
      assert.equal(await game.read("minMatchSeconds"), 600);
    });
  });

  describe("paid chests", function () {
    beforeEach(async function () {
      await game.write(owner, "setChestPrice", [500n, 250n]);
      await join(alice);
    });

    it("sells a chest for KUB or USDT and adds it to the player's chests", async function () {
      const tx = await game.write(alice, "buyChest", [false], 500n);
      assert.equal(game.logs("ChestPurchased", tx)[0].args.chestsNow, 1);
      await token.write(owner, "mint", [alice, 250n]);
      await token.write(alice, "approve", [game.address, 250n]);
      await game.write(alice, "buyChest", [true]);
      assert.equal(await game.read("chests", [alice]), 2);
      assert.equal(await token.read("balanceOf", [game.address]), 250n);
    });

    it("rejects wrong payment, non-players, a full chest store and a currency with price 0", async function () {
      await assert.rejects(game.write(alice, "buyChest", [false], 499n));
      await assert.rejects(game.write(bob, "buyChest", [false], 500n)); // no account
      await game.write(owner, "setChestPrice", [500n, 0n]);
      await assert.rejects(game.write(alice, "buyChest", [true]));
      for (let i = 0; i < 5; i++) await game.write(alice, "buyChest", [false], 500n);
      await assert.rejects(game.write(alice, "buyChest", [false], 500n)); // ChestsFull, payment not taken
      assert.equal(await game.read("chests", [alice]), 5);
    });

    it("only the owner sets the price, and heroes cannot be bought directly", async function () {
      await assert.rejects(game.write(alice, "setChestPrice", [1n, 1n]));
      await assert.rejects(game.write(alice, "buyHero", [4, false], 0n)); // hero prices are 0
    });
  });
});
