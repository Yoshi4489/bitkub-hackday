# Game proposals: Spin Siege and Ghost Royale

Prepared 15 Dec 2026 for the AI Arcade hackathon. Both games are 2D browser games for casual players, mobile-first, with no real-time multiplayer and no real-money payouts. Recommendation: **Spin Siege**.

## Option B (recommended): Spin Siege

**One-line pitch:** Spin the wheel, blast your rival's village, and rebuild your own, with every village and every rare loot item verified on KUB.

### How the game works

1. You own a small village on a grid: walls, towers and a vault, built from tiles.
2. Press **Spin**. The wheel lands on an action: **Shot** (fire at a rival village), **Build** (place or upgrade a tile), **Shield** (protect your village for a time), or **Loot** (bonus coins).
3. A shot damages tiles in a rival's village. The rival is a real player's saved village, played back from its layout, so no live opponent is needed.
4. Destroy the vault to raid it and take coins. Unbanked coins in your own vault can be raided too, so you need to spend or protect them.
5. At the end of a session you can save your village and your raid results on-chain in one transaction.
6. Rare raid loot mints as a **Relic** NFT.

### Currency

| Currency | Where it lives | How you earn it | What it does |
| --- | --- | --- | --- |
| **Coins** | Off-chain, per player | Spins and raids | Buy and upgrade village tiles |
| **Spins** | Off-chain, refill over time | Free refill, daily bonus | One spin each. Never sold for money |
| **Relics** | On-chain ERC-721 on KUB | Rare raid loot, rolled with Durian Entropy | Collectible, give a small cosmetic or prestige boost |
| **USDT** (bonus only) | On-chain on KUB | Paid by the player | Cosmetic skins only. It never buys spins, loot or advantages |

This keeps the game away from gambling rules, because paid items never affect chance or outcomes.

### Features

**Must have (MVP)**

- Spin wheel with four outcomes
- Village grid with 4 tile types and a vault
- Raid against a saved rival village (async, deterministic, no physics engine)
- Coins, spins and a shop to rebuild
- Save village and raid result on-chain (one tx)
- On-chain leaderboard of top raiders
- Mobile touch controls, works without a wallet

**Should have**

- Daily wheel seed from Durian Entropy, the same for every player that day
- Relic NFT mint for rare loot
- Shield and revenge raids
- Raid replay that judges can watch

**Stretch (only if core is done by about 15:00)**

- USDT cosmetic skin shop for the USDT bonus

### What is on-chain, and why it matters

- **VillageRegistry:** stores a hash of each saved village, so raids are against verified layouts.
- **RaidLog and leaderboard:** records each raid result and the top raiders.
- **RelicNFT (ERC-721):** rare loot as collectible items.
- **Durian Entropy:** one shared daily seed, so the wheel is provably fair and everyone sees the same day.

### Why it scores well

| Criterion | How we cover it |
| --- | --- |
| On-chain design and utility (350) | Verified villages, raid log, Relic NFTs and a provable daily seed |
| Gameplay and fun (250) | Spin tension, raid and rebuild loop, simple to learn |
| AI-assisted build (250) | AI for art, sound and code, and a clear record of what each tool built |
| UX and live demo (150) | A 90-second demo: spin, raid, save on-chain, open KUB Scan |
| USDT bonus (+250) | Cosmetic skin shop, only if time allows |

### Risks

- Tile-damage rules must stay simple. We use a grid and fixed damage, with no physics.
- Async raids need seed data. We ship with 5 to 10 pre-made villages so the demo works before anyone else plays.

## Option A: Ghost Royale

**One-line pitch:** Build a loadout, send your ghost into a seeded arena against 15 other ghosts, and earn Kill Points that are verified on-chain.

### How the game works

1. Pick a loadout within a point budget: weapon, armor and one special ability.
2. Your ghost enters a seeded 2D top-down arena with about 15 other saved ghosts.
3. The battle plays out automatically and deterministically, and you watch it as a replay.
4. Each kill earns **Kill Points**. Placement adds bonus points.
5. Save your result on-chain in one transaction, with the replay hash so anyone can verify it.

### Currency

| Currency | Where it lives | How you earn it | What it does |
| --- | --- | --- | --- |
| **Scrap** | Off-chain | Finishing matches | Buy loadout parts |
| **Kill Points** | On-chain, non-transferable | Kills and placement | Leaderboard rank and prize eligibility |
| **Prize pool** | On-chain, funded by the team or a partner | Top finishers share it | Paid from a fixed sponsored budget, never from entry fees |
| **USDT** (bonus only) | On-chain on KUB | Paid by the player | Cosmetic skins only |

Entry is free. There is no pay-to-enter and no payout from other players' money.

### Features

**Must have:** loadout builder, deterministic battle sim with replay, Kill Points, save result on-chain, leaderboard.\
**Should have:** daily arena seed from Durian Entropy, bounties on top ghosts, replay sharing.\
**Stretch:** sponsored prize pool payout and USDT cosmetics.

### Risks

- Balancing the sim takes the most time.
- The deterministic replay must give the same result on every device.

## Option C: Night Market Duel (lane card battler)

**One-line pitch:** Deploy dish spirits onto three lanes, spend chili to play them, and break your rival's market stall before they break yours. The theme and art are our own, and only the genre idea of a lane card duel is borrowed.

### How the game works

1. Build a deck of 8 cards from the cards you own. Each card is a spirit with a chili cost, health, attack and one trait.
2. A match lasts about 2 minutes. Chili refills over time, and you play a card by dropping it onto one of three lanes.
3. Spirits march down their lane and attack whatever they meet, then the rival's stall at the end. Break the stall to win.
4. The rival is a saved deck played by a simple AI, so no live opponent is needed. The match is deterministic, so the result can be replayed and checked.
5. After a match you can save the result on-chain in one transaction.

### Currency

| Currency | Where it lives | How you earn it | What it does |
| --- | --- | --- | --- |
| **Chili** | In-match only | Refills over time during a match | Pays to play cards |
| **Coins** | Off-chain | Winning matches | Upgrade cards |
| **Trophies** | On-chain, non-transferable | Wins, saved with the match hash | Ladder rank and leaderboard |
| **Spirit cards** | On-chain ERC-721 for rare ones | Chest drops rolled with Durian Entropy | Collectible, usable in decks |
| **USDT** (bonus only) | On-chain on KUB | Paid by the player | Cosmetic card backs and stall skins only |

### Features

**Must have:** 12 cards, 3 lanes, chili system, AI rival deck, deterministic match, Trophy save on-chain, leaderboard.\
**Should have:** daily chest with a shared Entropy seed, rare card NFT mint, match replay.\
**Stretch:** USDT cosmetics.

### Risks

- Card balance takes tuning, so we keep the card set small.
- Needs more art than Spin Siege (about 12 card illustrations), which AI image tools can cover.
- Medium-high build risk.

## Option D: Fort Siege (base builder and raid)

**One-line pitch:** Design a fortress with walls, towers and traps, then send a squad to raid rival fortresses, with every defense and raid verified on KUB. The theme and art are our own, and only the genre idea of base building and raiding is borrowed.

### How the game works

1. Place walls, towers, traps and a vault on a grid, within a build budget.
2. Choose a squad of up to 6 units for attacks. Each unit has a supply cost and a role (breaker, archer, runner, healer).
3. Pick a rival fortress from the saved list and drop your squad on its edge. Units then move and fight on their own, and you time two special abilities.
4. The raid plays out deterministically, so the replay can be verified. Destroy the vault to take gold.
5. When a rival raids you and fails, you earn Banners. Both raids and defenses are saved on-chain.

### Currency

| Currency | Where it lives | How you earn it | What it does |
| --- | --- | --- | --- |
| **Gold** | Off-chain | Successful raids | Build and upgrade defenses |
| **Supplies** | Off-chain, refill over time | Free refill | Pay to deploy units in a raid |
| **Banners** | On-chain, non-transferable | Raid wins and held defenses | Leaderboard rank |
| **Relics** | On-chain ERC-721 | Rare raid loot rolled with Durian Entropy | Collectible with a small cosmetic boost |
| **USDT** (bonus only) | On-chain on KUB | Paid by the player | Cosmetic skins only |

### Features

**Must have:** fortress builder, 4 unit types, deterministic raid sim, pre-made rival fortresses, Banner save on-chain, leaderboard.\
**Should have:** defense log (who tried to raid you), Relic mint, replay viewer.\
**Stretch:** USDT cosmetics.

### How it differs from Spin Siege

Spin Siege is driven by the wheel, so each turn is a gamble you react to. Fort Siege is driven by planning: you design the defense and choose the squad. It's deeper but needs a bigger battle sim, so the build risk is high. Pick one of the two, because their raid systems overlap.

## Comparison

|  | Spin Siege | Ghost Royale |
| --- | --- | --- |
| Originality | High | Higher |
| Build risk | Medium | Medium-high |
| Demo clarity | Very clear | Clear, needs a replay viewer |
| On-chain depth | Layouts, raids, NFTs, seed | Replay hashes, Kill Points, seed |
| Fits one day | Yes | Tight |

## Recommendation

Build **Spin Siege**. It's easier to finish, easier to explain in a live pitch, and the on-chain parts are meaningful. If the team prefers more originality and accepts the balancing risk, build Ghost Royale.

## Team split (if Spin Siege)

- **Person A:** village grid, spin wheel, raid logic, art and sound
- **Person B:** contracts (VillageRegistry, RaidLog, RelicNFT), wallet connect, Entropy daily seed
- **Person C:** menus and mobile UX, pre-made villages, Vercel deploy, funds, video, form and pitch
