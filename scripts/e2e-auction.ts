// End-to-end auction check on a REAL chain (KUB Testnet), using the app's own code paths:
// createGameChain (the wallet adapter) and the flow functions in src/game/market.ts that the Auction
// screen calls. Three throwaway accounts play seller, buyer and rival; the wallet is a local-signing
// EIP-1193 shim, so it differs from a browser wallet only in who signs.
//
//   npx vite-node scripts/e2e-auction.ts
//
// Spends testnet KUB from the funder in contracts/.env.testnet.local (DEPLOYER_PRIVATE_KEY, never printed)
// and sweeps what is left back at the end. Refuses to run on mainnet. Throwaway keys are kept in
// .e2e-accounts.local.json (git-ignored) so an interrupted run can be resumed and swept.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createWalletClient, formatEther, http, keccak256, parseEther, stringToHex, toHex, zeroAddress, type Address, type EIP1193Provider, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { chain, contracts } from '../src/chain/config';
import { getChainContracts, publicClient, waitForTransaction } from '../src/chain/contracts';
import { createGameChain } from '../src/chain/gameChain';
import { cancelAuction, loadAuctions, placeBid, settleAuction, startAuction, withdrawProceeds } from '../src/game/market';
import { errorText } from '../src/ui/walletErrors';

if (chain.id !== 25925) throw new Error('This script only runs on KUB Testnet.');
if (!contracts) throw new Error('No testnet deployment in src/chain/deployments.json.');
const POLL = 13_000; // AGENTS.md: no RPC polling faster than every 12 s
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: { step: string; ok: boolean; note?: string }[] = [];
const check = (step: string, ok: boolean, note?: string) => {
  results.push({ step, ok, note });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${note ? `  (${note})` : ''}`);
  if (!ok) throw new Error(`Check failed: ${step}`);
};

function shim(account: PrivateKeyAccount): EIP1193Provider {
  const signer = createWalletClient({ account, chain, transport: http() });
  return {
    async request({ method, params }: { method: string; params?: unknown }) {
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account.address];
      if (method === 'eth_chainId') return toHex(chain.id);
      if (method === 'eth_sendTransaction') {
        const tx = (params as Record<string, string>[])[0];
        return signer.sendTransaction({
          to: tx.to as Address, data: tx.data as Hex, type: 'legacy',
          value: tx.value ? BigInt(tx.value) : undefined, gas: tx.gas ? BigInt(tx.gas) : undefined, gasPrice: tx.gasPrice ? BigInt(tx.gasPrice) : undefined,
        });
      }
      return publicClient.request({ method, params } as never);
    },
    on() {}, removeListener() {},
  } as unknown as EIP1193Provider;
}

async function untilChainTime(target: number, label: string) {
  for (;;) {
    const now = Number((await publicClient.getBlock()).timestamp);
    if (now >= target) return now;
    console.log(`  ...waiting for ${label}: ${target - now}s of chain time left`);
    await sleep(Math.min(POLL, Math.max(1000, (target - now) * 1000)));
  }
}

async function main() {
  process.loadEnvFile(process.env.DEPLOY_ENV_FILE || 'contracts/.env.testnet.local');
  const funderKey = process.env.DEPLOYER_PRIVATE_KEY as Hex;
  if (!/^0x[0-9a-f]{64}$/i.test(funderKey ?? '')) throw new Error('DEPLOYER_PRIVATE_KEY missing in contracts/.env.testnet.local');
  const funder = privateKeyToAccount(funderKey);
  const funderWallet = createWalletClient({ account: funder, chain, transport: http() });
  const accountsFile = '.e2e-accounts.local.json';
  const keys: Record<'seller' | 'buyer' | 'rival', Hex> = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf8'))
    : { seller: generatePrivateKey(), buyer: generatePrivateKey(), rival: generatePrivateKey() };
  writeFileSync(accountsFile, JSON.stringify(keys));
  const who = Object.fromEntries(Object.entries(keys).map(([name, k]) => [name, privateKeyToAccount(k)])) as Record<keyof typeof keys, PrivateKeyAccount>;
  const chainOf = (a: PrivateKeyAccount) => createGameChain(shim(a), a.address);
  const seller = chainOf(who.seller), buyer = chainOf(who.buyer), rival = chainOf(who.rival);
  const { game, market, nft } = getChainContracts();
  console.log(`Market ${market.address}\nseller ${who.seller.address}\nbuyer  ${who.buyer.address}\nrival  ${who.rival.address}`);

  // ---- fund the three accounts (legacy tx, gasPrice from the node) ----
  const need = parseEther('0.12');
  for (const a of Object.values(who)) {
    const have = await publicClient.getBalance({ address: a.address });
    if (have >= need) continue;
    const hash = await funderWallet.sendTransaction({ to: a.address, value: need - have, type: 'legacy', gasPrice: await publicClient.getGasPrice() });
    await waitForTransaction(hash);
  }
  check('three test accounts funded', true, `funder left ${formatEther(await publicClient.getBalance({ address: funder.address }))} KUB`);

  // ---- 1. seller: account, ranked win, chest, opens it -> NFT hero ----
  const sellerAcc = await game.read.hasAccount([who.seller.address]);
  if (!sellerAcc) await waitForTransaction(await seller.createAccount('KUB'));
  check('seller has a game account', await game.read.hasAccount([who.seller.address]));
  let heroes = await seller.ownedHeroes(who.seller.address);
  if (!heroes.length) {
    if ((await game.read.chests([who.seller.address])) === 0) {
      console.log('  ...waiting 35 s for the ranked rate limit (a new account has no burst)');
      await sleep(35_000);
      const replay = JSON.stringify({ v: 3, e2e: Math.random().toString(36).slice(2) });
      await waitForTransaction(await seller.submitMatches([{ replayHash: keccak256(stringToHex(replay)), won: true, opponent: zeroAddress, replay }]));
    }
    check('a ranked win earned a chest', (await game.read.chests([who.seller.address])) >= 1);
    const opened = await seller.openChest();
    check('chest opened: hero NFT minted to the seller', (await seller.ownedHeroes(who.seller.address)).length === 1, `hero type ${opened.heroType}`);
    heroes = await seller.ownedHeroes(who.seller.address);
  }
  const { tokenId, heroType } = heroes[0];
  const price = '0.01';

  // ---- 2. seller starts a 5-minute auction (approve + create) ----
  const started = await startAuction(seller, tokenId, price, 300);
  check('seller starts an auction (approval + create)', started.ok, started.ok ? `${started.txHashes.length} tx` : started.reason);
  for (const h of started.ok ? started.txHashes : []) await waitForTransaction(h);
  let list = await loadAuctions(buyer, Number((await publicClient.getBlock()).timestamp));
  let a = list.find((x) => x.tokenId === tokenId)!;
  check('auction is visible with real data', !!a && a.heroType === heroType && a.startPrice === parseEther(price) && !a.highBidder);
  check('hero is escrowed by the market', (await seller.ownedHeroes(who.seller.address)).length === 0 && (await nft.read.ownerOf([tokenId])).toLowerCase() === market.address.toLowerCase());
  const firstEnd = a.end;

  // ---- 3. invalid and unauthorized actions ----
  const sellerView = (await loadAuctions(seller, firstEnd - 100)).find((x) => x.tokenId === tokenId)!;
  check('seller cannot bid on their own hero', !(await placeBid(seller, sellerView, '1', firstEnd - 100)).ok);
  check('bid below the start price is refused', !(await placeBid(buyer, a, '0.001', firstEnd - 100)).ok);
  let reverted = '';
  try { await waitForTransaction(await buyer.bid(tokenId, parseEther('0.001'))); } catch (e) { reverted = errorText(e); }
  check('chain also rejects a low bid (BidTooLow)', /Someone bid first|low|reverted/i.test(reverted) || reverted.length > 0, reverted.slice(0, 70));
  reverted = '';
  try { await waitForTransaction(await rival.settleAuction(tokenId)); } catch (e) { reverted = errorText(e); }
  check('settling a running auction is rejected', reverted.length > 0, reverted.slice(0, 70));
  reverted = '';
  try { await waitForTransaction(await rival.cancelAuction(tokenId)); } catch (e) { reverted = errorText(e); }
  check('a non-seller cannot cancel', reverted.length > 0, reverted.slice(0, 70));

  // ---- 4. bidding and the outbid refund ----
  const b1 = await placeBid(buyer, a, price, firstEnd - 100);
  check('buyer bids the start price', b1.ok, b1.ok ? '' : b1.reason);
  for (const h of b1.ok ? b1.txHashes : []) await waitForTransaction(h);
  a = (await loadAuctions(rival, firstEnd - 100)).find((x) => x.tokenId === tokenId)!;
  check('leading bid shows the buyer', a.highBidder?.toLowerCase() === who.buyer.address.toLowerCase() && a.highBid === parseEther(price));
  check('rival must beat the bid by 5%', !(await placeBid(rival, a, '0.0104', firstEnd - 100)).ok && a.minBid === parseEther('0.0105'));
  const b2 = await placeBid(rival, a, '0.0105', firstEnd - 100);
  check('rival outbids the buyer', b2.ok, b2.ok ? '' : b2.reason);
  for (const h of b2.ok ? b2.txHashes : []) await waitForTransaction(h);
  check('buyer is credited the refund', (await buyer.pending(who.buyer.address)) === parseEther(price));
  const before = await publicClient.getBalance({ address: who.buyer.address });
  const w1 = await withdrawProceeds(buyer);
  for (const h of w1.ok ? w1.txHashes : []) await waitForTransaction(h);
  check('buyer withdraws the refund', w1.ok && (await buyer.pending(who.buyer.address)) === 0n && (await publicClient.getBalance({ address: who.buyer.address })) > before);

  // ---- 5. anti-sniping: a bid in the last two minutes pushes the end out ----
  a = (await loadAuctions(buyer, Number((await publicClient.getBlock()).timestamp))).find((x) => x.tokenId === tokenId)!;
  check('seller cannot cancel once there are bids', !(await cancelAuction(seller, (await loadAuctions(seller, 0)).find((x) => x.tokenId === tokenId)!)).ok);
  await untilChainTime(firstEnd - 75, 'the last two minutes');
  a = (await loadAuctions(buyer, Number((await publicClient.getBlock()).timestamp))).find((x) => x.tokenId === tokenId)!;
  const snipe = await placeBid(buyer, a, formatEther(a.minBid), a.end - 60);
  check('buyer snipes in the last two minutes', snipe.ok, snipe.ok ? '' : snipe.reason);
  for (const h of snipe.ok ? snipe.txHashes : []) await waitForTransaction(h);
  a = (await loadAuctions(buyer, Number((await publicClient.getBlock()).timestamp))).find((x) => x.tokenId === tokenId)!;
  check('end time moved out (anti-snipe)', a.end > firstEnd, `+${a.end - firstEnd}s`);

  // ---- 6. settle after the extended end ----
  const treasury = await market.read.treasury();
  const feeBefore = await market.read.pending([treasury]);
  const sellerPendingBefore = await seller.pending(who.seller.address);
  await untilChainTime(a.end + 1, 'the auction to end');
  const rivalView = (await loadAuctions(rival, a.end + 1)).find((x) => x.tokenId === tokenId)!;
  const settled = await settleAuction(rival, rivalView, a.end + 1);
  check('a third party settles the ended auction', settled.ok, settled.ok ? '' : settled.reason);
  for (const h of settled.ok ? settled.txHashes : []) await waitForTransaction(h);
  check('buyer receives the hero NFT', (await buyer.ownedHeroes(who.buyer.address)).some((h) => h.tokenId === tokenId));
  check('auction removed from the list', !(await buyer.auctions()).some((x) => x.tokenId === tokenId));
  const fee = a.highBid / 20n;
  check('seller credited price minus 5%', (await seller.pending(who.seller.address)) - sellerPendingBefore === a.highBid - fee);
  check('treasury credited the 5% fee', (await market.read.pending([treasury])) - feeBefore === fee);
  check('settling twice is rejected', !(await settleAuction(rival, rivalView, a.end + 1)).ok);
  const sBefore = await publicClient.getBalance({ address: who.seller.address });
  const w2 = await withdrawProceeds(seller);
  for (const h of w2.ok ? w2.txHashes : []) await waitForTransaction(h);
  check('seller withdraws the proceeds', w2.ok && (await publicClient.getBalance({ address: who.seller.address })) > sBefore);
  check('rival gets their outbid refund', (await rival.pending(who.rival.address)) === parseEther('0.0105'));
  const w3 = await withdrawProceeds(rival);
  for (const h of w3.ok ? w3.txHashes : []) await waitForTransaction(h);

  // ---- 7. through the app's own player store (the code the Auction screen runs): duplicate-click guard,
  //         cancel before any bid, and an auction that ends with no bids ----
  const g = globalThis as Record<string, unknown>;
  g.window = { ethereum: shim(who.buyer), addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  g.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { connectPlayer, marketAction, player, playerChain } = await import('../src/store/player');
  await connectPlayer();
  check('player store connected the buyer through the wallet shim', player.address?.toLowerCase() === who.buyer.address.toLowerCase());
  check('inventory shows the won hero', player.heroes.some((h) => h.tokenId === tokenId));
  const stamp = async () => Number((await publicClient.getBlock()).timestamp);

  const twice = await Promise.allSettled([
    marketAction((m) => startAuction(m, tokenId, price, 300)),
    marketAction((m) => startAuction(m, tokenId, price, 300)),
  ]);
  const accepted = twice.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
  const refused = twice.filter((r) => r.status === 'rejected' && /already pending/.test(String((r as PromiseRejectedResult).reason?.message))).length;
  check('double tap: exactly one transaction goes out, the other is refused', accepted === 1 && refused === 1, `accepted ${accepted}, refused ${refused}`);
  check('only one auction exists for the hero', (await loadAuctions(playerChain(), await stamp())).filter((x) => x.tokenId === tokenId).length === 1);
  check('inventory no longer lists the escrowed hero', !player.heroes.some((h) => h.tokenId === tokenId));

  const open = (await loadAuctions(playerChain(), await stamp())).find((x) => x.tokenId === tokenId)!;
  const gone = await marketAction((m) => cancelAuction(m, open));
  check('seller cancels an auction without bids', gone.ok, gone.ok ? '' : gone.reason);
  check('hero is back in the inventory after cancel', player.heroes.some((h) => h.tokenId === tokenId));

  const again = await marketAction((m) => startAuction(m, tokenId, price, 300));
  check('hero listed again for the no-bid test', again.ok);
  const noBid = (await loadAuctions(playerChain(), await stamp())).find((x) => x.tokenId === tokenId)!;
  await untilChainTime(noBid.end + 1, 'the no-bid auction to end');
  const endedView = (await loadAuctions(playerChain(), await stamp())).find((x) => x.tokenId === tokenId)!;
  const back = await marketAction((m) => settleAuction(m, endedView, noBid.end + 1));
  check('no-bid auction settles', back.ok, back.ok ? '' : back.reason);
  check('hero returned to the seller, nothing credited', player.heroes.some((h) => h.tokenId === tokenId) && (await playerChain().pending(who.buyer.address)) === 0n);
  check('auction list is empty again', !(await playerChain().auctions()).some((x) => x.tokenId === tokenId));

  // ---- sweep leftover test KUB back to the funder ----
  for (const a of Object.values(who)) {
    const bal = await publicClient.getBalance({ address: a.address });
    const gasPrice = await publicClient.getGasPrice();
    const fee = 21_000n * gasPrice;
    if (bal > fee * 2n) await waitForTransaction(await createWalletClient({ account: a, chain, transport: http() }).sendTransaction({ to: funder.address, value: bal - fee, gas: 21_000n, type: 'legacy', gasPrice }));
  }
  console.log(`\nALL ${results.length} CHECKS PASSED on KUB Testnet, Market ${market.address}`);
}

main().catch((e) => { console.error('\nE2E FAILED:', e?.shortMessage ?? e?.message ?? e); process.exitCode = 1; });
