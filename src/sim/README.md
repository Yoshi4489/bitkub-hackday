# src/sim and src/game

Pure TypeScript, no Phaser or wallet imports. `npm test` runs the tests, `npm run balance` prints a balance report.

## For scenes (Korn)

```ts
import { startMatch, playCard, update, tick, getState, result, HEROES } from '../sim';
import { startPractice, startRankedPve, startPvp, finishMatch, ResultQueue, loadPvpOpponents } from '../game/modes';
import { getChain } from '../game/chainApi';

const session = startPractice();              // or startRankedPve(deck, trophies) / startPvp(deck, opponent)
// Phaser update(time, delta):
const events = update(session.match, delta);  // fixed 20 ticks/s; events: spawn, hit, heal, stall, die, stun, block, end
const view = getState(session.match);         // player.hand, player.chili, player.chiliFrac, enemy.stallHp, units[].lane/.progress/.side
playCard(session.match, heroId, lane);        // { ok } or { ok: false, reason }
const outcome = finishMatch(session, queue);  // once result(session.match) is non-null: result, trophyDelta, submission
await queue.flush(getChain());                // one submitMatches tx for all unsaved ranked results
```

- `unit.progress` is 0 at the player's stall (bottom) and 1 at the enemy's stall (top).
- Sprites: `hero_<heroId>.png`.
- Practice never touches the chain.

## Rules (tunables at the top of `sim.ts`)

20 ticks/s, 120 s, 3 lanes of length 100, stall 1,000 HP. Chili starts at 5, max 10, +1 every 1.4 s. Hand of 4 from a deck of 8 (shuffled by the seed). Stalls shoot the nearest enemy within 20 for 30 damage every second. Time-out: more stall HP wins, a tie is a loss.

## Replay hash

keccak256 of the canonical JSON `{v, seed, aiLevel, player, deck, opponent, inputs}` (`hash.ts`). `player` is the wallet playing side 0, so a published replay can't be claimed by someone else. `verifyReplay(json, hash, opts)` (`verify.ts`) re-runs a published replay and checks it against the claimed result. `runMatch(config, inputs)` replays a match exactly; side 1 is driven by the scripted AI from the same seed.

## Chain

`src/game/chainApi.ts` holds the `GameChain` interface and `MockChain`. When `src/chain/` is ready, implement `GameChain` there and call `setChain(realChain)` at startup. Nothing else changes.
