import Phaser from 'phaser';
import { C, MUTED, TEXT, H, W, button, fadeIn, fadeTo, header, label, showPlayerChanges, tabBar, toast, withWallet } from '../ui/ui';
import { connectPlayer, disconnectPlayer, player, readLeaders, refreshPlayer, saveRankedResults, walletQueue } from '../store/player';
import { arenaFor, session, shortAddr } from '../store/session';
import { applyActiveDeck, deckProblem, loadBook, saveBook } from '../store/decks';
import type { Mode } from '../game/modes';

export class Lobby extends Phaser.Scene {
  private leaders: Awaited<ReturnType<typeof readLeaders>> = [];
  private leaderState: 'loading' | 'error' | 'ready' = 'loading';
  private entry = 0;
  private notice = '';
  private picking = false;
  constructor() { super('Lobby'); }

  create(data?: { toast?: string }) {
    fadeIn(this);
    this.notice = data?.toast ?? '';
    this.picking = false;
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
    this.tweens.killAll();
    this.children.removeAll(true);
    header(this, 'Brass Hours Duel', 'Lane duel on KUB Chain');
    label(this, 266, 155, player.address ? `Wallet ${shortAddr(player.address)}` : 'Practice needs no wallet', 24, MUTED, 450);
    button(this, 590, 155, player.address ? 'Disconnect' : 'Connect', () => {
      if (player.address) disconnectPlayer();
      else void this.connect();
    }, { w: 205, h: 62, size: 25, color: C.panelLight, enabled: !player.busy });

    this.add.rectangle(W / 2, 830, W - 60, 120, C.panel).setStrokeStyle(2, C.panelLight);
    const account = player.account;
    if (account?.hasAccount) {
      label(this, W / 2, 802, `${account.trophies} trophies  ·  ${arenaFor(account.trophies)}`, 32);
      button(this, W / 2, 858, `Chests · ${account.chests}/${player.maxChests}`, () => this.scene.start('Shop'), { w: 360, h: 56, size: 23, enabled: !player.busy });
    } else {
      label(this, W / 2, 812, player.loading ? 'Checking your account…' : 'Practice with the six starter heroes', 28);
      label(this, W / 2, 855, player.error || 'Create an account to climb the ladder', 22, MUTED);
    }

    const play = button(this, W / 2, 1075, 'PLAY', () => { this.picking = true; this.render(); }, { w: 600, h: 130, size: 64, color: C.good, enabled: !player.busy });
    if (!player.busy) this.tweens.add({ targets: play, scale: 1.03, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const address = player.address;
    const pending = address ? walletQueue(address).pending.length : 0;
    if (pending && address) button(this, W / 2, 928, `Save ${pending} ranked result${pending === 1 ? '' : 's'}`, () => this.save(address),
      { w: 510, h: 50, size: 22, enabled: Boolean(account?.hasAccount) && !player.busy });
    if (this.notice) label(this, W / 2, 975, this.notice, 20, '#edbe73');
    this.leaderboard(200, 690);
    this.deckPicker();
    tabBar(this, 'Lobby');
    if (this.picking) this.modeDialog();
  }

  private leaderboard(top: number, bottom: number) {
    const h = bottom - top;
    this.add.rectangle(W / 2, top + h / 2, W - 60, h, C.panel).setStrokeStyle(3, C.brass);
    label(this, W / 2, top + 36, 'LEADERBOARD', 30, '#edbe73');
    label(this, W / 2, top + 72, 'Top 10 by trophies', 20, MUTED);
    const medal = [0xffd37a, 0xcfd8dc, 0xcd7f32];
    const rowH = Math.min(50, (h - 130) / 10);
    this.leaders.forEach(({ player: address, trophies }, i) => {
      const mine = address.toLowerCase() === player.address?.toLowerCase();
      const y = top + 125 + i * rowH;
      if (mine) this.add.rectangle(W / 2, y, W - 90, rowH - 4, C.accent, 0.35).setStrokeStyle(2, C.accent);
      else if (i % 2 === 0) this.add.rectangle(W / 2, y, W - 90, rowH - 4, C.panelLight, 0.35);
      this.add.circle(86, y, 17, medal[i] ?? C.disabled).setStrokeStyle(2, 0x000000, 0.35);
      label(this, 86, y, String(i + 1), 20, i < 3 ? '#16161a' : TEXT);
      label(this, 122, y, `${shortAddr(address)}${mine ? '  (you)' : ''}`, 23, mine ? '#ffffff' : TEXT).setOrigin(0, 0.5);
      label(this, 628, y, `${trophies}`, 24, '#edbe73').setOrigin(1, 0.5);
    });
    const mid = top + h / 2 + 40;
    if (this.leaderState === 'error') button(this, W / 2, mid, 'Retry leaderboard', () => {
      this.leaderState = 'loading'; this.render(); void this.loadLeaders();
    }, { w: 340, h: 60, size: 24 });
    else if (!this.leaders.length) label(this, W / 2, mid, this.leaderState === 'loading' ? 'Loading…' : 'No ranked players yet', 24, MUTED);
  }

  private modeDialog() {
    const D = 1000;
    const close = () => { this.picking = false; this.render(); };
    this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.75).setDepth(D).setInteractive().on('pointerup', close);
    this.add.rectangle(W / 2, 640, W - 70, 700, C.panel).setStrokeStyle(4, C.brass).setDepth(D + 1).setInteractive();
    label(this, W / 2, 335, 'CHOOSE MODE', 40, '#edbe73').setDepth(D + 2);
    const ranked = !player.busy && !player.loading;
    const modes: [Mode, string, string, number, boolean][] = [
      ['practice', 'Practice', 'Free · no wallet · no rewards', C.good, !player.busy],
      ['pve', 'Ranked vs AI', 'Earn trophies and chests', C.accent, ranked],
      ['pvp', 'Ranked PvP', 'Face another player\'s deck', C.accent, ranked],
    ];
    modes.forEach(([mode, name, desc, color, enabled], i) => {
      const y = 450 + i * 130;
      button(this, W / 2, y - 12, name, () => { this.picking = false; void this.play(mode); }, { w: 560, h: 96, size: 36, color, enabled }).setDepth(D + 2);
      label(this, W / 2, y + 52, desc, 21, MUTED).setDepth(D + 2);
    });
    button(this, W / 2, 900, 'Cancel', close, { w: 300, h: 64, size: 26, color: C.panelLight }).setDepth(D + 2);
  }

  /** Tap to cycle through your saved decks that are usable; the choice is saved per wallet. */
  private deckPicker() {
    const book = loadBook();
    const usable = book.decks.flatMap((d, i) => (d && deckProblem(d.heroes) === null ? [i] : []));
    const cur = applyActiveDeck(book);
    const text = cur ? `Deck: ${cur.name}  ▸` : usable.length ? 'Deck: pick one  ▸' : 'Deck: starter  (make more in Team)';
    button(this, W / 2, 730, text, () => {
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
