# Project structure

Layout for Brass Hours Duel, matched to [game-spec.md](game-spec.md). This is a plan, not scaffolding: no application code is written until the decision log records "implementation start". Owners: **Yoshi** game system, **Korn** UI/UX, **Frong** graphics and modeling. The table below shows which owners are confirmed and which are still proposed and need Yoshi's confirmation.

## Folder tree

```text
bitkub-hackday/
  README.md                 overview and doc index
  AGENTS.md                 rules for AI coding agents
  plan.md                   roadmap and tasks
  THEME.md                  art guide (Brass Hours), art direction still open
  docs/                     event rules, constraints, decisions, spec, ideas, this file
  Art/                      source art library (Blender, previews). Not shipped to the browser
  public/                   files served as-is
    assets/
      heroes/               12 hero sprites (png or webp), one per hero id
      ui/                   buttons, frames, icons, chest art
      arenas/               4 arena backgrounds
      audio/                music and sound effects (ogg or mp3)
  src/
    main.ts                 Phaser game config and scene list
    sim/                    pure TypeScript, no Phaser, no wallet. Runs in Node tests          (Yoshi)
      types.ts              Hero, Unit, Lane, MatchState, PlayerInput, MatchResult
      heroes.ts             the 12 heroes, data only
      decks.ts              scripted opponent decks by arena, plus bot decks for PVP lists
      sim.ts                step(state), runMatch(deck, opponent, inputs) -> MatchResult
      ai.ts                 scripted opponent logic (also plays saved PVP decks)
      hash.ts               canonical JSON and keccak256 replay hash
      sim.test.ts           determinism and win-rule tests
    scenes/                 Phaser scenes                                                       (Korn)
      Boot.ts               preload assets
      Lobby.ts              rank, Practice, Ranked PVE, Ranked PVP, top 10 (chests are in Shop)
      Team.ts               collection, 8-slot battle deck, defense deck
      Battle.ts             the match: lanes, hand, steam bar, unit rendering          (Korn)
      Result.ts             win or loss, trophies, save to chain
      CreateAccount.ts      fee, starter heroes, pay in KUB or USDT
      Shop.ts               chests: buy, open earned chests, reveal animation            (should)
      Opponents.ts          async PVP opponent picker
      sim-placeholder.ts    TEMPORARY UI sim (decision 23 map); swap for src/sim/ when wiring
      Auction.ts            fixed-price player market                                   (stretch)
    ui/                     reusable pieces: Card, Button, SteamBar, TabBar, Toast, Modal
    chain/                                                                              (Yoshi; wallet.ts Frong)
      kub.ts                chain 96 and testnet 25925 definitions, legacy gas helper
      wallet.ts             EIP-6963 and WalletConnect connect, account state, error 4001
      contracts.ts          ABIs, addresses per network, typed read and write helpers
      state.ts              cached account, trophies, chests, heroes (poll no faster than 12 s)
    store/                  small client state shared by scenes (selected deck, session)
      chain-stub.ts         TEMPORARY mock of the chain object; swap for src/game/ + src/chain/
      chests.ts             chest tiers, odds, earn rule shown by the UI (decision 24, proposed)
    config.ts               network choice, fee display, feature flags (shop, auction)
  contracts/                                                                            (Yoshi)
    BrassHours.sol         account, ranked results, trophies, top 10, chests, buyHero
    HeroNFT.sol             ERC-721 Enumerable, heroType per token, only BrassHours mints
    Market.sol              fixed-price player market, pull payments (stretch)
    mocks/                  test-only helpers
  test/                     Hardhat tests for the contracts                              (Yoshi)
  scripts/                  deploy.ts, setPrices.ts, verify.ts                           (Yoshi)
  hardhat.config.ts         Hardhat 2, solidity 0.8.20+, evmVersion "istanbul", both networks
  vite.config.ts
  tsconfig.json
  package.json
  .env.example              variable names only, no values
  .gitignore                node_modules, dist, .env, artifacts, cache
  vercel.json               optional, only if routing needs it
```

## Who owns what

| Work | Owner | Status |
| --- | --- | --- |
| PVE and async PVP match logic (`src/sim/`, replay hash), auction (`Market.sol`) | Yoshi (game system) | Named by Yoshi |
| Smart contracts, tests, deploy scripts, mainnet deploy | Yoshi | **Confirmed** |
| Shop, chest system (gacha), Lobby | Korn (UI/UX) | Named by Yoshi |
| Vercel deploy | Korn | **Confirmed** |
| Characters, towers, map (modeling), sound | Frong (graphics) | **Confirmed** |
| Getting KUB and USDT, Developer Center registration | Frong | **Confirmed** |
| Wallet connect in the app (`src/chain/wallet.ts`) | Frong | **Confirmed** |
| `chain/` helpers for contract reads and writes | Yoshi | **Proposed**, needs confirmation |
| Battle, Team, Create account and Result scenes, Auction screen, mobile layout | Korn | **Proposed**, needs confirmation |
| Card frames, UI art, chest art | Frong | **Proposed** |
| Cover image, screenshots, demo video | Frong | **Proposed** |
| Pitch script, submission form text, rehearsal | Korn | **Proposed** |
| Final submission and the mainnet game transaction hash | Yoshi | **Proposed** |

**Notes on the named items**

- **Gacha:** the spec's chests are *earned* by ranked wins and never sold. A paid random gacha is a loot box with gambling risk in Thailand, so the chest system stays earn-only unless the team decides otherwise after asking the organizers.
- **Modeling:** the game is 2D. 3D models (such as the Blender library in `Art/`) are fine as a source, but they must be rendered to 2D sprites and background images before they go in `public/assets/`.
- **Towers and map:** each side has a tower at the end of the three lanes (the Clocktower in the spec), and the map is the arena background and lane layout. Frong provides tower sprites with a few damage states and 4 arena maps.
- **Wallet connect is code, and Frong's list is long** (art, sound, funding, registration, wallet). If wallet connect is not working by 15:00, fall back to the copy-paste code in the KUB Wallet kit and ask Yoshi or Korn to pair for 30 minutes.

## Boundaries that keep three people from colliding

| Boundary | Rule |
| --- | --- |
| `src/sim/` | Imports nothing from Phaser or `chain/`. Same code runs in the browser and in Node tests, so replays can be verified. |
| `src/chain/` | Imports nothing from Phaser. Scenes call its functions and show the result. |
| `src/scenes/` | Never calls viem directly. Always goes through `chain/`. |
| `contracts/` | Changes to an external function need a message to Korn, because the ABI in `chain/contracts.ts` follows it. |
| `config.ts` | The only place that switches testnet and mainnet. |

## The three interfaces to agree on first

1. **Sim to scenes and chain (Yoshi to Korn):**
   ```ts
   type PlayerInput = { tick: number; heroId: number; lane: 0 | 1 | 2 };
   type MatchResult = { won: boolean; towerHp: [number, number]; replayHash: `0x${string}` };
   runMatch(deck: number[], opponent: { deckId: number } | { deck: number[] }, inputs: PlayerInput[]): MatchResult;
   ```
2. **Chain to scenes (Yoshi and Korn):** one object with `account`, `hasAccount`, `trophies`, `chests`, `heroes`, `defenseDeck`, and functions `connect()`, `createAccount(token)`, `submitMatches(results)`, `openChest()`, `setDefenseDeck(deck)`, `topTen()`, `opponents()`.
3. **Assets (Frong and Korn):** hero sprites named `hero_<id>.png` for ids 0 to 11, so scenes need no mapping table.

## Environment and config

- `.env.example` lists names only: `VITE_NETWORK`, `VITE_WC_PROJECT_ID`, `VITE_BRASSHOURS_ADDRESS`, `VITE_HERONFT_ADDRESS`, `DEPLOYER_PRIVATE_KEY` (local only, never committed), `KUB_RPC_URL`, `KUB_TESTNET_RPC_URL`.
- Mainnet is chain 96, testnet is 25925. Legacy transactions only, with `gasPrice` read from the chain.
- Dependencies, approved: `phaser`, `viem`, `vite`, `typescript`, `hardhat@2`, `@openzeppelin/contracts@5.0.2`, and a Hardhat 2 compatible test toolbox. Ask before adding anything else.

## Scripts (package.json)

| Script | Does |
| --- | --- |
| `dev` | Vite dev server |
| `build` | Type-check and build for Vercel |
| `test:sim` | Run the sim tests in Node |
| `contracts:compile` | Hardhat compile with istanbul |
| `contracts:test` | Hardhat tests |
| `deploy:testnet` and `deploy:mainnet` | Run `scripts/deploy.ts` on the chosen network |

## Git workflow

- `main` always builds and deploys on Vercel.
- Branches by owner: `a/sim`, `a/battle`, `b/contracts`, `b/wallet`, `c/ui`, `c/deploy`. Merge often.
- Each person touches mostly their own folders (see the owner tags above), which keeps merges small.
- The art library in `Art/` holds large `.blend` files. Export what the game needs into `public/assets/` as compressed png or webp, and do not import `.blend` files from `src/`.

## Build order (matches the spec timeline)

1. Frong: wallets, funds and Developer Center. Yoshi: Hardhat project that compiles and `sim/` with a Node test. Korn: scaffold and the Vercel deploy.
2. Korn: `Battle` scene on placeholder shapes, then `Boot`, `Lobby`, `Team`, `CreateAccount` shells. Yoshi: testnet deploy. Frong: hero sprites.
3. Wire `chain/` into `Lobby`, `CreateAccount` and `Result`. Chests and PVP lists next.
4. Mainnet deploy at 15:30, then `Shop`, then `Auction` only if time remains.
