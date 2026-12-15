import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAddress, toHex, type EIP1193Provider } from 'viem';
import { chain, contracts } from './config';
import { createChainActions, publicClient } from './contracts';

const sender = '0xabcdef012345678901234567890123456789abcd';

function setup(accounts = [sender], network = chain.id as number) {
  const request = vi.fn(async ({method}: {method:string}) => {
    if (method === 'eth_accounts') return accounts;
    if (method === 'eth_chainId') return toHex(network);
    if (method === 'eth_sendTransaction') throw {code:4100};
    throw new Error('Unexpected wallet method ' + method);
  });
  vi.spyOn(publicClient,'getGasPrice').mockResolvedValue(123n);
  vi.spyOn(publicClient,'readContract').mockImplementation(async ({functionName}) => {
    if (functionName === 'accountPrice') return [17n,25n];
    if (functionName === 'allowance') return 0n;
    throw new Error('Unexpected contract read ' + functionName);
  });
  const actions = createChainActions({request} as unknown as EIP1193Provider,getAddress(sender));
  return {actions,request};
}

describe('account payment authorization', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('uses the exact authorized sender and never resends a blocked KUB payment', async () => {
    const {actions,request} = setup();
    await expect(actions.createAccount('KUB')).rejects.toMatchObject({code:4100});
    expect(request.mock.calls.map(([arg]) => arg.method)).toEqual(['eth_accounts','eth_chainId','eth_sendTransaction']);
    expect(request).toHaveBeenLastCalledWith({
      method:'eth_sendTransaction',
      params:[{from:sender,to:contracts!.game,chainId:toHex(chain.id),type:'0x0',gasPrice:'0x7b',value:'0x11',data:expect.any(String)}],
    });
  });

  it('does not repeat a blocked USDT approval or advance to payment', async () => {
    const {actions,request} = setup();
    await expect(actions.createAccount('USDT')).rejects.toMatchObject({code:4100});
    expect(request.mock.calls.map(([arg]) => arg.method)).toEqual(['eth_accounts','eth_chainId','eth_sendTransaction']);
    expect(request).toHaveBeenLastCalledWith({method:'eth_sendTransaction',params:[expect.objectContaining({to:contracts!.usdt})]});
  });

  it('never sends if access is gone, the wallet changed or the network differs', async () => {
    for (const [accounts,network] of [[[],chain.id], [['0x0000000000000000000000000000000000000001'],chain.id], [[sender],1]] as const) {
      const {actions,request} = setup([...accounts],network);
      await expect(actions.createAccount('KUB')).rejects.toThrow();
      expect(request.mock.calls.some(([arg]) => arg.method === 'eth_sendTransaction')).toBe(false);
    }
  });
});
