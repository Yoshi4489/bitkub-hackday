import { describe, expect, it } from 'vitest';
import { errorText } from './walletErrors';

describe('wallet feedback', () => {
  it('recognizes nested wallet rejection and disconnect errors', () => {
    expect(errorText({ cause: { cause: { code: 4001 } } })).toBe('Wallet request cancelled.');
    expect(errorText({ cause: { code: 4900 } })).toMatch(/Reconnect/);
  });

  it('distinguishes insufficient gas funds from RPC failures', () => {
    expect(errorText({ cause: { name: 'InsufficientFundsError' } })).toMatch(/Not enough KUB/);
    expect(errorText(new Error('HTTP request failed: 429'))).toMatch(/resume the pending transaction/);
  });

  it('reports the on-chain chest cap and an underfunded oracle', () => {
    expect(errorText(new Error('execution reverted: 0x7d53af8c'))).toMatch(/inventory is full/);
    expect(errorText(new Error('execution reverted: 0x3212b20d'))).toMatch(/stays in your inventory/);
  });

  it('explains auction reverts, by name or by raw selector', () => {
    expect(errorText(new Error('reverted with BidTooLow'))).toMatch(/Someone bid first/);
    expect(errorText(new Error('execution reverted: 0xa0e92984'))).toMatch(/has ended/);
    expect(errorText(new Error('execution reverted: 0xec25d029'))).toMatch(/not ended/);
    expect(errorText(new Error('execution reverted: 0xc8e6b38f'))).toMatch(/already bid/);
    expect(errorText(new Error('execution reverted: 0x21562160'))).toMatch(/no longer available/);
  });
});
