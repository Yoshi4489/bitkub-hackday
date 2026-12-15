# Project constraints (internal, agreed 15 Dec 2026)

These are team choices, not event rules. Event rules are in [event-requirements.md](event-requirements.md).

## Scope and objective
- One small, polished 2D browser game for **casual players**. A short run (about 1 to 3 minutes) that is fun to replay.
- In scope: a single-player game loop, a no-wallet play mode, an on-chain score save, an on-chain leaderboard view, and an optional reward item mint.
- Out of scope: 3D, heavy engines, multiplayer, accounts or backend servers, Solana, fully on-chain gameplay.

## Time
- Build window: about 11:00 to 17:40 Bangkok time.
- **Code freeze 16:30.** 16:30 to 17:40 is for the mainnet deploy check, the demo video, screenshots and the submission form.
- USDT bonus work starts only if the core loop and score save are done by **about 15:00**.

## Team (3 people, all can code)
| Role | Owns |
| --- | --- |
| Yoshi: Game system | PVE and PVP logic (sim, replay hash), auction. Confirmed: smart contracts and mainnet deploy. Proposed: tests, `chain/` helpers |
| Korn: UI/UX | Shop, chest system, Lobby. Confirmed: Vercel deploy. Proposed: Battle, Team, Create account, Result and Auction screens, mobile layout, pitch script and form text |
| Frong: Graphics and modeling | Characters, towers, map, sound. Confirmed: getting KUB and USDT, Developer Center registration, wallet connect in the app. Proposed: UI art, cover image, screenshots, demo video |

Roles were set by Yoshi on 15 Dec. Ownership of the video, cover and screenshots, the form text and the final submission is still proposed in [project-structure.md](project-structure.md) and awaits Yoshi's confirmation.

## Technology
- Frontend: Vite + TypeScript + Phaser 3, viem.
- Contract: Solidity, Hardhat 2, `evmVersion: "istanbul"`, OpenZeppelin 5.0.2.
- Wallets: KUB Wallet (EIP-6963 / WalletConnect via the official kit) and MetaMask.
- Hosting: Vercel (the team has an account). No other infrastructure.
- AI tools: used for code, art and sound. Record what each did for the submission.

## Budget and infrastructure
- Free tiers only. Real cost is KUB for gas: about 1 KUB covers deploys and demo txs (estimate), plus a few USDT if the bonus is attempted.
- As of 10:52 the team has no KUB Wallet, KUB, USDT or Developer Center account. **Frong sets these up first (confirmed).**

## Devices
- Mobile-first, touch controls, portrait-friendly. Must also work in desktop browsers.

## Blockchain integration
- Gameplay is off-chain. At the end of a run, the player can connect a wallet and send **one transaction** to save their score.
- The leaderboard is read from the contract (batched, polled no faster than every 12 s).
- Optional: claim or mint a reward item (ERC-721) for good runs.
- Must follow the KUB rules in AGENTS.md: legacy txs, istanbul, no signature login, no `tx.origin` checks.

## Deployment and demo
- Vercel production URL from `main`. Contract verified on KUB Scan if time allows.
- Live demo on a phone with a pre-funded, pre-connected wallet, plus a recorded backup video.

## Workflow
- GitHub repo `Yoshi4489/bitkub-hackday`. `main` always deployable. Short feature branches per person, merged often.
- Testing: play-test every merge on a phone. Test the contract on testnet with MetaMask, then mainnet with KUB Wallet.
- Secrets (deployer key) stay in local `.env`, never committed.
