import { getAddress, type Address, type EIP1193Provider } from 'viem';
import { chain, contracts } from './config';

type Announcement = { info: { rdns: string }; provider: EIP1193Provider };
type Injected = EIP1193Provider & { isMetaMask?: boolean; providers?: Injected[] };

export async function connectWallet() {
  if (!contracts) throw new Error(`Ranked play is unavailable on ${chain.name} until the contract is deployed.`);
  const discovered: Announcement[] = [];
  const announce = (event: Event) => {
    const detail = (event as CustomEvent<Announcement>).detail;
    if (detail?.info?.rdns && typeof detail.provider?.request === 'function') discovered.push(detail);
  };
  window.addEventListener('eip6963:announceProvider', announce);
  try {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
  } finally {
    window.removeEventListener('eip6963:announceProvider', announce);
  }
  const injected = (window as Window & { ethereum?: Injected }).ethereum;
  // KUB Wallet first on every network (the brief's wallet), then MetaMask, then any other EIP-6963 wallet
  const preferred = ['com.kubwallet', 'io.metamask'];
  const provider = preferred.map((rdns) => discovered.find((wallet) => wallet.info.rdns === rdns)?.provider)
    .find(Boolean) ?? discovered[0]?.provider ?? injected?.providers?.find((wallet) => wallet.isMetaMask) ?? injected;
  if (!provider) throw new Error('Open the game in a wallet browser or install a supported browser wallet.');
  const accounts = await provider.request({ method: 'eth_requestAccounts' });
  if (!accounts[0]) throw new Error('No wallet account was shared.');
  await ensureNetwork(provider);
  return { provider, address: getAddress(accounts[0]) };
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
  if (accounts[0]?.toLowerCase() !== address.toLowerCase()) throw new Error('Wallet account changed. Reconnect to continue.');
  if (Number(chainId) !== chain.id) throw new Error(`Switch your wallet to ${chain.name} and reconnect.`);
}
