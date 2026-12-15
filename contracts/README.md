# Night Market Duel contracts

Run these commands from `contracts/`.

```sh
npm ci
npm test
npm run export:abi
npm run typecheck:chain
```

## Deploy

Run `npm run deploy:testnet` with a funded testnet signer. Set `DEPLOYER_PRIVATE_KEY` in the local process environment, or store it in the ignored `.env.testnet.local` file for testnet. Set `NIGHT_MARKET_OWNER` to hand ownership to another wallet after setup. The script verifies the chain ID, reads the gas price for each legacy transaction, resumes from the ignored `.deployments/` journal, and exports confirmed addresses to `src/chain/deployments.json`.

Testnet uses the test token and entropy stand-in. Use `TestnetUSDT.mint(address, amount)` to fund a test account in six-decimal units. Reveal a test chest after its target block with `TestnetEntropy.reveal(id)`.

For `npm run deploy:mainnet`, provide the mainnet signer and set all seven pricing and reserve variables explicitly.

| Variable | Units |
| --- | --- |
| `ACCOUNT_KUB_WEI` | KUB wei |
| `ACCOUNT_USDT_UNITS` | USDT base units, six decimals |
| `RARE_KUB_WEI` | KUB wei |
| `RARE_USDT_UNITS` | USDT base units, six decimals |
| `EPIC_KUB_WEI` | KUB wei |
| `EPIC_USDT_UNITS` | USDT base units, six decimals |
| `ENTROPY_RESERVE_WEI` | KUB wei set aside for opening earned chests |

Mainnet uses the canonical KUB USDT and Durian Entropy contracts. The game sponsors entropy through `fundEntropy()`. Withdrawable KUB revenue and the chest reserve have separate balances. A request expired at the oracle settles as hero 0.

## Integrate

Set `VITE_NETWORK` to `testnet` or `mainnet`. The wallet owner can install the adapter with `setChain(createGameChain(provider, address))` after connecting. The adapter resolves chests asynchronously. If settlement is interrupted after the request is confirmed, catch `PendingChestError` and use its `txHash` with `resumeChest(txHash)`.

Ranked results are player-reported. The contract checks account and opponent eligibility, caps the submission rate, accepts each replay hash once, and publishes the replay bytes for independent verification. The match simulation runs off-chain.
