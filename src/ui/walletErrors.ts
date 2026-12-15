type WalletError = {
  code?: number;
  name?: string;
  shortMessage?: string;
  message?: string;
  details?: string;
  cause?: WalletError;
  data?: {originalError?: WalletError};
};

function inspectWalletError(error: unknown) {
  const root = error as WalletError | undefined;
  const errors: WalletError[] = [];
  for (let current = root; current && errors.length < 8; current = current.cause ?? current.data?.originalError) errors.push(current);
  const details = errors.flatMap((item) => [item.name, item.shortMessage, item.message, item.details]).join(' ');
  const cancelled = errors.some(item => Number(item.code) === 4001) || /UserRejected|user rejected/i.test(details);
  const denied = !cancelled && (errors.some(item => Number(item.code) === 4100)
    || /requested (account and\/or method|method and\/or account) has not been authorized/i.test(details));
  return {root,errors,details,cancelled,denied};
}

export const needsPermissionReview = (error: unknown) => inspectWalletError(error).denied;

export function errorText(error: unknown): string {
  const {root,errors,details,cancelled,denied} = inspectWalletError(error);
  if (cancelled) return 'Wallet request cancelled.';
  if (denied) return 'Check account and network permissions for this site in your wallet, then reconnect.';
  if (errors.some(item => item.code === -32002)) return 'A wallet request is already open. Check your wallet.';
  if (errors.some((item) => item.code === 4900 || item.code === 4901)) return 'Wallet disconnected. Reconnect to continue.';
  if (/insufficient funds|insufficient balance|InsufficientFunds/i.test(details)) return 'Not enough KUB for this payment or gas. Check your wallet balance.';
  if (/TooFast|0x73e6dcff/i.test(details)) return 'The ranked result is queued. Wait a moment, then try saving again.';
  if (/EntropyUnderfunded|0x3212b20d/i.test(details)) return 'The chest service is low on funds. Your chest stays in your inventory.';
  if (/NoChest\b|0xeafb2728/i.test(details)) return 'No chests are available. Refresh your inventory.';
  if (/ChestsFull|0x7d53af8c/i.test(details)) return 'Your chest inventory is full. Open a chest first.';
  if (/BidTooLow|0xa0d26eb6/i.test(details)) return 'Someone bid first. Reopen the auction and bid at least the new minimum.';
  if (/AuctionEnded|0xa0e92984/i.test(details)) return 'This auction has ended. Settle it instead.';
  if (/AuctionRunning|0xec25d029/i.test(details)) return 'This auction has not ended yet. Try again in a moment.';
  if (/HasBids|0xc8e6b38f/i.test(details)) return 'Someone has already bid, so this auction cannot be cancelled.';
  if (/InvalidAuction|0x21562160/i.test(details)) return 'This auction is no longer available. Refresh the list.';
  if (/timeout|network request|fetch failed|http request|429|rate limit/i.test(details)) return 'KUB connection interrupted. Try again or resume the pending transaction.';
  return (root?.shortMessage ?? root?.message ?? 'Something went wrong. Please try again.').slice(0, 200);
}
