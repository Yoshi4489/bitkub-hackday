# Plan (15 Dec 2026, Asia/Bangkok)

## Milestones
| Time | Milestone | Done when |
| --- | --- | --- |
| 11:15 | Foundation docs approved | These files are in the repo |
| 11:45 | Game concept approved | Concept recorded in decision-log |
| 12:30 | Skeletons up | Vite+Phaser app deploys to Vercel; contract compiles; wallet and KUB acquired |
| 14:00 | Core loop playable | A full run on a phone with a score; contract on testnet |
| 15:00 | Score save works end to end | Testnet tx from the game, leaderboard shows it. **Go/no-go for USDT bonus** |
| 16:00 | Mainnet live | Contract on KUB Mainnet, a real game tx hash, polish pass |
| 16:30 | **Code freeze** | Only bug fixes after this |
| 17:20 | Submission filled | Video, screenshots, cover, links, tx hash |
| 17:40 | Submissions close | |
| 18:00 | Pitch ready | Rehearsed once with a timer |

## Tasks
### Now (all)
- [ ] Approve these docs and choose the game concept
- [ ] Fill in names for A, B, C

### Person A: Gameplay
- [ ] Vite + TS + Phaser 3 scaffold with title, game and game-over scenes
- [ ] Core mechanic and touch and keyboard controls
- [ ] Score, difficulty curve, restart
- [ ] AI-generated sprites, sound and music
- [ ] Polish: juice, particles, screen shake

### Person B: On-chain
- [ ] Hardhat 2 project (istanbul, OZ 5.0.2), leaderboard contract (submitScore, top N)
- [ ] Deploy to testnet, test with MetaMask
- [ ] Wallet connect (KUB Wallet kit + MetaMask), legacy tx with chain gasPrice
- [ ] "Save score" button on game-over, leaderboard read (batched, 12 s poll)
- [ ] Deploy to mainnet, record contract address and tx hash
- [ ] Optional: reward item (ERC-721), then USDT feature if go at 15:00

### Person C: Product and delivery
- [ ] **First:** install KUB Wallet and MetaMask, get about 1 KUB (+ a few USDT), register at developers.kubchain.com
- [ ] Ask organizers the open questions in decision-log
- [ ] Vercel project linked to `main`
- [ ] Menus, wallet onboarding copy, mobile layout and testing
- [ ] Cover image (16:9), 1 to 3 screenshots, demo video under 3 min
- [ ] Submission form text: pitch, about, what's on-chain, AI tools used
- [ ] Pitch script in Hub order; backup video; hotspot
