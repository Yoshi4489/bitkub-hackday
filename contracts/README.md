# Brass Hours Duel contracts

Run these commands from `contracts/`.

```sh
npm ci
npm test
npm run export:abi
npm run typecheck:chain
```

## Deploy

Run `npm run deploy:testnet` with a funded testnet signer. Set `DEPLOYER_PRIVATE_KEY` in the local process environment, or store it in the ignored `.env.testnet.local` file for testnet. Set `BRASS_HOURS_OWNER` to hand ownership to another wallet after setup. The script verifies the chain ID, reads the gas price for each legacy transaction, resumes from the ignored `.deployments/` journal, and exports confirmed addresses to `src/chain/deployments.json`.

Testnet uses the test token and entropy stand-in. Use `TestnetUSDT.mint(address, amount)` to fund a test account in six-decimal units. Reveal a test chest after its target block with `TestnetEntropy.reveal(id)`.

The live testnet chest costs 0.0001 tKUB or 0.0001 test USDT. To use the same prices in a fresh testnet deployment, set `CHEST_KUB_WEI=100000000000000` and `CHEST_USDT_UNITS=100`.

For `npm run deploy:mainnet`, provide the mainnet signer and set all pricing and reserve variables explicitly. The ignored `contracts/.env.mainnet.local` file can hold these values and the signer key. The deployer uses a separate journal for each combination of bytecode and settings.

| Variable | Units |
| --- | --- |
| `ACCOUNT_KUB_WEI` | KUB wei |
| `ACCOUNT_USDT_UNITS` | USDT base units, six decimals |
| `CHEST_KUB_WEI` | KUB wei |
| `CHEST_USDT_UNITS` | USDT base units, six decimals |
| `RARE_KUB_WEI` | KUB wei |
| `RARE_USDT_UNITS` | USDT base units, six decimals |
| `EPIC_KUB_WEI` | KUB wei |
| `EPIC_USDT_UNITS` | USDT base units, six decimals |
| `ENTROPY_RESERVE_WEI` | KUB wei set aside for opening earned chests |

Mainnet uses the canonical KUB USDT and Durian Entropy contracts. The game sponsors entropy through `fundEntropy()`. Withdrawable KUB revenue and the chest reserve have separate balances. A request expired at the oracle settles as hero 0.

## Integrate

Set `VITE_NETWORK` to `testnet` or `mainnet`. Lobby connects an injected wallet to the configured deployment. After a confirmed ranked win, go to Shop and open the earned chest. Shop shows the deployed chest balance, cap and prices. The reveal uses the hero ID from the settled request and Team reads the wallet’s ERC-721 collection after confirmation.

If confirmation or settlement is interrupted, reconnect the same wallet on the same network and choose **Resume pending chest** in Shop. The app keeps the submitted hash in local storage for that deployment and wallet. On testnet the wallet may need to confirm an extra reveal transaction because the test oracle has no keeper.

On KUB Testnet the final mobile-size browser flow saved a [ranked win](https://testnet.kubscan.com/tx/0x5192e7bc128014e0026389a026f5bda79403f2631666d395bd4e26ef237264fb), opened the earned chest, [minted the Cog Imp NFT](https://testnet.kubscan.com/tx/0x621f67b546d827f5cfb9c213ad3ebed91b7d507e8cb60ea203f33961a63b0a46), and [saved that hero in the defense deck](https://testnet.kubscan.com/tx/0x044c93e565d393a76e735b7d33252937680075f046461b04e5d7f7cf7937ffde). The browser harness used an injected test signer and submitted real transactions.

Ranked results are player-reported. The contract checks account and opponent eligibility, caps the submission rate, accepts each replay hash once, and publishes the replay bytes for independent verification. The match simulation runs off-chain.

## Redeploy only the Market (auctions)

`Market.sol` gained timed auctions (decision 27). To roll out a new Market without touching `BrassHours` or `HeroNFT`:

```
cd contracts
npx hardhat run scripts/deploy-market.cjs --network kubTestnet                       # dry run: reads the chain, sends nothing
CONFIRM_DEPLOY=1 npx hardhat run scripts/deploy-market.cjs --network kubTestnet      # deploys (key in .env.testnet.local)
```

- It reads `game` and `nft` from `src/chain/deployments.json`, checks that they point at each other, and uses the game's **owner as the fee treasury** (override with `MARKET_TREASURY`).
- It reports what the old Market still holds. The Market cannot move assets, so nothing is migrated: sellers cancel and withdraw on the old address, which is kept under `legacyMarkets`. The testnet Market held nothing (0 listings, 0 heroes, 0 KUB) when checked on 15 Dec, so no migration is needed there.
- A confirmed deploy checks the new contract (`heroNFT`, `treasury`, `FEE_BPS`, `auctionCount`) before it writes the new `market` address into `deployments.json` and regenerates `src/chain/abi.ts`. It uses a legacy transaction with `eth_gasPrice` and a journal, so a re-run waits for the same transaction instead of deploying twice.
- Rehearse it without a public network: `HARDHAT_CHAIN_ID=25925 npx hardhat node`, then `npx hardhat run scripts/rehearse-market-deploy.cjs --network kubLocal`.
- Check the whole auction on the real testnet afterwards: from the repo root, `npx vite-node scripts/e2e-auction.ts` (seller, buyer and rival; spends a little testnet KUB and sweeps the rest back).

## Mainnet deploy (agreed values, decision 20)

No direct hero sales (shop hero prices are 0). The Shop page sells chests instead. Run from `contracts/` in your own terminal, with the funded mainnet key set only in that shell:

```sh
export DEPLOYER_PRIVATE_KEY=0x...   # never commit this
export ACCOUNT_KUB_WEI=1000000000000000000   # 1 KUB
export ACCOUNT_USDT_UNITS=500000             # 0.5 USDT (6 decimals)
export ENTROPY_RESERVE_WEI=2000000000000000000   # 2 KUB, about 120 chest openings
export CHEST_KUB_WEI=500000000000000000      # 0.5 KUB per chest
export CHEST_USDT_UNITS=250000               # 0.25 USDT per chest
export RARE_KUB_WEI=0 RARE_USDT_UNITS=0 EPIC_KUB_WEI=0 EPIC_USDT_UNITS=0
npm run deploy:mainnet
```

The wallet needs about 3 KUB plus gas. The script is resumable if it stops partway.
