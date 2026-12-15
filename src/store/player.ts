import { formatEther, formatUnits, type Address, type Hex } from 'viem';
import { chain as network, contracts } from '../chain/config';
import {
  getAccount, getChainContracts, getLeaderboard, MissingChestEventError,
  TransactionRevertedError, verifyChestPurchase, waitForTransaction, type Payment,
} from '../chain/contracts';
import { createGameChain } from '../chain/gameChain';
import { connectWallet, reviewWalletAccess } from '../chain/wallet';
import { ResultQueue } from '../game/modes';

type Wallet = Awaited<ReturnType<typeof connectWallet>>;
type Adapter = ReturnType<typeof createGameChain>;
type PendingChest = { kind: 'open' | 'buy'; hash: Hex; stepHash?: Hex };
type Connection = Wallet & { adapter: Adapter };
type Price = { KUB: string; USDT: string };
export type ChestOutcome = { kind: 'buy' } | { kind: 'open'; heroType: number };

export const player = {
  address: null as Address | null,
  account: null as Awaited<ReturnType<typeof getAccount>> | null,
  heroes: [] as Awaited<ReturnType<Adapter['ownedHeroes']>>,
  chestPrice: null as Price | null,
  accountPrice: null as Price | null,
  maxChests: null as number | null,
  loading: false,
  busy: false,
  error: '',
  pending: null as PendingChest | null,
};

let connected: Connection | null = null;
let stopWatching: (() => void) | undefined;
let sync = 0;
const listeners = new Set<() => void>();
const queues = new Map<string, ResultQueue>();
const pendingByWallet = new Map<string, PendingChest | null>();
const publish = () => listeners.forEach((listener) => listener());

export function watchPlayer(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const storageKey = (address: Address) => `bhd.chest.${network.id}.${contracts?.game}.${address.toLowerCase()}`;
const isHash = (hash: unknown): hash is Hex => typeof hash === 'string' && /^0x[0-9a-f]{64}$/i.test(hash);
function readPending(address: Address) {
  const key = storageKey(address);
  if (pendingByWallet.has(key)) return pendingByWallet.get(key) ?? null;
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as PendingChest | null;
    if (value && (value.kind === 'open' || value.kind === 'buy') && isHash(value.hash) &&
        (value.stepHash === undefined || isHash(value.stepHash))) return value;
  } catch { /* Storage can be unavailable in a wallet browser. */ }
  return null;
}

function remember(address: Address, pending: PendingChest | null) {
  const key = storageKey(address);
  pendingByWallet.set(key, pending);
  try {
    if (pending) localStorage.setItem(key, JSON.stringify(pending));
    else localStorage.removeItem(key);
  } catch { /* Still recoverable during this browser session. */ }
  if (player.address === address) {
    player.pending = pending;
    publish();
  }
}

function disconnect(message = '') {
  void connected?.close?.().catch(() => undefined); // ends a WalletConnect session; injected wallets have nothing to close
  stopWatching?.();
  stopWatching = undefined;
  connected = null;
  ++sync;
  Object.assign(player, {
    address: null, account: null, heroes: [], accountPrice: null, chestPrice: null,
    maxChests: null, pending: null, loading: false, error: message,
  });
  publish();
}

export function disconnectPlayer() { disconnect(); }

function requireConnection() {
  if (!connected) throw new Error('Connect your wallet first.');
  return connected;
}

export function playerChain() { return requireConnection().adapter; }

export function walletQueue(address: Address) {
  const key = address.toLowerCase();
  let queue = queues.get(key);
  if (!queue) {
    queue = ResultQueue.forWallet(address, `${network.id}.${contracts?.game}`);
    queues.set(key, queue);
  }
  return queue;
}

async function exclusive<T>(work: () => Promise<T>) {
  if (player.busy) throw new Error('A wallet action is already pending.');
  player.busy = true;
  publish();
  try {
    return await work();
  } finally {
    player.busy = false;
    publish();
  }
}

export function connectPlayer() {
  return exclusive(async () => {
    if (connected) return refreshPlayer();
    const wallet = await connectWallet();
    const connection: Connection = { ...wallet, adapter: createGameChain(wallet.provider, wallet.address, () => {
      if (connected !== connection) throw new Error('Wallet changed. Reconnect to continue.');
    }) };
    connected = connection;
    player.address = wallet.address;
    player.pending = readPending(wallet.address);
    const changed = (accounts: Address[]) => {
      if (accounts[0]?.toLowerCase() !== wallet.address.toLowerCase()) disconnect('Wallet account changed. Reconnect to continue.');
    };
    const switched = (id: string) => {
      if (Number(id) !== network.id) disconnect(`Connect on ${network.name} to continue.`);
    };
    const disconnected = () => disconnect('Wallet disconnected. Reconnect to continue.');
    wallet.provider.on?.('accountsChanged', changed);
    wallet.provider.on?.('chainChanged', switched);
    wallet.provider.on?.('disconnect', disconnected);
    stopWatching = () => {
      wallet.provider.removeListener?.('accountsChanged', changed);
      wallet.provider.removeListener?.('chainChanged', switched);
      wallet.provider.removeListener?.('disconnect', disconnected);
    };
    await refreshPlayer();
  });
}

const price = ([kub, usdt]: readonly [bigint, bigint]): Price =>
  ({ KUB: formatEther(kub), USDT: formatUnits(usdt, 6) });

export async function refreshPlayer() {
  if (!connected) return;
  const { address, adapter } = connected;
  const read = ++sync;
  player.loading = true;
  player.error = '';
  publish();
  try {
    const { game } = getChainContracts();
    const [account, heroes, chestPrice, accountPrice, maxChests] = await Promise.all([
      getAccount(address), adapter.ownedHeroes(address), game.read.chestPrice(), game.read.accountPrice(), game.read.MAX_CHESTS(),
    ]);
    if (read !== sync) return;
    Object.assign(player, { account, heroes, chestPrice: price(chestPrice), accountPrice: price(accountPrice), maxChests });
  } catch {
    if (read === sync) player.error = 'Could not refresh KUB data. Try again.';
  } finally {
    if (read === sync) {
      player.loading = false;
      publish();
    }
  }
}

export const readLeaders = getLeaderboard;

export function reviewPlayerAccess(expected: Address) {
  return exclusive(async () => {
    const current = requireConnection();
    if (current.address !== expected) throw new Error('Wallet changed. Reconnect to continue.');
    await reviewWalletAccess(current.provider, expected);
    if (current !== connected) throw new Error('Wallet changed. Reconnect to continue.');
    await refreshPlayer();
  });
}

async function confirmedWrite(send: (adapter: Adapter) => Promise<Hex>) {
  return exclusive(async () => {
    const { adapter } = requireConnection();
    const hash = await send(adapter);
    const receipt = await waitForTransaction(hash);
    await refreshPlayer();
    return receipt.transactionHash;
  });
}

/** Market and auction actions: one wallet action at a time, wait for every transaction, then refresh the heroes. */
export function marketAction<R extends { ok: boolean; txHashes?: Hex[] }>(run: (adapter: Adapter) => Promise<R>) {
  return exclusive(async () => {
    const { adapter } = requireConnection();
    const result = await run(adapter);
    if (result.ok) for (const hash of result.txHashes ?? []) await waitForTransaction(hash);
    await refreshPlayer();
    return result;
  });
}

export const createAccount = (payment: Payment) => confirmedWrite((adapter) => adapter.createAccount(payment));
export const saveDefense = (deck: number[]) => confirmedWrite((adapter) => adapter.setDefenseDeck(deck));

export function saveRankedResults(address: Address) {
  return exclusive(async () => {
    const { adapter, address: current } = requireConnection();
    if (address !== current) throw new Error('Reconnect the wallet that played this match.');
    const hash = await walletQueue(address).flush(adapter);
    await refreshPlayer();
    return hash;
  });
}

function chestAction(start?: { kind: 'open' } | { kind: 'buy'; payment: Payment }) {
  return exclusive(async (): Promise<ChestOutcome> => {
    const { address, adapter } = requireConnection();
    let pending = readPending(address);
    if (start && pending) throw new Error('Resume the submitted chest transaction first.');
    if (start) {
      const hash = await (start.kind === 'open' ? adapter.requestChest() : adapter.buyChest(start.payment));
      pending = { kind: start.kind, hash };
      remember(address, pending);
    }
    if (!pending) throw new Error('No chest transaction to resume.');
    const current = pending;
    const confirmPendingStep = async () => {
      if (!current.stepHash) return;
      try {
        await waitForTransaction(current.stepHash);
      } catch (error) {
        if (!(error instanceof TransactionRevertedError)) throw error;
        delete current.stepHash;
        remember(address, current);
        throw error;
      }
      delete current.stepHash;
      remember(address, current);
    };
    let checkingStep = false;
    try {
      if (current.kind === 'buy') {
        verifyChestPurchase(await waitForTransaction(current.hash), address);
        remember(address, null);
        return { kind: 'buy' };
      }
      checkingStep = Boolean(current.stepHash);
      await confirmPendingStep();
      checkingStep = false;
      const reward = await adapter.resumeChest(current.hash, async (send) => {
        current.stepHash = await send();
        remember(address, current);
        await confirmPendingStep();
      });
      remember(address, null);
      return { kind: 'open', heroType: reward.heroType };
    } catch (error) {
      // A confirmed failure of the original action is safe to start over.
      if (!checkingStep && (error instanceof TransactionRevertedError || error instanceof MissingChestEventError)) remember(address, null);
      throw error;
    } finally {
      await refreshPlayer();
    }
  });
}

export const openChest = () => chestAction({ kind: 'open' });
export const buyChest = (payment: Payment) => chestAction({ kind: 'buy', payment });
export const resumeChest = () => chestAction();
