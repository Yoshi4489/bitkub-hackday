// Create account: a one-time fee in KUB or USDT unlocks ranked play and the 6 starter heroes.
import Phaser from 'phaser';
import { C, MUTED, W, button, header, heroCard, label, showPlayerChanges, withWallet } from '../ui/ui';
import { connectPlayer, createAccount, player, refreshPlayer } from '../store/player';
import type { Payment } from '../chain/contracts';
import { STARTERS } from '../store/session';

export class CreateAccount extends Phaser.Scene {
  constructor() {
    super('CreateAccount');
  }

  create() {
    this.render();
    showPlayerChanges(this, () => this.render());
    if (player.address) void refreshPlayer();
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Create account');
    label(this, W / 2, 175, 'A one-time fee unlocks ranked play, PVP, chests and these 6 starter heroes.', 26, MUTED, W - 100);
    STARTERS.forEach((heroId, i) => {
      heroCard(this, 160 + (i % 3) * 200, 330 + Math.floor(i / 3) * 190, heroId, { w: 160, h: 170 });
    });
    label(this, W / 2, 650, 'Not a deposit: the fee is not refundable, and the game never holds your balance.', 22, MUTED, W - 100);

    if (!player.address) {
      button(this, W / 2, 790, 'Connect wallet', async () => {
        await withWallet(this, connectPlayer, 'Connecting wallet…');
        if (this.scene.isActive()) this.render();
      }, { w: 560, enabled: !player.busy });
    } else if (player.account?.hasAccount) {
      label(this, W / 2, 800, 'Your wallet already has an account.', 25);
    } else if (player.error) {
      button(this, W / 2, 790, 'Retry account check', () => { void refreshPlayer(); }, { w: 560 });
    } else {
      const enabled = Boolean(player.account && player.accountPrice && !player.loading && !player.busy);
      button(this, W / 2, 760, player.accountPrice ? `Pay ${player.accountPrice.KUB} KUB` : 'Checking fee…', () => this.pay('KUB'), { w: 560, enabled });
      button(this, W / 2, 870, player.accountPrice ? `Pay ${player.accountPrice.USDT} USDT` : 'Checking fee…', () => this.pay('USDT'), { w: 560, color: C.good, enabled });
      label(this, W / 2, 940, 'USDT may ask you to approve before paying.', 22, MUTED);
    }
    button(this, W / 2, 1050, 'Back', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight, enabled: !player.busy });
  }

  private async pay(token: Payment) {
    const wallet = player.address;
    const ok = await withWallet(this, () => createAccount(token));
    if (!this.scene.isActive()) return;
    if (ok && wallet === player.address && player.account?.hasAccount) this.scene.start('Lobby', { toast: 'Account created. Welcome to the ladder!' });
    else this.render();
  }
}
