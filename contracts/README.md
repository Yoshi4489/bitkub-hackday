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

Set `VITE_NETWORK` to `testnet` or `mainnet`. The wallet owner can install the adapter with `setChain(createGameChain(provider, address))` after connecting. The adapter resolves chests asynchronously. If settlement is interrupted after the request is confirmed, catch `PendingChestError` and use its `txHash` with `resumeChest(txHash)`.

Ranked results are player-reported. The contract checks account and opponent eligibility, caps the submission rate, accepts each replay hash once, and publishes the replay bytes for independent verification. The match simulation runs off-chain.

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
