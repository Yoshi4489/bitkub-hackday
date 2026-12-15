// Opponent picker for async PVP: another player's saved defense deck, run by the scripted AI.
import Phaser from 'phaser';
import { C, MUTED, W, button, header, label, toast } from '../ui/ui';
import { chain, type Opponent } from '../store/chain-stub';
import { session, shortAddr } from '../store/session';

export class Opponents extends Phaser.Scene {
  constructor() {
    super('Opponents');
  }

  create() {
    header(this, 'Pick a rival', 'You play against their saved defense deck');
    const loading = label(this, W / 2, 300, 'Loading rivals…', 28, MUTED);
    button(this, W / 2, 1180, 'Back', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight });
    if (chain.defenseDeck.length !== 8) {
      label(this, W / 2, 160, 'Tip: save your own defense deck in Team so others can challenge you.', 20, '#ffcc80');
    }
    chain.opponents().then((list) => {
      if (!this.scene.isActive()) return;
      loading.destroy();
      list.forEach((o, i) => this.row(o, 260 + i * 130));
    }).catch(() => toast(this, 'Could not load rivals. Try again.'));
  }

  private row(o: Opponent, y: number) {
    const bg = this.add.rectangle(W / 2, y, W - 60, 110, C.panel).setStrokeStyle(2, C.panelLight).setInteractive({ useHandCursor: true });
    label(this, 70, y - 18, shortAddr(o.address) + (o.bot ? '  (bot)' : ''), 28).setOrigin(0, 0.5);
    label(this, 70, y + 22, `🏆 ${o.trophies}`, 22, MUTED).setOrigin(0, 0.5);
    label(this, W - 70, y, 'Fight ›', 30, '#ffcc80').setOrigin(1, 0.5);
    bg.on('pointerup', () => {
      session.mode = 'ranked-pvp';
      session.opponent = o;
      this.scene.start('Battle');
    });
  }
}
