import Phaser from 'phaser';
import { C, MUTED, W, button, fadeIn, fadeTo, header, label, showPlayerChanges, tabBar, toast, withWallet } from '../ui/ui';
import { connectPlayer, disconnectPlayer, player, readLeaders, refreshPlayer, saveRankedResults, walletQueue } from '../store/player';
import { arenaFor, session, shortAddr } from '../store/session';
import { applyActiveDeck, deckProblem, loadBook, saveBook } from '../store/decks';
import type { Mode } from '../game/modes';

export class Lobby extends Phaser.Scene {
  private leaders: Awaited<ReturnType<typeof readLeaders>> = [];
  private leaderState: 'loading' | 'error' | 'ready' = 'loading';
  private entry = 0;
  private notice = '';
  constructor() { super('Lobby'); }

  create(data?: { toast?: string }) {
    fadeIn(this);
    this.notice = data?.toast ?? '';
    this.leaders = [];
    this.leaderState = 'loading';
    this.entry++;
    this.render();
    showPlayerChanges(this, () => this.render());
    if (player.address) void refreshPlayer();
    void this.loadLeaders();
  }

  private async loadLeaders() {
    const entry = this.entry;
    try {
      const leaders = await readLeaders();
      if (entry !== this.entry) return;
      this.leaders = leaders;
      this.leaderState = 'ready';
    } catch {
      if (entry !== this.entry) return;
      this.leaderState = 'error';
    }
    if (this.scene.isActive() && !player.busy) this.render();
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Brass Hours Duel', 'Lane duel on KUB Chain');
    label(this, 266, 155, player.address ? `Wallet ${shortAddr(player.address)}` : 'Practice needs no wallet', 24, MUTED, 450);
    button(this, 590, 155, player.address ? 'Disconnect' : 'Connect', () => {
      if (player.address) disconnectPlayer();
      else void this.connect();
    }, { w: 205, h: 62, size: 25, color: C.panelLight, enabled: !player.busy });

    this.add.rectangle(W / 2, 270, W - 60, 148, C.panel).setStrokeStyle(2, C.panelLight);
    const account = player.account;
    if (account?.hasAccount) {
      label(this, W / 2, 235, `${account.trophies} trophies  ·  ${arenaFor(account.trophies)}`, 32);
      button(this, W / 2, 300, `Chests · ${account.chests}/${player.maxChests}`, () => this.scene.start('Shop'), { w: 360, h: 58, size: 23, enabled: !player.busy });
    } else {
      label(this, W / 2, 250, player.loading ? 'Checking your account…' : 'Practice with the six starter heroes', 28);
      label(this, W / 2, 296, player.error || 'Create an account to climb the ladder', 22, MUTED);
    }

    this.deckPicker();
    button(this, W / 2, 448, 'Practice (free)', () => this.play('practice'), { w: 560, color: C.good, enabled: !player.busy });
    button(this, W / 2, 540, 'Ranked vs AI', () => this.play('pve'), { w: 560, enabled: !player.busy && !player.loading });
    button(this, W / 2, 632, 'Ranked PVP', () => this.play('pvp'), { w: 560, enabled: !player.busy && !player.loading });
    const address = player.address;
    const pending = address ? walletQueue(address).pending.length : 0;
    if (pending && address) button(this, W / 2, 712, `Save ${pending} ranked result${pending === 1 ? '' : 's'}`, () => this.save(address),
      { w: 510, h: 64, size: 24, enabled: Boolean(account?.hasAccount) && !player.busy });
    if (this.notice) label(this, W / 2, 762, this.notice, 21, '#edbe73');
    label(this, W / 2, 805, 'Top 10', 29);
    this.leaders.forEach(({ player: address, trophies }, i) => {
      const mine = address.toLowerCase() === player.address?.toLowerCase();
      const y = 843 + i * 30;
      label(this, 140, y, `${i + 1}. ${shortAddr(address)}${mine ? ' (you)' : ''}`, 21, mine ? '#edbe73' : MUTED).setOrigin(0, 0.5);
      label(this, 580, y, String(trophies), 21, MUTED).setOrigin(1, 0.5);
    });
    if (this.leaderState === 'error') button(this, W / 2, 870, 'Retry leaderboard', () => {
      this.leaderState = 'loading'; this.render(); void this.loadLeaders();
    }, { w: 340, h: 60, size: 24 });
    else if (!this.leaders.length) label(this, W / 2, 850, this.leaderState === 'loading' ? 'Loading…' : 'No ranked players yet', 22, MUTED);
    tabBar(this, 'Lobby');
  }

  /** Tap to cycle through your saved decks that are usable; the choice is saved per wallet. */
  private deckPicker() {
    const book = loadBook();
    const usable = book.decks.flatMap((d, i) => (d && deckProblem(d.heroes) === null ? [i] : []));
    const cur = applyActiveDeck(book);
    const text = cur ? `Deck: ${cur.name}  ▸` : usable.length ? 'Deck: pick one  ▸' : 'Deck: starter  (make more in Team)';
    button(this, W / 2, 372, text, () => {
      if (!usable.length) return this.scene.start('Team');
      book.active = usable[(usable.indexOf(book.active) + 1) % usable.length];
      saveBook(book);
      this.render();
    }, { w: 560, h: 56, size: 24, color: C.panelLight, enabled: !player.busy });
  }

  private async connect() {
    await withWallet(this, connectPlayer, 'Connecting wallet…');
    if (this.scene.isActive()) this.render();
  }

  private async play(mode: Mode) {
    if (mode !== 'practice') {
      if (!player.address) await this.connect();
      else if (!player.account || player.error) await refreshPlayer();
      if (!this.scene.isActive() || !player.address) return;
      if (!player.account || player.error) return toast(this, player.error || 'Could not check this account.');
      if (!player.account.hasAccount) return this.scene.start('CreateAccount');
    }
    applyActiveDeck();
    session.mode = mode;
    session.opponent = null;
    fadeTo(this, mode === 'pvp' ? 'Opponents' : 'Battle');
  }

  private async save(address: NonNullable<typeof player.address>) {
    const hash = await withWallet(this, () => saveRankedResults(address), 'Waiting for the ranked result to confirm…');
    if (!this.scene.isActive()) return;
    if (hash) {
      this.notice = 'Results saved. Check the Shop for earned chests.';
      void this.loadLeaders();
    }
    this.render();
  }
}
