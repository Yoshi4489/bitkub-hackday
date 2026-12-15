# Plan (15 Dec 2026, Asia/Bangkok)

Concept: **Brass Hours Duel**. Full design in [docs/game-spec.md](docs/game-spec.md), folder layout and owners in [docs/project-structure.md](docs/project-structure.md). Roles: **Yoshi** game system, **Korn** UI/UX, **Frong** graphics and modeling.

## Milestones
| Time | Milestone | Done when |
| --- | --- | --- |
| 13:30 | Build starts | Implementation start recorded in the decision log |
| 14:15 | Skeletons up | Vite and Phaser app on Vercel, contracts compile, sim has a Node test |
| 15:00 | Core playable, go or no-go | A full PVE match in the browser, testnet contract with create account and submit matches |
| 15:30 | Mainnet live | Contracts on KUB Mainnet, one real game tx hash |
| 16:30 | **Code freeze** | Only bug fixes after this |
| 17:20 | Submission filled | Video, screenshots, cover, links, tx hash |
| 17:40 | Submissions close | |
| 18:00 | Pitch ready | Rehearsed once with a timer |

## Tasks
### Now (all)
- [ ] Yoshi confirms the still-proposed owners in docs/project-structure.md (video, cover, form text, final submission)
- [x] Record the "implementation start" decision in docs/decision-log.md (entry 17)

### Yoshi: game system
- [x] 15 Dec 14:10 release blockers: Vite entry so `npm run build` works, contract rate limit and published replays, ResultQueue rewrite (per wallet, batches of 20, one flush at a time, bad results set aside), ranked deck ownership check (`checkRankedDeck`), regression tests (53 vitest, 12 hardhat)
- [x] 15 Dec 14:20 testnet smoke test passed on KUB Testnet (25925): create account, run sim match, submit replay, trophies 0 to 30, chest +1, top ten updated, replay verified off-chain (about 124k gas per result)
- [ ] Scenes must call `checkRankedDeck` before ranked matches and `startRankedPve(..., player)` / `startPvp(..., player)` with the wallet address, and use `ResultQueue.forWallet(address)`
- [ ] Replace the placeholder `src/main.ts` with the real scenes (Korn)
- [ ] `src/sim/`: PVE and async PVP match logic: 3 lanes, steam, 12 heroes, tower HP, win rule, scripted AI, replay hash, Node tests
- [ ] **Confirmed:** smart contracts (istanbul, OZ 5.0.2): BrassHours and HeroNFT (account, matches, trophies, top 10, chests, defense deck)
- [ ] Testnet deploy, test with MetaMask, then **mainnet deploy** (confirmed) and a real tx hash
- [ ] `src/chain/` helpers: chain config, contract reads and writes, polling no faster than 12 s
- [ ] Chest roll with Durian Entropy (read the kit), fallback Plan B at 15:00
- [x] Shop contract side: `buyChest` (0.5 KUB / 0.25 USDT), hero prices 0 (decisions 20, 21); Shop page sells chests
- [x] Auction: `Market.sol` timed auctions (create, bid, settle, cancel), mock-backed Auction screen with browse, bid, sell, settle and withdraw (features/auction). Open: redeploy the testnet Market and wire the real adapter into the scene

### Korn: UI/UX
- [x] Vite + TS + Phaser 3 scaffold and scene shells (branch `korn-ui`)
- [ ] **Vercel deploy (confirmed)** linked to `main`
- [x] Battle scene with touch controls and portrait layout, on a placeholder sim (`src/scenes/sim-placeholder.ts`)
- [x] **Named by Yoshi:** Shop (sells chests, shows odds), chest opening animation, Lobby, against a mock chain (`src/store/chain-stub.ts`)
- [x] Proposed: Team, Create account, Result scenes, PVP opponent picker
- [ ] Agree decisions 23 (map and placement) and 24 (chest tiers) with Yoshi
- [ ] Wire scenes to `src/sim/` and `src/game/` + `src/chain/`, then delete `sim-placeholder.ts` and `chain-stub.ts`
- [ ] Rename UI text to Brass Hours Duel terms (steam, Clocktower, hero names) per decision 22
- [ ] Load Frong's sprites in `Boot.ts` as `hero_<id>`
- [ ] Pitch script in Hub order, submission form text, rehearsal

### Frong: graphics and modeling
- [x] Art direction chosen: Brass Hours (decision 22). THEME.md is the guide
- [ ] **Named by Yoshi:** 12 characters, towers (with damage states), map (4 arena backgrounds and lane layout). 2D sprites, rendered from 3D models if used
- [ ] Proposed: card frames, UI art, chest art
- [ ] **Confirmed:** sound effects and music
- [ ] **Confirmed:** wallet connect in the app (KUB Wallet kit and MetaMask), friendly error 4001. Fallback at 15:00: copy the kit code and pair with Yoshi or Korn
- [ ] **Confirmed, first:** install KUB Wallet and MetaMask, get about 1 KUB and a few USDT, register at developers.kubchain.com, ask organizers the open questions
- [ ] Cover image (16:9), 1 to 3 screenshots, demo video under 3 minutes

- [x] Battlefield: loading screen, football-field arena, sim obstacles (replay v3), battle HUD, result screen with stats (features/battlefield)
- [x] Custom decks: up to 5 saved battle decks with rename/edit/delete, Rush and Fortress templates, deck picker in Lobby, validation and tests (features/custom-decks)
