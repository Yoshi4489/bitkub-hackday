// Create account: a one-time fee in KUB or USDT unlocks ranked play and the 6 starter heroes.
import Phaser from 'phaser';
import { C, MUTED, W, button, header, heroCard, label, withWallet } from '../ui/ui';
import { chain, type Token } from '../store/chain-stub';
import { STARTERS } from '../store/session';
import { ACCOUNT_FEE } from '../config';

export class CreateAccount extends Phaser.Scene {
  constructor() {
    super('CreateAccount');
  }

  create() {
    header(this, 'Create account');
    label(this, W / 2, 175, 'A one-time fee unlocks ranked play, PVP, chests and these 6 starter heroes.', 26, MUTED, W - 100);
    STARTERS.forEach((heroId, i) => {
      heroCard(this, 160 + (i % 3) * 200, 330 + Math.floor(i / 3) * 190, heroId, { w: 160, h: 170 });
    });
    label(this, W / 2, 650, 'Not a deposit: the fee is not refundable, and the game never holds your balance.', 22, MUTED, W - 100);

    button(this, W / 2, 760, `Pay ${ACCOUNT_FEE.KUB} KUB`, () => this.pay('KUB'), { w: 560 });
    button(this, W / 2, 870, `Pay ${ACCOUNT_FEE.USDT} USDT`, () => this.pay('USDT'), { w: 560, color: C.good });
    label(this, W / 2, 940, 'USDT asks you to confirm twice: approve, then pay.', 22, MUTED);
    button(this, W / 2, 1050, 'Back', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight });
  }

  private async pay(token: Token) {
    const ok = await withWallet(this, () => chain.createAccount(token).then(() => true));
    if (ok) this.scene.start('Lobby', { toast: 'Account created. Welcome to the ladder!' });
  }
}
