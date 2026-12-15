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
| 14 | ~~Chests are earned by ranked wins, never sold. Shop sells specific heroes at fixed prices.~~ Replaced by decision 19. | Avoids loot-box and gambling risk | proposed 13:22 |
| 15 | **No backend for this phase.** Frontend only (Vite + Phaser on Vercel). The contract holds accounts, trophies, chests, defense decks and heroes. PVP is async through on-chain defense decks. | Yoshi's call: keep it simple, nothing to host or secure beyond the static site | 13:33 |
| 16 | Roles: **Yoshi** game system (PVP, PVE, auction), **Korn** UI/UX (Shop, chest system, Lobby), **Frong** graphics and modeling (characters, towers, map). Frong owns art direction, so the Brass Hours art library can become the game's look. Confirmed at 13:42: Vercel deploy Korn; KUB, USDT and Developer Center Frong; wallet connect in the app Frong; smart contracts and mainnet deploy Yoshi; sound Frong. Still proposed: video, cover and screenshots, pitch script and form text, final submission. | Yoshi's assignment | 13:39, refined 13:41 and 13:42 |
| 17 | **Implementation start.** Application code may now be written. Korn starts with the Vite + Phaser scaffold, scene shells and a Battle scene on a placeholder sim (branch `korn-ui`). | Concept and roles are set, and the 13:30 build milestone is due | 15 Dec, confirmed in Korn's session |
| 18 | **Map and placement.** One road leaves each stall and splits into 3 lanes in the middle, then joins again before the rival stall. Pick a card, then tap any spot on your own half (up to depth 45). The hero appears there, walks to the nearest lane and follows it. If an enemy comes within 26 field units, the hero leaves its lane to chase and fight it, then returns. No randomness, so the sim stays deterministic. `PlayerInput` becomes `{ tick, heroId, x, y }` on a 2D field (106 across, 100 long). Replaces two earlier same-day drafts (lane rolled at the fork, then Clash-style straight lanes). | Korn's call: the forked map plus free placement and chasing feels best to play. **Yoshi must confirm** because the sim moves from 1D lanes to 2D positions and the agreed interface changes | 15 Dec, proposed by Korn |
| 19 | **Chests in 3 tiers, sold in the Shop and earned by play. No direct hero sales.** Market, Festival and Royal Chests, each with its odds shown before buying (Market 70/25/5/0, Festival 35/45/17/3, Royal 0/50/40/10 for Common/Rare/Epic/Legendary). A bought chest is paid and opened in one tx. Earned by ranked wins: the 1st win ever and every 3rd win give a Market Chest, every 10th win a Festival Chest, and each first arrival in a new arena (300, 700, 1,200 trophies) a Royal Chest. At most 5 earned chests are stored. Rules and prices live in `src/store/chests.ts`; prices are placeholders. Replaces decision 14 and reverses the rejected "paid random chests". | Korn's call: a gacha-style shop (Yoshi also named it "chest system (gacha)") with a steady earn rate, about one chest every 3 ranked matches, the first one right away for the demo. **Risk:** a paid random chest is a loot box, with gambling risk in Thailand, and the event rules are unverified. **Ask the organizers before the demo**; fallback is earn-only chests (hide the buy buttons). Yoshi must confirm the contract change | 15 Dec, proposed by Korn |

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
| Paid random chests | Loot-box and gambling risk, rules unverified. **Reversed by decision 19**, pending the organizers' answer |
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
| Are paid random chests (loot boxes) allowed, with odds shown? Needed for decision 19 | Ask organizers |
| Confirm proposed owners in [project-structure.md](project-structure.md): cover, screenshots and video, form text, final submission | Yoshi |
| Getting KUB, KUB Wallet, USDT, Developer Center account | Frong, urgent (confirmed) |
| Is code written before the event allowed? | Ask organizers |
| Pitch length and Q&A format | Ask organizers |
| How the +500 booster fits under the 1,500 cap | Ask organizers |
| Must the player's own wallet send the game tx? | Ask a mentor |
