import { getAddress, type Address, type EIP1193Provider } from 'viem';
import { chain, contracts } from './config';

type Announcement = { info: { rdns: string }; provider: EIP1193Provider };
type Injected = EIP1193Provider & { isMetaMask?: boolean; providers?: Injected[] };

// Reown (WalletConnect) project id. Needed only to reach KUB Wallet from a normal browser; set in .env or Vercel.
const projectId = (import.meta as ImportMeta & { env?: { VITE_WALLETCONNECT_PROJECT_ID?: string } }).env?.VITE_WALLETCONNECT_PROJECT_ID;
const KUB_WALLET_EXPLORER_ID = '014d1c4aaa277b04791ac27433485d1440a6aabbcb6b8228719ed1574eac4472';

/** QR code on desktop, deep link on mobile. KUB Wallet offers only KUB Mainnet over WalletConnect. */
async function connectWalletConnect() {
  const { EthereumProvider } = await import('@walletconnect/ethereum-provider');
  const wc = await EthereumProvider.init({
    projectId: projectId!,
    chains: [chain.id],
    showQrModal: true,
    qrModalOptions: { explorerRecommendedWalletIds: [KUB_WALLET_EXPLORER_ID] },
    rpcMap: { [chain.id]: chain.rpcUrls.default.http[0] }, // reads use the public RPC, not the wallet
    customStoragePrefix: 'kubwallet',
    metadata: {
      name: 'Brass Hours Duel', description: 'A clockwork card duel on KUB Chain',
      url: window.location.origin, icons: [`${window.location.origin}/favicon.ico`],
    },
  });
  // init() restores a saved session; pair again only when there is none or it ran out.
  if (!wc.session || wc.session.expiry * 1000 < Date.now()) await wc.connect();
  return { provider: wc as unknown as EIP1193Provider, close: () => wc.disconnect() };
}

export class WalletNotFound extends Error {
  constructor() { super('No browser wallet detected.'); }
}

async function findBrowserWallet() {
  const discovered: Announcement[] = [];
  const injected = () => (window as Window & { ethereum?: Injected }).ethereum;
  const announce = (event: Event) => {
    const detail = (event as CustomEvent<Announcement>).detail;
    if (detail?.info?.rdns && typeof detail.provider?.request === 'function') discovered.push(detail);
  };
  window.addEventListener('eip6963:announceProvider', announce);
  try {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    // Some in-app wallets announce on a later task or inject window.ethereum late.
    if (!discovered.length && !injected()?.request) {
      await new Promise(resolve => setTimeout(resolve, 350));
      if (!discovered.length) window.dispatchEvent(new Event('eip6963:requestProvider'));
    }
  } finally {
    window.removeEventListener('eip6963:announceProvider', announce);
  }
  const legacy = injected();
  // KUB Wallet first on every network (the brief's wallet), then MetaMask, then any other EIP-6963 wallet
  const preferred = ['com.kubwallet', 'io.metamask'];
  const providers = legacy?.providers?.filter(p => typeof p?.request === 'function') ?? [];
  return preferred.map((rdns) => discovered.find((wallet) => wallet.info.rdns === rdns)?.provider)
    .find(Boolean) ?? discovered[0]?.provider ?? providers.find(p => p.isMetaMask) ?? providers[0]
    ?? (typeof legacy?.request === 'function' ? legacy : undefined);
}

export async function connectWallet() {
  if (!contracts) throw new Error(`Ranked play is unavailable on ${chain.name} until the contract is deployed.`);
  let close: (() => Promise<void>) | undefined;
  let wallet = await findBrowserWallet();
  if (!wallet) {
    if (chain.id !== 96 || !projectId?.trim()) throw new WalletNotFound();
    ({ provider: wallet, close } = await connectWalletConnect());
  }
  try {
    const accounts = await wallet.request({ method: 'eth_requestAccounts' });
    if (!accounts[0]) throw new Error('No wallet account was shared.');
    await ensureNetwork(wallet);
    const address = getAddress(accounts[0]);
    await checkWallet(wallet, address);
    return { provider: wallet, address, close };
  } catch (error) {
    void close?.().catch(() => undefined); // do not leave a half-made session behind
    throw error;
  }
}

async function ensureNetwork(provider: EIP1193Provider) {
  if (Number(await provider.request({ method: 'eth_chainId' })) === chain.id) return;
  const chainId = `0x${chain.id.toString(16)}` as const;
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [{
        chainId, chainName: chain.name, nativeCurrency: chain.nativeCurrency,
        rpcUrls: [...chain.rpcUrls.default.http], blockExplorerUrls: [chain.blockExplorers.default.url],
      }],
    });
    if (Number(await provider.request({ method: 'eth_chainId' })) !== chain.id) {
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
    }
  }
  if (Number(await provider.request({ method: 'eth_chainId' })) !== chain.id) {
    throw new Error(`Switch your wallet to ${chain.name} and reconnect.`);
  }
}

export async function checkWallet(provider: EIP1193Provider, address: Address) {
  const [accounts, chainId] = await Promise.all([
    provider.request({ method: 'eth_accounts' }),
    provider.request({ method: 'eth_chainId' }),
  ]);
  if (!accounts[0]) throw Object.assign(new Error('Wallet account access is required.'), {code:4100});
  if (accounts[0].toLowerCase() !== address.toLowerCase()) throw new Error('Wallet account changed. Reconnect to continue.');
  if (Number(chainId) !== chain.id) throw new Error(`Switch your wallet to ${chain.name} and reconnect.`);
  return accounts[0];
}

/** Only from an explicit permission review. Never resubmit a payment here. */
export async function reviewWalletAccess(provider: EIP1193Provider, address: Address) {
  try {
    await provider.request({ method:'wallet_requestPermissions', params:[{eth_accounts:{}}] });
  } catch (error) {
    const code = (error as {code?:number})?.code;
    if (code !== 4200 && code !== -32601) throw error;
    await provider.request({method:'eth_requestAccounts'});
  }
  await ensureNetwork(provider);
  await checkWallet(provider, address);
}
