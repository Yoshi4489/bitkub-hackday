// Lobby: wallet status, rank and arena, play buttons, chests and the top 10.
import Phaser from 'phaser';
import { C, MUTED, W, button, header, label, tabBar, toast, withWallet } from '../ui/ui';
import { chain, type Leader } from '../store/chain-stub';
import { arenaFor, session, shortAddr, type Mode } from '../store/session';
import { CHEST_MAX, chestTotal, winsToNextChest } from '../store/chests';

export class Lobby extends Phaser.Scene {
  private leaders: Leader[] = [];

  constructor() {
    super('Lobby');
  }

  create(data: { toast?: string }) {
    this.render();
    if (data?.toast) toast(this, data.toast);
    chain.topTen().then((list) => {
      this.leaders = list;
      if (this.scene.isActive()) this.render();
    });
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Night Market Duel', 'Lane duel on KUB Chain');

    // Wallet row
    const who = chain.account ? `Wallet ${shortAddr(chain.account)}` : 'No wallet: Practice is free';
    label(this, chain.account ? W / 2 : 250, 155, who, 24, MUTED);
    if (!chain.account) {
      button(this, 600, 155, 'Connect', () => this.connect(), { w: 180, h: 60, size: 26, color: C.panelLight });
    }

    // Rank panel
    this.add.rectangle(W / 2, 270, W - 60, 150, C.panel).setStrokeStyle(2, C.panelLight);
    if (chain.hasAccount) {
      label(this, W / 2, 240, `🏆 ${chain.trophies}`, 44);
      label(this, W / 2, 298, `Arena: ${arenaFor(chain.trophies)}`, 26, MUTED);
    } else {
      label(this, W / 2, 245, 'Practice with the 6 starter heroes', 28);
      label(this, W / 2, 295, 'Create an account to climb the ladder', 24, MUTED);
    }

    // Play buttons
    button(this, W / 2, 420, 'Practice (free)', () => this.play('practice'), { w: 560, color: C.good });
    button(this, W / 2, 520, 'Ranked vs AI', () => this.play('ranked-pve'), { w: 560 });
    button(this, W / 2, 620, 'Ranked PVP', () => this.play('ranked-pvp'), { w: 560 });
    const pending = session.pending.length ? `  ·  ${session.pending.length} unsaved` : '';
    const n = winsToNextChest(chain.wins);
    const chestText = chain.hasAccount
      ? `🎁 Chests ${chestTotal(chain.chests)}/${CHEST_MAX}  ·  next in ${n} win${n > 1 ? 's' : ''}${pending}`
      : '🎁 Chest shop';
    button(this, W / 2, 720, chestText, () => this.scene.start('Shop'), { w: 560, color: C.panelLight, size: 28 });

    // Top 10
    label(this, W / 2, 805, 'Top 10', 30);
    if (!this.leaders.length) label(this, W / 2, 850, 'Loading…', 22, MUTED);
    this.leaders.forEach((l, i) => {
      const me = l.address === chain.account;
      const y = 845 + i * 31;
      label(this, 140, y, `${i + 1}. ${shortAddr(l.address)}${me ? ' (you)' : ''}`, 22, me ? '#ffcc80' : MUTED).setOrigin(0, 0.5);
      label(this, 580, y, `🏆 ${l.trophies}`, 22, me ? '#ffcc80' : MUTED).setOrigin(1, 0.5);
    });

    tabBar(this, 'Lobby');
  }

  private async connect() {
    await withWallet(this, () => chain.connect(), 'Connecting wallet…');
    this.render();
  }

  private async play(mode: Mode) {
    if (mode !== 'practice') {
      if (!chain.account) await withWallet(this, () => chain.connect(), 'Connecting wallet…');
      if (!chain.account) return;
      if (!chain.hasAccount) return this.scene.start('CreateAccount');
    }
    session.mode = mode;
    session.opponent = null;
    this.scene.start(mode === 'ranked-pvp' ? 'Opponents' : 'Battle');
  }
}
