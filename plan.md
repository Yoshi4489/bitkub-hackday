# Plan (15 Dec 2026, Asia/Bangkok)

Concept: **Night Market Duel**. Full design in [docs/game-spec.md](docs/game-spec.md), folder layout and owners in [docs/project-structure.md](docs/project-structure.md). Roles: **Yoshi** game system, **Korn** UI/UX, **Frong** graphics and modeling.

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
- [x] Record the "implementation start" decision in docs/decision-log.md (decision 17)

### Yoshi: game system
- [ ] `src/sim/`: PVE and async PVP match logic: 3 lanes, chili, 12 heroes, tower HP, win rule, scripted AI, replay hash, Node tests
- [ ] **Confirmed:** smart contracts (istanbul, OZ 5.0.2): NightMarket and HeroNFT (account, matches, trophies, top 10, chests, defense deck)
- [ ] Testnet deploy, test with MetaMask, then **mainnet deploy** (confirmed) and a real tx hash
- [ ] `src/chain/` helpers: chain config, contract reads and writes, polling no faster than 12 s
- [ ] Chest roll with Durian Entropy (read the kit), fallback Plan B at 15:00
- [ ] Shop contract side: `buyChest(tier)`, `openChest(tier)`, earn rule (decision 19, rules in `src/store/chests.ts`)
- [ ] Auction: `Market.sol`, only if the core is on mainnet by 15:30

### Korn: UI/UX
- [x] Vite + TS + Phaser 3 scaffold and scene shells (branch `korn-ui`)
- [ ] **Vercel deploy (confirmed)** linked to `main`, after `korn-ui` is merged
- [x] Battle scene with touch controls and portrait layout, on a placeholder sim (`src/scenes/sim-placeholder.ts`)
- [ ] Swap the placeholder for Yoshi's `src/sim/` when it lands (one import in `Battle.ts`)
- [x] **Named by Yoshi:** Shop, chest system (earned chests, opening animation), Lobby, against a mock chain (`src/store/chain-stub.ts`)
- [x] Proposed: Team, Create account, Result scenes, PVP opponent picker
- [ ] Swap `chain-stub.ts` for the real `src/chain/` and `wallet.ts` (Yoshi, Frong)
- [ ] Load Frong's sprites in `Boot.ts` as `hero_<id>`
- [ ] Proposed: Auction screen if time allows
- [ ] Pitch script in Hub order, submission form text, rehearsal

### Frong: graphics and modeling
- [ ] Choose the art direction (Brass Hours library or night-market spirits) and update THEME.md
- [ ] **Named by Yoshi:** 12 characters, towers (with damage states), map (4 arena backgrounds and lane layout). 2D sprites, rendered from 3D models if used
- [ ] Proposed: card frames, UI art, chest art
- [ ] **Confirmed:** sound effects and music
- [ ] **Confirmed:** wallet connect in the app (KUB Wallet kit and MetaMask), friendly error 4001. Fallback at 15:00: copy the kit code and pair with Yoshi or Korn
- [ ] **Confirmed, first:** install KUB Wallet and MetaMask, get about 1 KUB and a few USDT, register at developers.kubchain.com, ask organizers the open questions
- [ ] Cover image (16:9), 1 to 3 screenshots, demo video under 3 minutes
