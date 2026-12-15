import type Phaser from 'phaser';
import { chain } from '../chain/config';
import './walletHelp.css';

// The bundled QR opens this exact game in MetaMask Mobile. Never send players
// from a preview build to a different origin, or forward query strings or tokens.
const production = 'https://brass-hours-duel.vercel.app';

export function walletHelp(scene: Phaser.Scene): Promise<boolean> {
  const dialog = document.createElement('dialog');
  dialog.className = 'wallet-help';
  dialog.setAttribute('aria-labelledby', 'wallet-title');
  dialog.innerHTML = `
    <form method="dialog">
      <button class="dismiss" value="cancel" aria-label="Close">×</button>
      <div class="network"></div>
      <h2 id="wallet-title" tabindex="-1" autofocus>Connect wallet</h2>
      <p>No wallet detected in this browser.</p>
      <div class="handoff" hidden>
        <img alt="Scan to open this game in MetaMask Mobile" width="148" height="148">
        <p>Scan with your phone camera to open the game in MetaMask. Tap Connect wallet on your phone.</p>
      </div>
      <a class="open" rel="noreferrer">Open in MetaMask</a>
      <p class="mobile-tip">In the app, tap Connect wallet again.</p>
      <button type="button" class="copy">Copy game link</button>
      <input readonly hidden aria-label="Game link">
      <div class="extension">
        <p class="desktop">To play here, enable the <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">MetaMask extension</a> for this site, then retry.</p>
        <p class="phone">Need the app? <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">Get MetaMask</a></p>
        <button class="retry" value="retry">Retry connection</button>
      </div>
      <span role="status" aria-live="polite"></span>
    </form>`;
  const find = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  find('.network').textContent = chain.name + ' · ' + chain.id;
  const url = location.origin + location.pathname;
  const link = find<HTMLAnchorElement>('.open');
  if (location.protocol === 'https:') {
    link.href = 'https://link.metamask.io/dapp/' + location.host + location.pathname;
  } else {
    link.hidden = true;
    find('.mobile-tip').textContent = 'Paste the game link in your wallet browser, then tap Connect wallet.';
  }
  if (url === production + '/') {
    find('.handoff').hidden = false;
    find<HTMLImageElement>('.handoff img').src = '/metamask-game.svg';
  }
  const copy = find<HTMLButtonElement>('.copy');
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = 'Link copied';
      find('[role=status]').textContent = 'Paste it in the browser inside your wallet.';
    } catch {
      const input = find<HTMLInputElement>('input');
      input.value = url;
      input.hidden = false;
      input.select();
    }
  };
  return showDialog(scene,dialog,'retry');
}

export function walletPermissionHelp(scene: Phaser.Scene, address: string) {
  const dialog = document.createElement('dialog');
  dialog.className = 'wallet-help';
  dialog.setAttribute('aria-labelledby','permission-title');
  dialog.innerHTML = `
    <form method="dialog">
      <button class="dismiss" value="cancel" aria-label="Close">×</button>
      <div class="network"></div>
      <h2 id="permission-title" tabindex="-1" autofocus>Wallet access needed</h2>
      <p>Your wallet blocked this request. Check that this site can use the account and network shown here.</p>
      <p class="account"></p>
      <button class="retry" value="review">Review wallet access</button>
      <div class="extension">
        <p>Reviewing access does not send a payment. Return to the game to try again.</p>
        <p>If access is still blocked, disconnect this site in your wallet and reconnect.</p>
        <button value="cancel">Back to game</button>
      </div>
    </form>`;
  dialog.querySelector('.network')!.textContent = chain.name + ' · ' + chain.id;
  dialog.querySelector('.account')!.textContent = address;
  return showDialog(scene,dialog,'review');
}

function showDialog(scene: Phaser.Scene, dialog: HTMLDialogElement, action: string): Promise<boolean> {
  return new Promise(resolve => {
    const dismiss = () => dialog.close('cancel');
    dialog.onclose = () => {
      scene.events.off('shutdown',dismiss);
      dialog.remove();
      resolve(dialog.returnValue === action && scene.scene.isActive());
    };
    document.body.append(dialog);
    scene.events.once('shutdown',dismiss);
    dialog.showModal();
  });
}
