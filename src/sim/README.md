# src/sim and src/game

Pure TypeScript, no Phaser or wallet imports. `npm test` runs the tests, `npm run balance` prints a balance report.

## For scenes (Korn)

```ts
import { startMatch, playCard, update, tick, getState, result, HEROES } from '../sim';
import { startPractice, startRankedPve, startPvp, finishMatch, ResultQueue, loadPvpOpponents } from '../game/modes';
import { getChain } from '../game/chainApi';

const session = startPractice();              // or startRankedPve(deck, trophies) / startPvp(deck, opponent)
// Phaser update(time, delta):
const events = update(session.match, delta);  // fixed 20 ticks/s; events: spawn, hit, heal, tower, die, stun, block, end
const view = getState(session.match);         // player.hand, player.steam, player.steamFrac, enemy.towerHp, units[].lane/.progress/.side
playCard(session.match, heroId, lane, { x, pos });        // { ok } or { ok: false, reason }
const outcome = finishMatch(session, queue);  // once result(session.match) is non-null: result, trophyDelta, submission
await queue.flush(playerChain());             // confirm the queued ranked matches with the connected wallet
```

- `unit.progress` is 0 at the player's tower (bottom) and 1 at the enemy's tower (top).
- Sprites: `hero_<heroId>.png`.
- Practice never touches the chain.

## Rules (tunables at the top of `sim.ts`)

20 ticks/s, 120 s, 2 bridges on a 100 × 100 arena, tower 1,000 HP. Steam starts at 5, max 10, +1 every 1.4 s. Hand of 4 from a deck of 8 (shuffled by the seed). Towers shoot the nearest enemy within 20 for 30 damage every second. Time-out: more tower HP wins, a tie is a loss.

## Replay hash

keccak256 of the canonical JSON `{v, seed, aiLevel, player, deck, opponent, inputs}` (`hash.ts`). `player` is the wallet playing side 0, so a published replay can't be claimed by someone else. `verifyReplay(json, hash, opts)` (`verify.ts`) re-runs a published replay and checks it against the claimed result. `runMatch(config, inputs)` replays a match exactly. Version 7 lets allies use the full width of each bridge and yield on approach. Versions 5 and 6 still use the old routing. Verify earlier replays with their original simulation; side 1 is driven by the scripted AI from the same seed.

## Chain

`src/game/chainApi.ts` holds the `GameChain` interface and its test double. The live app uses the viem adapter through `src/store/player.ts`, which owns the wallet session and confirmed state. The simulation remains independent of Phaser and wallets.
