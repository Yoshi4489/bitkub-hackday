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
- [x] Ranked scenes check deck ownership, bind canonical replays to the playing wallet, and save confirmed results with its `ResultQueue`.
- [x] Phaser entry point starts the real scenes.
- [ ] `src/sim/`: PVE and async PVP match logic: 2 bridge routes with free deployment, steam, 12 heroes, tower HP, win rule, scripted AI, replay hash, Node tests
- [ ] **Confirmed:** smart contracts (istanbul, OZ 5.0.2): BrassHours and HeroNFT (account, matches, trophies, top 10, chests, defense deck)
- [ ] Testnet deploy, test with MetaMask, then **mainnet deploy** (confirmed) and a real tx hash
- [ ] `src/chain/` helpers: chain config, contract reads and writes, polling no faster than 12 s
- [ ] Chest roll with Durian Entropy (read the kit), fallback Plan B at 15:00
- [x] Shop contract side: `buyChest` (0.5 KUB / 0.25 USDT), hero prices 0 (decisions 20, 21); Shop page sells chests
- [x] Auction contract: `Market.sol` timed auctions (create, bid, settle, cancel), 25 Hardhat tests including a full lifecycle (win, chest, hero NFT, auction, outbid, anti-snipe, settle, withdraw)

### Korn: UI/UX
- [x] Vite + TS + Phaser 3 scaffold and scene shells (branch `korn-ui`)
- [ ] **Vercel deploy (confirmed)** linked to `main`
- [x] Battle scene runs the deterministic lane sim, with bridge navigation, with touch controls and a portrait layout.
- [x] Fix stacked heroes blocking the bridge entrance. Test both crossings from both sides and check ally spacing and water boundaries.
- [x] Shop reads the single chest balance, cap and prices on-chain. A saved ranked win earns a chest when there is room. Open resumes a submitted request until settlement, reveals the actual hero NFT, and refreshes Team inventory.
- [x] Redesign the Shop with a layered 2D clockwork chest, ticking lock, animated lid and four rarity odds. Checked the mobile Shop and ran the opening animation separately in desktop Chromium.
- [x] Match the Shop and reward reveal to THEME.md with cast iron, brass, ivory and amber. Verified the Shop at 360 × 640 and the isolated reveal callback on desktop.
- [x] Browser smoke on KUB Testnet from a ranked PVE win through a confirmed chest mint and defense deck save. Verified the count changed 0 → 1 → 0 and a rejected prompt and repeated tap produced no duplicate open.
- [x] Proposed: Team, Create account, Result scenes, PVP opponent picker
- [ ] Agree decisions 23 (map and placement) and 24 (chest tiers) with Yoshi
- [x] Wire scenes to `src/sim/`, `src/game/`, and `src/chain/`. Remove the placeholder sim, mock chest store, and placeholder prices.
- [x] Show Brass Hours hero names and game terminology (steam and Clocktower).
- [x] Load the 12 hero sprites, Clocktower, and arena art from `public/assets/`.
- [x] Auction screen on the real adapter (branch `features/auction-live`), merged with custom decks and chest rewards, `deploy-market.cjs` (dry run verified on testnet, rehearsal verified locally)
- [ ] **Needs approval:** deploy the new Market to KUB Testnet (`CONFIRM_DEPLOY=1 npx hardhat run scripts/deploy-market.cjs --network kubTestnet` in `contracts/`), then run `npx vite-node scripts/e2e-auction.ts` and record the result
- [ ] Pitch script in Hub order, submission form text, rehearsal

### Frong: graphics and modeling
- [x] Put the four reviewed Blender heroes and matching portraits in battle. Add charge meters, automatic ultimates and skippable 3D close-ups for all 12 live heroes.
- [x] Trigger each close-up on full charge, including tower hits and killing blows. Keep a static version for reduced motion.
- [x] Art direction chosen: Brass Hours (decision 22). THEME.md is the guide
- [ ] **Named by Yoshi:** 12 characters, towers (with damage states), map (4 arena backgrounds and lane layout). 2D sprites, rendered from 3D models if used
- [ ] Proposed: card frames, UI art, chest art
- [ ] **Confirmed:** sound effects and music
- [x] Injected wallet connection and network switching via EIP-6963/EIP-1193, with handling for cancellation and account/disconnect events.
- [x] Handle late wallet discovery and provide a MetaMask app link, desktop QR handoff and retry when no wallet is detected.
- [x] Stop on authorization failures and offer separate account permission review. Cover blocked KUB payments and USDT approvals with simulated providers.
- [ ] Verify injected MetaMask on a physical phone and finish remote WalletConnect handoff for mobile browsers without an injected provider.
- [ ] **Confirmed, first:** install KUB Wallet and MetaMask, get about 1 KUB and a few USDT, register at developers.kubchain.com, ask organizers the open questions
- [ ] Cover image (16:9), 1 to 3 screenshots, demo video under 3 minutes

- [x] 3D arena, animated heroes, tower damage states, camera controls and 2D fallback
- [x] Bridge navigation, unit spacing and replay v5 (decisions 29–30)
- [x] Use the team Lobby, Team, Shop, Auction and Result UI with the 3D battle.
- [x] Custom decks: up to 5 saved battle decks with rename/edit/delete, Rush and Fortress templates, deck picker in Lobby, validation and tests (features/custom-decks)
- [ ] **Needs Frong or Yoshi:** create a Reown project id (cloud.reown.com), allow the Vercel domain, set `VITE_WALLETCONNECT_PROJECT_ID` in Vercel, then test the KUB Wallet QR and deep link on mainnet (code done, branch `features/walletconnect`)
