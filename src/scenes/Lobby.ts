// Lobby: wallet status, rank and arena, play buttons and the top 10. Chests live in the Shop tab.
import Phaser from 'phaser';
import { C, MUTED, W, button, fadeIn, fadeTo, header, label, tabBar, toast, withWallet } from '../ui/ui';
import { chain, type Leader } from '../store/chain-stub';
import { arenaFor, session, shortAddr, type Mode } from '../store/session';
import { applyActiveDeck, deckProblem, loadBook, saveBook } from '../store/decks';

export class Lobby extends Phaser.Scene {
  private leaders: Leader[] = [];

  constructor() {
    super('Lobby');
  }

  create(data: { toast?: string }) {
    fadeIn(this);
    this.render();
    if (data?.toast) toast(this, data.toast);
    chain.topTen().then((list) => {
      this.leaders = list;
      if (this.scene.isActive()) this.render();
    });
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Brass Hours Duel', 'Lane duel on KUB Chain');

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
    this.deckPicker();
    button(this, W / 2, 470, 'Practice (free)', () => this.play('practice'), { w: 560, color: C.good });
    button(this, W / 2, 570, 'Ranked vs AI', () => this.play('ranked-pve'), { w: 560 });
    button(this, W / 2, 670, 'Ranked PVP', () => this.play('ranked-pvp'), { w: 560 });
    const unsaved = session.pending.length;
    if (unsaved) label(this, W / 2, 735, `${unsaved} ranked result${unsaved > 1 ? 's' : ''} not saved yet: save after your next match`, 20, '#ffcc80');

    // Top 10
    label(this, W / 2, 790, 'Top 10', 30);
    if (!this.leaders.length) label(this, W / 2, 835, 'Loading…', 22, MUTED);
    this.leaders.forEach((l, i) => {
      const me = l.address === chain.account;
      const y = 835 + i * 33;
      label(this, 140, y, `${i + 1}. ${shortAddr(l.address)}${me ? ' (you)' : ''}`, 22, me ? '#ffcc80' : MUTED).setOrigin(0, 0.5);
      label(this, 580, y, `🏆 ${l.trophies}`, 22, me ? '#ffcc80' : MUTED).setOrigin(1, 0.5);
    });

    tabBar(this, 'Lobby');
  }

  /** Tap to cycle through your saved decks that are usable; the choice is saved. */
  private deckPicker() {
    const book = loadBook();
    const usable = book.decks.flatMap((d, i) => (d && deckProblem(d.heroes) === null ? [i] : []));
    const cur = applyActiveDeck(book);
    const text = cur ? `Deck: ${cur.name}  ▸` : usable.length ? 'Deck: pick one  ▸' : 'Deck: starter  (make more in Team)';
    button(this, W / 2, 385, text, () => {
      if (!usable.length) return this.scene.start('Team');
      book.active = usable[(usable.indexOf(book.active) + 1) % usable.length];
      saveBook(book);
      this.render();
    }, { w: 560, h: 56, size: 24, color: C.panelLight });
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
    applyActiveDeck();
    session.mode = mode;
    session.opponent = null;
    fadeTo(this, mode === 'ranked-pvp' ? 'Opponents' : 'Battle');
  }
}
