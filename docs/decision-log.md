# Decision log

## Confirmed
| # | Decision | Why | When |
| --- | --- | --- | --- |
| 1 | 2D browser game for casual players | Simple, achievable in one day | 10:52 |
| 2 | Team of 3, roles A gameplay / B on-chain / C product and delivery | Parallel work with clear ownership | 10:57 |
| 3 | Vite + TypeScript + Phaser 3, viem, Hardhat 2, Vercel | Light 2D library, typed, fast deploy, matches KUB kits | 10:57 |
| 4 | Mobile-first with touch, also desktop | The Hub requires the playable link to work on mobile | 10:55 |
| 5 | Off-chain play, one tx per run saves score to an on-chain leaderboard; optional reward item | Strong on-chain story (350 pts) with minimal wallet friction | 10:55 |
| 6 | No wallet needed to play; wallet only to save score; player's own wallet signs | Keeps casual players in; real on-chain use | 10:57 |
| 7 | USDT bonus only if core done by ~15:00; skip Solana | Bonus counts only after base criteria; cross-chain is too risky | 10:52 |
| 8 | Live phone demo with pre-funded wallet plus backup video | Pitch guide recommends it | 10:55 |
| 9 | Code freeze 16:30 | Leaves time for deploy, video and form before 17:40 | proposed 10:47, accepted with summary 10:57 |

## Rejected
| Option | Why |
| --- | --- |
| Solana cross-chain bonus | Too much risk for one day |
| Heavy engines, 3D, multiplayer | Unnecessary complexity |
| Fully on-chain gameplay | Too many wallet pop-ups on mobile |
| Server relayer sending txs for players | Judges may see it as less on-chain; adds a backend |
| Plain Canvas with no library | Would need hand-written scenes and collision |

## Open questions
| Question | Owner |
| --- | --- |
| Game concept | Team, next step (brainstorm) |
| Names for Persons A, B, C | Team |
| Getting KUB, KUB Wallet, USDT, Developer Center account | Person C, urgent |
| Is code written before the event allowed? | Ask organizers |
| Pitch length and Q&A format | Ask organizers |
| How the +500 booster fits under the 1,500 cap | Ask organizers |
| Must the player's own wallet send the game tx? | Ask a mentor |
| Implementation start | Team approval after concept |
