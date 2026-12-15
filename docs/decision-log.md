# Decision log

## Confirmed
| # | Decision | Why | When |
| --- | --- | --- | --- |
| 1 | 2D browser game for casual players | Simple, achievable in one day | 10:52 |
| 2 | Team of 3 with clear ownership. Roles superseded by decision 16. | Parallel work | 10:57 |
| 3 | Vite + TypeScript + Phaser 3, viem, Hardhat 2, Vercel | Light 2D library, typed, fast deploy, matches KUB kits | 10:57 |
| 4 | Mobile-first with touch, also desktop | The Hub requires the playable link to work on mobile | 10:55 |
| 5 | Off-chain play, one tx per run saves score to an on-chain leaderboard; optional reward item | Strong on-chain story (350 pts) with minimal wallet friction | 10:55 |
| 6 | No wallet needed to play; wallet only to save score; player's own wallet signs | Keeps casual players in; real on-chain use | 10:57 |
| 7 | USDT bonus only if core done by ~15:00; skip Solana | Bonus counts only after base criteria; cross-chain is too risky | 10:52 |
| 8 | Live phone demo with pre-funded wallet plus backup video | Pitch guide recommends it | 10:55 |
| 9 | Code freeze 16:30 | Leaves time for deploy, video and form before 17:40 | proposed 10:47, accepted with summary 10:57 |
| 10 | Concept: **Night Market Duel**, a 2D lane card battler (see [game-spec.md](game-spec.md)) | Yoshi chose it from the options in [idea-options.md](idea-options.md) | 13:20 |
| 11 | Modes: PVE (scripted AI, free practice with no wallet) and async PVP (opponent is another player's saved defense deck) | PVP without a realtime server | 13:22 |
| 12 | Onboarding: connect wallet, then create an account by paying a **one-time fee** in KUB or USDT. The account grants the 6 starter heroes. Replaces the earlier Day Pass idea. | Yoshi asked for a deposit-first account. A fee avoids holding player funds | 13:24, wording of "fee" proposed by Claude |
| 13 | Pages: Team setup, Lobby, Shop, Auction (priority: Team and Lobby must, Shop should, Auction stretch) | Yoshi's page list; scope cut for the timeline | 13:26 |
| 14 | Chests are earned by ranked wins, never sold. Shop sells specific heroes at fixed prices. | Avoids loot-box and gambling risk | proposed 13:22 |
| 15 | **No backend for this phase.** Frontend only (Vite + Phaser on Vercel). The contract holds accounts, trophies, chests, defense decks and heroes. PVP is async through on-chain defense decks. | Yoshi's call: keep it simple, nothing to host or secure beyond the static site | 13:33 |
| 16 | Roles: **Yoshi** game system (PVP, PVE, auction), **Korn** UI/UX (Shop, chest system, Lobby), **Frong** graphics and modeling (characters, towers, map). Frong owns art direction, so the Brass Hours art library can become the game's look. Confirmed at 13:42: Vercel deploy Korn; KUB, USDT and Developer Center Frong; wallet connect in the app Frong; smart contracts and mainnet deploy Yoshi; sound Frong. Still proposed: video, cover and screenshots, pitch script and form text, final submission. | Yoshi's assignment | 13:39, refined 13:41 and 13:42 |
| 17 | **Implementation start.** Application code may now be written. First code: `src/sim/` (deterministic battle sim, PVE AI, replay hash) and `src/game/` (practice, ranked PVE, async PVP, market flow against a stub `GameChain` in `src/game/chainApi.ts`). Test runner: `vitest` (dev dependency only). | Yoshi asked Claude to build the sim and game logic | 13:46 |
| 18 | **Result-forgery mitigation, not a fix.** `submitMatches` / `submitResult` now take the canonical replay JSON. The contract checks `keccak256(replay) == replayHash`, lets each hash be claimed once across all wallets, rate-limits results to one per `minMatchSeconds` (30 s default, owner-tunable 0 to 600, no burst for new accounts, bank capped at 20), and emits `ReplayPublished` so anyone can re-run it with `verifyReplay` (`src/sim/verify.ts`). The replay now includes the player wallet (REPLAY_VERSION 2). Results are still self-reported and **not trustless**: a wallet can still claim one fake win per 30 s. Say so in the pitch. | Review of 15 Dec found free, unlimited fake wins | 14:10 |
| 19 | Git rule from Yoshi: work on `features/<name>` branches, commit and push after every task, never one big push at the end. | Yoshi's standing instruction | 14:12 |
| 20 | **No direct hero sales.** Heroes come only from earned chests. Mainnet account fee is **1 KUB or 0.5 USDT**, paid once. Hero shop prices are deployed as 0, so `buyHero` reverts with HeroUnavailable and the Shop page is cut. Chest reserve 1 KUB. This changes decision 14 and the Shop row of the spec. | Yoshi's call | 14:30 |
| 21 | **Paid chests are in, reversing decision 14 and the 'paid random chests' rejection.** The Shop page sells chests at **0.5 KUB or 0.25 USDT** (`buyChest`, max 5 stored); hero shop prices stay 0; the Auction trades heroes between players only. The UI must show the odds (60/28/10/2). Entropy reserve raised to 2 KUB. **Risk:** a paid random reward is a loot box and may carry gambling risk in Thailand. Ask the organizers before the demo. | Yoshi's call, confirmed 14:40 | 14:40 |
| 22 | **Renamed to Brass Hours Duel and re-themed to the Brass Hours art direction** ([THEME.md](../THEME.md)): clockwork city, brass and amber. Energy chili is now **steam**, the stall is the **Clocktower**, the 12 heroes, 4 arenas, scripted decks and bots are renamed (same ids, stats and traits, so replay hashes do not change). Contract `NightMarket` is now `BrassHours`, ABI `brassHoursAbi`, local storage keys `bhd.*`, env `BRASS_HOURS_OWNER`. Earlier rows keep the old names as history. Resolves the open art-direction question. | Yoshi's call | 15:00 |
| 23 | **Map and placement (proposed).** One road leaves each stall and splits into 3 lanes in the middle, then joins again before the rival stall. Pick a card, then tap any spot on your own half (up to depth 45). The hero appears there, walks to the nearest lane and follows it. If an enemy comes within 26 field units, the hero leaves its lane to chase and fight it, then returns. No randomness, so the sim stays deterministic. `PlayerInput` becomes `{ tick, heroId, x, y }` on a 2D field (106 across, 100 long). Replaces two earlier same-day drafts (lane rolled at the fork, then Clash-style straight lanes). | Korn's call: the forked map plus free placement and chasing feels best to play. **Yoshi must confirm** because the sim moves from 1D lanes to 2D positions and the agreed interface changes | 15 Dec, proposed by Korn. Only the UI placeholder sim (`src/scenes/sim-placeholder.ts`) does this; Yoshi's `src/sim/` still uses straight lanes |
| 24 | **Chests in 3 tiers (proposed, conflicts with decision 21).** Market, Festival and Royal Chests, each with its odds shown before buying (Market 70/25/5/0, Festival 35/45/17/3, Royal 0/50/40/10 for Common/Rare/Epic/Legendary). A bought chest is paid and opened in one tx. Earned by ranked wins: the 1st win ever and every 3rd win give a Market Chest, every 10th win a Festival Chest, and each first arrival in a new arena (300, 700, 1,200 trophies) a Royal Chest. At most 5 earned chests are stored. Rules and prices live in `src/store/chests.ts`; prices are placeholders. | Korn's call: a gacha-style shop (Yoshi also named it "chest system (gacha)") with a steady earn rate, about one chest every 3 ranked matches, the first one right away for the demo. **Risk:** a paid random chest is a loot box, with gambling risk in Thailand, and the event rules are unverified. **Ask the organizers before the demo**; fallback is earn-only chests (hide the buy buttons). Yoshi must confirm the contract change | 15 Dec, proposed by Korn. Decision 21 (Yoshi, confirmed) has one chest at 0.5 KUB / 0.25 USDT with odds 60/28/10/2, and that is what the contract does. The UI mock (`src/store/chests.ts`) shows 3 tiers until the team picks one |
| 25 | **Battlefield: football-field arena with real obstacles, lane model kept.** One rectangle, a Clocktower at each end, 3 lanes, halfway line and deployment boxes. Obstacles live in the sim (`src/sim/arena.ts`, replay v3): symmetric boilers on the flanks and a gear barricade in the middle; units sidestep into a free neighbour lane. The AI follows identical rules. This supersedes the free 2D placement in decision 23 (it would break the deterministic lane sim and replay hashes); tap a lane on your half to deploy. | Yoshi, 15 Dec |
| 26 | **Custom battle decks (Yoshi, 15 Dec).** Up to 5 named decks of 8 heroes, rename, edit and delete, saved in localStorage per wallet; Rush and Fortress are optional starter templates; Lobby picks the deck for a match. The brief said Attack/Defense decks, but the game has no such hero types: the choices were Battle deck only (the on-chain defense deck is unchanged), existing validation (8 heroes, owned, duplicates allowed), and no sim or contract changes. A requested '4 heroes per deck' was clarified to mean the hand of 4 from a deck of 8. | Yoshi, 15 Dec |
| 27 | **Auction built: timed English auctions for heroes** (reversing the 'stretch' status of decision 13). `Market.sol` gains `createAuction`, `bid`, `settle`, `cancelAuction`: KUB only, 5 minutes to 7 days, each bid at least 5% above the last, a bid in the last 2 minutes extends the end by 2 minutes, outbid bids are refunded by `withdraw` (pull payment, no pushes to smart accounts), 5% fee to the treasury on a sale. The hero is escrowed, and no bids means the hero returns to the seller. Auctions need a manual Settle press (anyone can). The Auction page is auctions only (no fixed-price screen). Mainnet is not deployed yet, so the Market change needs no migration, but the **testnet Market is the old one** and must be redeployed before the real adapter can use auctions. | Yoshi, 15 Dec |
| 28 | **Auction runs on the real chain adapter; the mock market is gone from the app** (Yoshi, 15 Dec). The Auction screen reads the connected wallet's `Market.sol` data (end times from the chain clock, bids, balances) and sends every action through `marketAction`, which allows one wallet action at a time, waits for each transaction, then refreshes your heroes. `MockChain` stays for unit tests only. Browsing needs a connected wallet. The new Market is deployed with `contracts/scripts/deploy-market.cjs` (dry run by default; `CONFIRM_DEPLOY=1` to send), reusing the existing game and HeroNFT. The old testnet Market held nothing, so nothing is migrated. **Not production-ready until `scripts/e2e-auction.ts` passes against the deployed testnet Market.** | Yoshi, 15 Dec |

## Rejected
| Option | Why |
| --- | --- |
| Solana cross-chain bonus | Too much risk for one day |
| Heavy engines, 3D, multiplayer | Unnecessary complexity |
| Fully on-chain gameplay | Too many wallet pop-ups on mobile |
| Server relayer sending txs for players | Judges may see it as less on-chain; adds a backend |
| Plain Canvas with no library | Would need hand-written scenes and collision |
| Battle royale with pay-per-kill payouts | Real-money wager risk and needs realtime multiplayer |
| Refundable deposit held by the contract | Custody of player funds, extra attack surface and legal risk |
| ~~Paid random chests~~ | Reversed by decision 21 |
| Real-time PVP in the MVP | Needs a relay server, matchmaking and sync (2 to 3 extra hours) |
| Vercel serverless battle verifier (re-runs a replay and signs the result) | Deferred, not rejected forever. It is a backend, so it is out for this phase. Results stay trust-based with a public replay hash. Could be added later to stop score cheating. |
| Spin Siege, Ghost Royale, Fort Siege, Dive or Bank, Durian Drop and others | Not chosen. Kept in [idea-options.md](idea-options.md) |

## Open questions
| Question | Owner |
| --- | --- |
| Art direction: Thai night-market spirits (spec) or the Brass Hours art library added in `Art/` and `THEME.md` | Team |
| Account fee amount in KUB and USDT | Team |
| Real Entropy call for chest rolls (read the Durian Entropy kit) | Yoshi |
| Is a paid-entry game allowed? | Ask organizers |
| Are paid random chests (loot boxes) allowed, with odds shown? Needed for decision 21 | Ask organizers |
| Confirm proposed owners in [project-structure.md](project-structure.md): cover, screenshots and video, form text, final submission | Yoshi |
| Getting KUB, KUB Wallet, USDT, Developer Center account | Frong, urgent (confirmed) |
| Is code written before the event allowed? | Ask organizers |
| Pitch length and Q&A format | Ask organizers |
| How the +500 booster fits under the 1,500 cap | Ask organizers |
| Must the player's own wallet send the game tx? | Ask a mentor |
