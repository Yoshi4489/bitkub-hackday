import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectWallet, reviewWalletAccess, WalletNotFound } from './wallet';
import type { EIP1193Provider } from 'viem';

vi.mock('./config', () => ({ chain: { id: 25925, name: 'KUB Testnet' }, contracts: {} }));

const address = '0x0000000000000000000000000000000000000001';
function wallet() {
  return {
    request: vi.fn(async ({method}: {method:string}): Promise<string | string[]> => {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [address];
      if (method === 'eth_chainId') return '0x6545';
      throw new Error('Unexpected request ' + method);
    }),
  };
}

function announce(provider: ReturnType<typeof wallet>, rdns: string) {
  window.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'), {
    detail: { info: { rdns }, provider },
  }));
}

describe('browser wallet connection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('opens the setup path without a wallet and allows a later retry', async () => {
    const first = expect(connectWallet()).rejects.toBeInstanceOf(WalletNotFound);
    await vi.advanceTimersByTimeAsync(400);
    await first;
    const provider = wallet();
    Object.assign(window,{ ethereum: provider });
    expect((await connectWallet()).provider).toBe(provider);
  });

  it('waits for asynchronous discovery and only requests account and chain', async () => {
    const provider = wallet();
    window.addEventListener('eip6963:requestProvider', () => setTimeout(() => announce(provider,'io.metamask'),80));
    const connection = connectWallet();
    await vi.advanceTimersByTimeAsync(400);
    expect((await connection).address).toBe(address);
    expect(provider.request.mock.calls.map(([arg]) => arg.method)).toEqual(['eth_requestAccounts','eth_chainId','eth_accounts','eth_chainId']);
  });

  it('prefers KUB Wallet by rdns when both wallets are available', async () => {
    const kub = wallet(), other = wallet();
    window.addEventListener('eip6963:requestProvider', () => {
      announce(other,'io.metamask');
      announce(kub,'com.kubwallet');
    });
    expect((await connectWallet()).provider).toBe(kub);
    expect(other.request).not.toHaveBeenCalled();
  });

  it('does not retry an account request the player cancelled', async () => {
    const provider = wallet();
    provider.request.mockRejectedValueOnce({code:4001});
    Object.assign(window,{ ethereum: provider });
    await expect(connectWallet()).rejects.toMatchObject({code:4001});
    expect(provider.request).toHaveBeenCalledTimes(1);
  });

  it('reviews access separately without requesting a signature or payment', async () => {
    const provider = wallet();
    provider.request.mockResolvedValueOnce([]);
    await reviewWalletAccess(provider as unknown as EIP1193Provider,address);
    expect(provider.request).toHaveBeenNthCalledWith(1,{method:'wallet_requestPermissions',params:[{eth_accounts:{}}]});
    expect(provider.request.mock.calls.map(([arg]) => arg.method)).toEqual(['wallet_requestPermissions','eth_chainId','eth_accounts','eth_chainId']);
  });

  it('uses the standard accounts request only if permissions are unsupported', async () => {
    const provider = wallet();
    provider.request.mockRejectedValueOnce({code:-32601});
    await reviewWalletAccess(provider as unknown as EIP1193Provider,address);
    expect(provider.request).toHaveBeenNthCalledWith(2,{method:'eth_requestAccounts'});
  });

  it('does not reopen a denied permission prompt', async () => {
    const provider = wallet();
    provider.request.mockRejectedValueOnce({code:4001});
    await expect(reviewWalletAccess(provider as unknown as EIP1193Provider,address)).rejects.toMatchObject({code:4001});
    expect(provider.request).toHaveBeenCalledTimes(1);
  });

  it('does not bind a cached account to a different account after switching chains', async () => {
    const provider = wallet();
    provider.request.mockResolvedValueOnce([address]).mockResolvedValueOnce('0x1')
      .mockResolvedValueOnce([]).mockResolvedValueOnce('0x6545')
      .mockResolvedValueOnce(['0x0000000000000000000000000000000000000002']);
    Object.assign(window,{ethereum:provider});
    await expect(connectWallet()).rejects.toThrow(/account changed/);
  });
});
