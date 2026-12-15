# Bitkub Hackday: AI Arcade entry

A lightweight 2D browser game for casual players. You play off-chain, then save your score to an on-chain leaderboard on **KUB Mainnet**. Built in one day with AI for the AI Arcade hackathon (15 Dec 2026, Bangkok).

> Status: building. The game is **Brass Hours Duel**, a 2D lane card battler in a clockwork brass-and-amber city (see [THEME.md](THEME.md)), with PVE and async PVP, accounts, ranked ladder, chests, a chest shop and an auction. The sim, game logic and contracts exist. The Phaser scenes run on a placeholder sim and mock chain, and wiring them to `src/sim/` and `src/chain/` is next. Run `npm install`, then `npm run dev`.
>
> Read [docs/game-spec.md](docs/game-spec.md) for the full design, and [docs/idea-options.md](docs/idea-options.md) for the other ideas we discussed.

## Objectives
- Ship a playable, polished game that works on mobile and desktop before **17:40** (Asia/Bangkok).
- Score well on the judging criteria. The most weight is on meaningful KUB on-chain use (see [docs/event-requirements.md](docs/event-requirements.md)).
- Keep scope small: no heavy engine, no 3D, no multiplayer, no backend unless justified.

## Direction (approved)
- Vite + TypeScript + Phaser 3, deployed on Vercel.
- Anyone can play without a wallet. Connecting KUB Wallet or MetaMask is only needed to save a score on-chain. Optional reward item mint.
- Solidity contract built with Hardhat 2 (evmVersion `istanbul`, OpenZeppelin 5.0.2), tested on KUB testnet, deployed to KUB Mainnet (chain id 96).
- USDT bonus only if the core game is done by about 15:00. Solana is out of scope.

## Docs
| File | What it holds |
| --- | --- |
| [docs/game-spec.md](docs/game-spec.md) | Brass Hours Duel: rules, heroes, accounts, pages, contracts, build plan |
| [docs/idea-options.md](docs/idea-options.md) | Ideas we considered and why |
| [docs/project-structure.md](docs/project-structure.md) | Folder layout, ownership and interfaces |
| [docs/event-requirements.md](docs/event-requirements.md) | Official hackathon rules, confirmed vs unverified |
| [docs/project-constraints.md](docs/project-constraints.md) | Our agreed internal constraints and scope |
| [docs/decision-log.md](docs/decision-log.md) | Decisions, rejected options, open questions |
| [plan.md](plan.md) | Roadmap, milestones, task split |
| [AGENTS.md](AGENTS.md) | Rules for AI coding agents |

## Team
Three people: **Yoshi** (game system), **Korn** (UI/UX), **Frong** (graphics and modeling). Who owns what is in [docs/project-structure.md](docs/project-structure.md).
