# Event requirements (official)

Source: AI Arcade Builder Hub, https://builder-hub-three.vercel.app/llms-full.txt (read 15 Dec 2026). No other official page was found by web search.
**Confirmed** = stated in the Builder Hub. **Unverified** = not stated; ask the organizers.

## Event
- AI Arcade, 15 Dec 2026, FYI Center, Bangkok. Brief: "One day, one game": build a playable game on KUB Chain using AI. Any genre. The game itself need not contain AI features. **Confirmed**
- Most points come from using KUB on-chain. **Confirmed**

## Schedule (Asia/Bangkok) **Confirmed**
| Time | Item |
| --- | --- |
| 09:30 | Opening keynote |
| 09:45 | Challenge reveal |
| 12:30 | Build and mentor |
| **17:40** | **Submissions close** (editable until then) |
| 18:00 | Final 30 announced, pitches |
| 20:30 | Awards |

## Team and eligibility
- Solo or up to 3 people. One entry per team. No blockchain experience needed. **Confirmed**
- Age, nationality, student status: **Unverified** (not stated).

## Mandatory platform
- **KUB Mainnet only** (chain id 96). **Confirmed**
- Contract must be on KUB Mainnet, and at least one successful game transaction is required. **Confirmed**

## Judging (page states "up to 1,500 points") **Confirmed**
| Criterion | Points |
| --- | --- |
| KUB On-Chain Design & Utility | 350 |
| Gameplay & Fun Factor | 250 |
| AI-Assisted Build & Technical Execution | 250 |
| User Experience & Live Demo | 150 |
| Partner Integration Booster: Solana cross-chain | +250 |
| Partner Integration Booster: USDT in-game utility | +250 |

Bonuses count only once the base criteria are met. **Unverified:** how the +500 booster relates to the stated 1,500 cap (the listed items total more).

## Prizes **Confirmed**
20,000 THB total plus ElevenLabs rewards: 1st 10,000, 2nd 6,000, 3rd 4,000.

## Required submission **Confirmed**
- Signed in, with a team
- Game name, one-line pitch, about (how to play, what's fun), genre, 16:9 cover image, 1 to 3 screenshots
- Playable link that works immediately, including on mobile
- Source code link (public repo is easiest for judges)
- Demo video (YouTube, Google Drive or Loom, viewable by link; under 3 min is best)
- KUB Developer Center project link (register at developers.kubchain.com)
- Contract address on KUB Mainnet
- A successful game transaction hash (e.g. saving a score or minting an item)
- What is on-chain and why
- AI tools used and what AI helped build
- Optional: pitch deck, Solana proof, USDT transaction hash on KUB, team contacts, public display consent

## Pitch and demo **Confirmed**
Order: hook (1 sentence) → live demo of one round → open a tx on KUB Scan → built with AI → bonus (Solana/USDT) → what's next.
Prep: backup demo video, game and KUB Scan tabs open, demo wallet funded with KUB and USDT, wallet pre-connected, phone hotspot, one timed rehearsal.
Pitch length and Q&A: **Unverified**.

## Restrictions
- AI tools: encouraged ("let AI help with code, art and sound"). No restriction stated. **Confirmed**
- Libraries, engines, third-party services: no restriction stated. **Unverified**
- Code written before the event: not stated. **Unverified**
- Originality, IP ownership, disqualification: not stated. **Unverified**

## Technical facts from the official kits **Confirmed**
- Mainnet RPC `https://rpc.bitkubchain.io`, fallback `https://rpc.kubchain.io`, explorer https://www.kubscan.com
- Testnet chain id 25925, RPC `https://rpc-testnet.bitkubchain.io`, faucet https://faucet.kubchain.com
- No EIP-1559: legacy transactions with `gasPrice` from `eth_gasPrice` (30 gwei on 9 Dec)
- Solidity `evmVersion: "istanbul"` (mainnet rejects PUSH0, MCOPY, TSTORE, BASEFEE). Hardhat 2, OpenZeppelin 5.0.2.
- Public RPC bans fast pollers (403, "error code: 1006"). Poll every 10 to 15 s.
- KUB Wallet: smart accounts, ERC-1271 signatures, WalletConnect on mainnet only.
- Kits: KUB Wallet connect, Multi-wallet connect, Privy on KUB, KAP20 + Launchpad, DeFi Master (swaps; USDT `0x21CdC3706B8C7B1836Df0E533Dd884069521350B`, 6 decimals), Durian Entropy (randomness, `0xa32236611eC11980B1F15760eB3432f7e25EFdC8`). Kit pages: https://builder-hub-three.vercel.app/kits/
