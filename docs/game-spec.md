# Night Market Duel: ready-to-build spec

Prepared 15 Dec 2026, 13:30 Bangkok. A 2D mobile browser lane-duel card game on KUB Mainnet. **Code freeze 16:30, submissions close 17:40.** That leaves about 3 hours of build time, so this spec is cut to the minimum that still scores.

## Read this first: two changes to the ask

You asked for play that requires KUB or USDT, a Clash Royale style ladder, and chests that open new heroes. All three are in. Two details are changed on purpose, and you can overrule them.

| Your idea | What the spec does | Why |
| --- | --- | --- |
| Deposit first to create an account with starter heroes | A **one-time account fee** in KUB or USDT creates the account on-chain and unlocks the 6 starter heroes. It is a fee, not a refundable balance held in the contract. Free practice mode needs no wallet and no account. | A flat one-time fee is a normal product. A held, withdrawable deposit means custody of player funds, which adds security and legal risk. |
| Chests open new heroes | Chests are **earned by winning ranked matches**, never sold. Heroes can also be bought directly at a fixed price in USDT (stretch). | A paid random chest is a loot box. In Thailand that carries gambling risk, and the event rules on it are unverified. |

If you want paid chests anyway, that is your call. Ask the organizers first, and show the odds in the game.

## Game overview

**Pitch:** Play spirit heroes onto three lanes, spend chili to deploy them, and break the rival's stall before they break yours. Climb the ladder, win chests, collect new heroes as NFTs.

| Mode | Wallet | Cost | Result |
| --- | --- | --- | --- |
| Practice | None | Free | Nothing saved |
| Ranked | Connected, with an account | One-time account fee | Trophies and chests, saved on KUB |

## Accounts and onboarding

**Login is a wallet connection plus an account check.** There is no password and no signed message, because KUB Wallet signatures are ERC-1271 and signature login fails.

1. Open the game. Practice mode works at once with the 6 starter heroes and no wallet.
2. Tap Ranked and connect a wallet (KUB Wallet or MetaMask).
3. The app reads `hasAccount(address)` from the contract.
4. **No account:** show the Create account screen. It lists the fee, shows the 6 starter heroes, and offers KUB or USDT. One transaction pays the fee and creates the account. USDT needs an approval transaction first.
5. **Account exists:** load trophies, chests, owned heroes and the defense deck, then open the menu.

**What the fee is.** A one-time, non-refundable account fee. The contract holds no player balances, so there is nothing to withdraw and no custody risk. Only the owner withdraws the collected fees. A refundable deposit would mean the contract holds player funds and processes withdrawals, which adds attack surface and legal risk, so it is not recommended for a one-day build.

**Starter heroes.** Heroes 0 to 5 are implicit for every account, so no NFTs are minted at creation and the account transaction stays cheap. Only heroes from chests become NFTs.

**Fee amount.** Set by the owner. Keep it small for the demo and agree the numbers as a team.

## Pages

Four screens behind a bottom tab bar on mobile: **Team, Lobby, Shop, Auction**.

| Page | What it shows | Chain calls | Priority |
| --- | --- | --- | --- |
| Team setup | Hero collection (6 starters plus owned NFTs), an 8-slot battle deck, a defense deck for PVP, hero stats | `defenseDeck`, `setDefenseDeck`, the wallet's hero NFTs | Must |
| Lobby | Rank and arena, Practice, Ranked PVE, Ranked PVP with the opponent list, chests ready to open, top 10 | `trophies`, `chests`, `topTen`, `playerAt`, `openChest`, `submitMatches` | Must |
| Shop | 3 chest tiers with odds shown, paid in KUB or USDT, plus opening earned chests (decision 19) | `buyChest`, `openChest`, `chests` | Should |
| Auction | Players sell heroes to each other. Fixed-price listings first, timed bidding only if time remains | `Market.sol` | Stretch |

**Shop (decision 19).** The Shop sells chests only, never a specific hero. Three tiers (Market, Festival, Royal) show their odds before you buy, and a bought chest is paid and opened in one transaction. Earned chests are opened here too. **This is a loot box:** ask the organizers before the demo, and fall back to earn-only chests if they say no. The shop is also where the USDT bonus lives.

**Auction (player market).** Build the fixed-price market first: list, buy, cancel. The seller approves the market for their hero (1 transaction) and lists it (1 transaction). A buyer pays in KUB, the seller is credited the price minus a 5% fee, and the hero moves to the buyer. A timed bidding auction (`createAuction`, `bid`, `settle`) comes only after the market works.

**Pull payments, not pushes.** KUB Wallet accounts are smart accounts, and the Builder Hub reports that contracts paying them with `transfer()` revert (found with the KKUB unwrapper, checked 11 Dec). So the market credits sellers and outbid bidders in a `pending` balance, and they collect it with `withdraw()`. Use `call`, never `transfer`.

```solidity
// NightMarket.sol additions
function buyChest(uint8 tier, bool payInUSDT) external payable;                        // pays and opens in one tx, mints HeroNFT
function setChestPrice(uint8 tier, uint256 kubPrice, uint256 usdtPrice) external;      // owner

// Market.sol: a separate contract, deployed after the core so it cannot block the core deploy
function list(uint256 tokenId, uint256 priceKUB) external;    // needs setApprovalForAll first
function buy(uint256 tokenId) external payable;
function cancel(uint256 tokenId) external;
function withdraw() external;                                 // pull payment for sellers
// stretch: createAuction, bid, settle
```

**Cost.** Team and Lobby are already in the core plan. The Shop adds about 50 minutes across the team. The market adds about 2 hours, so it is the first thing cut.

## PVE and PVP

Both modes use the same deterministic sim and the same decks. PVE means a scripted AI opponent. PVP is **asynchronous**: you play against another real player's saved defense deck, run by the same scripted logic while that player is offline. Real-time PVP is a stretch goal. This section overrides the "Opponent" rule below for PVP matches.

| Mode | Opponent | Needs | Trophies |
| --- | --- | --- | --- |
| Practice (PVE) | Scripted deck | Nothing | None |
| Ranked PVE | Scripted deck for your arena | An account | Win +30, loss -20 |
| Ranked PVP (async) | A real player's saved defense deck | An account and a saved defense deck | Win +40, loss -20 |

**How async PVP works**

1. You save a **defense deck** of 8 heroes on-chain.
2. The opponent list shows the top 10 plus players within 200 trophies, read in one batched call. Pre-made bot decks fill the list when fewer than 5 real players exist, so the demo always has opponents.
3. You pick an opponent and play. Their deck runs on the scripted logic.
4. The result is saved with the opponent's address. Only the attacker's trophies change in the MVP, because results are unverified and changing a defender's score on someone else's claim would invite griefing.

**Why not real-time PVP now.** It needs a relay server (Vercel does not host persistent socket connections), matchmaking, disconnect handling and input syncing, which is 2 to 3 extra hours. Because the sim is deterministic, a lockstep relay is possible later, so it stays a stretch goal only if everything else is done by 15:30.

**Cost of adding async PVP:** about 1 hour across the team (details in the build plan).

## How a match works

- **Board (decision 18):** a 2D field, 106 units across and 100 long. One road leaves each side's **tower** (the night-market stall, 1,000 HP), splits into 3 lanes in the middle, and joins again before the rival stall.
- **Time:** 120 seconds. At the end, the side with more stall HP wins. A tie counts as a loss.
- **Chili:** you start with 5, the maximum is 10, and you gain 1 every 1.4 seconds.
- **Deck:** 8 heroes. You see 4 in hand. Playing one draws the next from the queue.
- **Playing a hero:** tap a card, then tap any spot on your own half (depth 0 to 45). The hero costs its chili, appears there, walks to the nearest lane and follows it. A preview shows the landing spot and the lane it will join.
- **Fighting:** if an enemy is within 26 units, a hero leaves its lane to chase the nearest one and attacks it in range. With no enemy near, it follows its lane and hits the stall at the end. Melee range is 8, ranged is 25.
- **Opponent:** a scripted AI deck. Every 2 seconds it plays its cheapest affordable hero at its own stall, sent to the lane where you have the most units.
- **Deterministic:** the sim runs at 20 ticks per second with no randomness. Same inputs always give the same result, so any match can be replayed and checked.

## Heroes (12, starting numbers to tune)

| Hero | Rarity | Chili | HP | Attack | Trait |
| --- | --- | --- | --- | --- | --- |
| Chili Imp | Common | 2 | 90 | 25 | Fast |
| Sticky Rice Golem | Common | 3 | 300 | 20 | Slow tank |
| Satay Sprite | Common | 3 | 100 | 22 | Ranged |
| Mango Monk | Common | 3 | 120 | 10 | Heals nearest ally |
| Coconut Crab | Rare | 4 | 200 | 25 | Blocks the first hit |
| Boat Noodle Ghost | Rare | 4 | 150 | 30 | Splash damage |
| Durian Brute | Rare | 5 | 400 | 40 | Reflects 10 damage |
| Lantern Fox | Rare | 3 | 110 | 18 | Stuns on hit |
| Tuk-Tuk Phantom | Epic | 4 | 160 | 35 | Charges, double damage to stall |
| Canal Naga | Epic | 6 | 350 | 45 | Hits the whole lane |
| Market Queen | Legendary | 6 | 300 | 30 | +20% attack to allies |
| Parade Elephant | Legendary | 7 | 700 | 50 | Stomp hits all units in its lane |

Every account starts with the 6 starter heroes (the 4 commons plus Lantern Fox and Coconut Crab). They are granted at account creation with no mint, and practice mode uses the same 6. New heroes come only from chests.

## Ladder (trophies)

- A ranked win gives **+30** trophies. A loss costs **20**, with a floor of 0.
- Arenas by trophies: Alley (0 to 299), Canal Market (300 to 699), Night Bazaar (700 to 1,199), Grand Festival (1,200 and up).
- You face a scripted deck matched to your arena, from a table of 12 pre-made decks.
- The contract keeps a **top 10** list for the leaderboard.

## Chests and heroes

- Three tiers (decision 19). Odds for Common / Rare / Epic / Legendary, shown in the game:

  | Tier | Odds | Earned by |
  | --- | --- | --- |
  | Market Chest | 70 / 25 / 5 / 0 | The 1st ranked win ever, then every 3rd win |
  | Festival Chest | 35 / 45 / 17 / 3 | Every 10th ranked win |
  | Royal Chest | 0 / 50 / 40 / 10 | The first time you reach a new arena (300, 700, 1,200 trophies) |

- All tiers can also be bought in the Shop. At most 5 earned chests are stored; a bought chest opens at once.
- At a 60% win rate that is about one chest every 3 ranked matches, and the first comes with the first win, so the demo shows a chest quickly.
- The hero is minted as an NFT to the player's wallet. A duplicate gives the same hero again, and a second copy upgrades nothing in the MVP.
- The roll uses Durian Entropy (see the contract section).

## Currencies

| Currency | Where it lives | Earned by | Used for |
| --- | --- | --- | --- |
| Chili | In match only | Time | Playing heroes |
| Trophies | On-chain, non-transferable | Ranked wins | Ladder rank, arenas, leaderboard |
| Chests | On-chain count | Ranked wins | Opening for a new hero |
| Hero NFTs | On-chain ERC-721 | Chests | Deck building, collection |
| Account | On-chain record | Paid once in KUB or USDT | Unlocks ranked play, PVP, chests and the 6 starter heroes |
| USDT (stretch) | On-chain | Paid by the player | A fixed-price direct hero purchase and cosmetics |

There are no off-chain coins in the MVP. That removes a whole system.

## On-chain design

Two contracts, both small. Compile with Hardhat 2, `evmVersion: "istanbul"`, OpenZeppelin 5.0.2. OZ 5.0.2 needs Solidity 0.8.20 or newer, which targets PUSH0 by default, so setting `evmVersion` to istanbul is mandatory.

### NightMarket.sol

```solidity
// Account (one-time fee, no balances held)
function createAccountKUB() external payable;    // fee in KUB, set by owner
function createAccountUSDT() external;            // SafeERC20 transferFrom, USDT has 6 decimals
function hasAccount(address) external view returns (bool);
// Starter heroes 0 to 5 are implicit for every account. Nothing is minted.

// Ranked results (batched to save wallet app switches)
function submitMatches(bytes32[] calldata replayHashes, bool[] calldata won) external; // needs an account
function trophies(address) external view returns (uint32);
function chests(address) external view returns (uint8[3] memory);   // earned chests by tier
function topTen() external view returns (address[10] memory, uint32[10] memory);

// Chests
function openChest(uint8 tier) external;          // burns 1 earned chest of that tier, rolls a hero, mints HeroNFT

// Owner
function setPrices(uint256 kubFee, uint256 usdtFee) external;
function withdraw() external;
```

**PVP additions.** These replace the earlier `submitMatches` signature.

```solidity
function setDefenseDeck(uint8[8] calldata heroTypes) external;   // starters or owned heroes; skip the ownership check if time is short
function defenseDeck(address) external view returns (uint8[8] memory);
function playerCount() external view returns (uint256);
function playerAt(uint256 i) external view returns (address);
// opponents[i] == address(0) means a scripted PVE opponent
function submitMatches(bytes32[] calldata replayHashes, bool[] calldata won, address[] calldata opponents) external;
```

- **Account fee:** one-time and non-refundable. Fees are owner-set. Keep them well under 1 USD for the demo and agree the exact amounts as a team. The contract holds no player balances, and only the owner can withdraw collected fees.
- **USDT quirks:** the USDT token is `0x21CdC3706B8C7B1836Df0E533Dd884069521350B`. Its approve reverts if the allowance is already nonzero, so the app resets to 0 first. Use SafeERC20 because it returns no bool.
- **Results are not verified on-chain.** The contract trusts the submitted result, and the replay hash lets anyone re-run the match in the browser. State this plainly in the pitch.
- **No `tx.origin` checks.** KUB Wallet accounts are smart accounts.

### HeroNFT.sol

ERC-721 with Enumerable (to list a wallet's heroes without an indexer). Stores a `heroType` (0 to 11) per token. Only NightMarket can mint.

### Randomness for chests

- **Plan A:** Durian Entropy, `DurianEntropyV21` at `0xa32236611eC11980B1F15760eB3432f7e25EFdC8`. A roll costs about 0.016 KUB. The SDK is proprietary, so **Yoshi must read `kits/durian-entropy.md` first** for the exact call and whether it is async. Do not redeploy it.
- **Plan B (fallback, decide by 15:00):** commit to a future block hash when the chest is opened and reveal in a second step within 256 blocks. This is demo-grade only and can be gamed, so label it that way.

## App architecture

Vite + TypeScript + Phaser 3 + viem. Everything in one repo.

```text
src/
  sim/            pure TypeScript, no Phaser, runs in Node tests
    types.ts      Hero, Unit, MatchState, MatchResult
    heroes.ts     the 12 heroes (data only)
    decks.ts      12 scripted opponent decks by arena
    sim.ts        step(state), runMatch(inputs) -> MatchResult
  scenes/         Boot, Menu, Deck, Battle, Result, Chests, Ladder
  chain/          kub.ts (chain 96 + testnet), wallet.ts, contracts.ts
  ui/             card, lane, chili bar, buttons
contracts/        NightMarket.sol, HeroNFT.sol
```

**The interface Yoshi (sim) and Korn (scenes) must agree on:**

```ts
type PlayerInput = { tick: number; heroId: number; x: number; y: number }; // field units, y 0 to 45 is your half
type MatchResult = { won: boolean; stallHp: [number, number]; replayHash: `0x${string}` };
runMatch(deck: number[], opponentDeckId: number, inputs: PlayerInput[]): MatchResult;
```

The replay hash is keccak256 of the canonical JSON of the deck, the opponent deck id and the inputs.

For PVP, the opponent is a saved 8-hero deck instead of a scripted deck id: `runMatch(deck, opponent: { deckId: number } | { deck: number[] }, inputs)`. The replay hash then covers the opponent's address and deck as well.

**KUB rules the code must follow:** chain id 96, RPC `https://rpc.bitkubchain.io`, legacy transactions (`type: "legacy"` in viem) with `gasPrice` read from the chain, no EIP-1559 fields, and no polling faster than every 12 seconds. Detect KUB Wallet by EIP-6963 `rdns === "com.kubwallet"`. Treat error 4001 as a friendly cancel. KUB Wallet works on mainnet only over WalletConnect, so test the contract on testnet with MetaMask, then once on mainnet with KUB Wallet.

## Build plan (Bangkok time)

| Time | Yoshi: game system | Korn: UI/UX | Frong: graphics |
| --- | --- | --- | --- |
| 13:30 | Sim core: lanes, movement, attacks, stall HP, win rule, a Node test. Hardhat 2 project, both contracts compile with istanbul | Vite and Phaser scaffold, scene shells (Boot, Lobby, Team, Create account), Vercel deploy of a placeholder | **First:** KUB, USDT, Developer Center. Then art direction and hero silhouettes |
| 14:15 | Testnet deploy, test with MetaMask. Sim exposes `runMatch` | Battle scene on placeholder shapes, tap to play a card, mobile layout | 12 hero sprites at low resolution, tower sprites, map layout |
| 15:00 | Scripted opponent, six traits, `chain/` helpers, create account and submit matches | Wire Lobby, Shop, chests, Create account and Result to `chain/` | Wallet connect in the app (`wallet.ts`), then UI art, 4 map backgrounds, sound effects |
| 15:30 | Chest roll (Plan A or B), mainnet deploy, one real tx | Test on a phone with KUB Wallet, polish pass | Final art pass, cover image, screenshots |
| 16:30 | **Freeze**, final submission form | **Freeze**, pitch script and rehearsal | **Freeze**, edit the demo video |
| 17:40 | Submissions close |  |  |

Yoshi holds the most critical work, so Korn and Frong take everything that does not need the sim or the contracts. Confirmed owners: Vercel Korn, KUB, USDT and Developer Center Frong, wallet connect Frong, contracts and mainnet deploy Yoshi, sound Frong. The video, the form text and the final submission are still proposed in [project-structure.md](project-structure.md). Frong's list is long, so wallet connect has a fallback in that file.

**Go/no-go at 15:00:** if the sim and the save-score flow are not both working, cut in this order: USDT payment (keep KUB only), the HeroNFT mint (chests give a hero recorded as an event), hero traits beyond 6, then the heroes down to 8.

**PVP tasks (about 1 hour in total).** Yoshi, 15:00 to 15:30: `setDefenseDeck`, `playerAt`, the batched opponent list, and the sim accepting an opponent deck. Korn, 15:30: an opponent picker scene and a "Set defense deck" button. If the team is behind at 15:00, ship ranked PVE first and land PVP by 15:45. Cut the USDT pass before cutting PVP.

**Shop and market tasks.** Yoshi: `buyChest`, chest tiers, odds and prices (30 minutes). Then, only after the core is on mainnet, `Market.sol` with list, buy, cancel and withdraw (about 1 hour). Korn: Shop screen (20 minutes), then Auction screen with fixed-price listings (45 minutes). Team and Lobby come first because they are on the core path. Start the market only if the core is deployed to mainnet by 15:30, and otherwise cut it.

## Must, should, cut

| Must | Should | Cut |
| --- | --- | --- |
| Sim, 3 lanes, 8 heroes, scripted AI | All 12 heroes and traits | Refundable deposits |
| Practice mode with no wallet | Replay viewer | Off-chain coins |
| Account creation in KUB, starter heroes | USDT account fee | Hero upgrades |
| Ranked results, trophies, top 10 | Arena backgrounds | Seasons and resets |
| Chests, hero NFT mint | Chest opening animation | Direct hero sales |
| Async PVP with a saved defense deck | Real-time PVP relay | Real-time PVP in the MVP |
| Team setup and Lobby pages | Shop with 3 chest tiers, then a fixed-price player market | Timed bidding auctions |

## How it scores

| Criterion | What judges see |
| --- | --- |
| On-chain design and utility (350) | A paid on-chain account with starter heroes, trophies and a top 10, async PVP decks, hero NFTs from chests, and a verifiable replay hash |
| Gameplay and fun (250) | A 2-minute duel with real choices, PVE and PVP, a ladder, and a reward loop |
| AI-assisted build (250) | AI wrote the sim, contracts and tests, and made the art and sound. Keep a list of what each tool built |
| UX and live demo (150) | Mobile-first, free practice with no wallet, one tap to deploy a hero |
| USDT bonus (+250) | The account fee paid in USDT, if it works by 15:00 |

## 90-second demo script

1. **Hook (10s):** "A lane duel with Thai night-market spirits, where your ladder and heroes live on KUB."
2. **Play one round (40s):** connect, create the account with the starter fee, play a ranked match, win.
3. **On-chain (20s):** open the transaction on KUB Scan, show the trophies and the top 10.
4. **Chest (10s):** open a chest and show the new hero NFT.
5. **Built with AI (10s):** name the tools and what each built.

## Risks

| Risk | Mitigation |
| --- | --- |
| The sim runs late | Yoshi starts with the pure TypeScript sim and a Node test before any graphics |
| The Entropy call is unclear | Yoshi reads the kit first and switches to Plan B at 15:00 |
| KUB Wallet mobile flow is slow | Batch results with `submitMatches`, and keep a backup video |
| Wallet or funds not ready | Frong starts now. Ask mentors about KUB at the venue |
| Cheating on results | State plainly that results are trust-based with replays, and that is acceptable for a hackathon |

## Open decisions for you

- Confirm the **one-time account fee** (instead of a refundable deposit) and the **earned chests** model above.
- Set the account fee in KUB and in USDT.
- Confirm the proposed owners for the video, the form text and the final submission.
- Ask organizers whether prior code and paid-entry games are allowed.

## Submission draft

- **Pitch:** Play Thai night-market spirits in a 2-minute lane duel, in PVE or against other players' decks. Create an account, climb an on-chain ladder, win chests, and collect hero NFTs on KUB.
- **On-chain:** an account created with a one-time KUB or USDT fee, trophies and a top 10, async PVP defense decks, chests, hero NFTs, and a verifiable replay hash per match.
- **Built with AI:** list each tool and what it produced (code, contracts, art, sound).
