import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectWallet, WalletNotFound } from './wallet';

vi.mock('./config', () => ({ chain: { id: 25925, name: 'KUB Testnet' }, contracts: {} }));

const address = '0x0000000000000000000000000000000000000001';
function wallet() {
  return {
    request: vi.fn(async ({method}: {method:string}) => {
      if (method === 'eth_requestAccounts') return [address];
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
    expect(provider.request.mock.calls.map(([arg]) => arg.method)).toEqual(['eth_requestAccounts','eth_chainId']);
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
});
