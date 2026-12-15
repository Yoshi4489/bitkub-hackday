# Instructions for AI coding agents

Read `docs/event-requirements.md`, `docs/project-constraints.md` and `docs/decision-log.md` before changing anything. Official rules live in the first file, and team choices live in the other two. Don't mix them up.

## Current phase
The concept is chosen: **Night Market Duel**. Build from [docs/game-spec.md](docs/game-spec.md). **Do not write application code** until `docs/decision-log.md` records the "implementation start" decision. Other ideas are in `docs/idea-options.md` and are not approved.

## Hard rules (from event requirements, do not break)
- Target **KUB Mainnet**: chain id `96`, RPC `https://rpc.bitkubchain.io` (fallback `https://rpc.kubchain.io`). Testnet `25925` (`https://rpc-testnet.bitkubchain.io`) is for development only.
- Send **legacy (type-0) transactions**, with `gasPrice` read from `eth_gasPrice`. Never use EIP-1559 fields, and never hard-code a gas price.
- Compile Solidity with `evmVersion: "istanbul"`. Use **Hardhat 2** (`hardhat@2`) and pin `@openzeppelin/contracts@5.0.2`. Testnet accepts PUSH0, so a testnet deploy doesn't prove mainnet works.
- Don't poll the RPC faster than every 12 s. Batch reads (Multicall3 `0xcA11bde05977b3631167028862bE2a173976CA11`). Back off on HTTP 403/429.

## KUB Wallet facts
- Every KUB Wallet account is a smart account. Don't use `tx.origin == msg.sender` checks, and don't rely on `ecrecover` or message-signature login (ERC-1271). Design around transactions only.
- Each transaction is an app switch on mobile, so keep one tx per action (save score). Detect KUB Wallet by EIP-6963 `rdns === "com.kubwallet"`. Treat error `4001` as a friendly "cancelled".

## Approved stack
Vite + TypeScript + Phaser 3, viem, Hardhat 2, Vercel. Ask before adding any other dependency, framework or backend.

## Working style
- Keep it small and readable. Prefer one clear file over abstractions.
- Gameplay must work with no wallet connected.
- Make sure the game works on a mobile browser (touch input, portrait-friendly).
- Never commit private keys, seed phrases or `.env` files. Deployer keys stay local.
- Update `docs/decision-log.md` when a decision changes, and `plan.md` when tasks move.
- Small commits on short-lived branches, merged to `main` often. `main` must always build and deploy.
