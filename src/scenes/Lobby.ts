import Phaser from 'phaser';
import { H, W, fadeIn, fadeTo, showPlayerChanges, toast, withWallet } from '../ui/ui';
import { connectPlayer, disconnectPlayer, player, readLeaders, refreshPlayer, saveRankedResults, walletQueue } from '../store/player';
import { ownedHeroes, session, shortAddr } from '../store/session';
import { ARENAS, arenaFor } from '../sim';
import { publicClient } from '../chain/contracts';
import { formatEther } from 'viem';
import type { Mode } from '../game/modes';
import { tabs } from '../ui/brass';
import { applyActiveDeck, deckProblem, loadBook, saveBook } from '../store/decks';

// Brass Hours Duel lobby in the look from THEME.md: smoke and cast-iron panels,
// brass frames, amber only on what you can tap, a riveted brass header and warm lamps. Drawn with shapes; the arena picture is Frong's arena_N art.
const N = {
  night: 0x16161a, grape: 0x343338, grapeLight: 0x4a4540, plate: 0x1d1d22,
  mango: 0xff9125, mangoDark: 0xa8560d, pink: 0xedbe73, mint: 0xedbe73, sky: 0x343338,
  brass: 0xbb8546, tentRed: 0x622e24, cream: 0xedbe73,
};
const INK = '#16161A';
const CREAM = '#F7DCA0';
const SOFT = '#b5a48c';
const HEAD = 'Kanit, system-ui, sans-serif';
const BODY = 'Prompt, system-ui, sans-serif';
type Leader = Awaited<ReturnType<typeof readLeaders>>[number];

export class Lobby extends Phaser.Scene {
  private leaders: Leader[] = [];
  private leaderState: 'loading' | 'error' | 'ready' = 'loading';
  private entry = 0;
  private notice = '';
  private dialog: 'none' | 'mode' | 'leaders' | 'settings' = 'none';
  private kub: string | null = null;
  private balanceOf: string | null = null;
  constructor() { super('Lobby'); }

  create(data?: { toast?: string }) {
    fadeIn(this);
    this.notice = data?.toast ?? '';
    this.dialog = 'none';
    this.leaders = [];
    this.leaderState = 'loading';
    this.entry++;
    this.render();
    showPlayerChanges(this, () => { this.render(); if (player.address !== this.balanceOf) void this.loadBalance(); });
    if (player.address) void refreshPlayer();
    void this.loadLeaders();
    void this.loadBalance();
    // Kanit/Prompt come from Google Fonts; redraw once they are ready so text picks them up.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts) {
      const entry = this.entry;
      void Promise.all([fonts.load('700 32px Kanit'), fonts.load('400 20px Prompt')])
        .then(() => { if (entry === this.entry && this.scene.isActive() && !player.busy) this.render(); })
        .catch(() => undefined);
    }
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

  private async loadBalance() {
    const address = player.address;
    this.balanceOf = address;
    if (!address) { if (this.kub !== null) { this.kub = null; if (this.scene.isActive() && !player.busy) this.render(); } return; }
    try {
      const wei = await publicClient.getBalance({ address });
      if (address !== player.address) return;
      this.kub = Number(formatEther(wei)).toFixed(2);
      if (this.scene.isActive() && !player.busy) this.render();
    } catch { /* balance is decoration only */ }
  }

  // ---------- drawing helpers ----------
  private txt(x: number, y: number, s: string, size: number, color = CREAM, o: { head?: boolean; ox?: number; stroke?: boolean; wrap?: number } = {}) {
    const t = this.add.text(x, y, s, {
      fontFamily: o.head ? HEAD : BODY, fontSize: `${size}px`, color, fontStyle: o.head ? 'bold' : 'normal', align: 'center',
      wordWrap: o.wrap ? { width: o.wrap } : undefined,
    }).setOrigin(o.ox ?? 0.5, 0.5);
    if (o.stroke) t.setStroke('#000000', Math.max(3, size / 8));
    return t;
  }

  private box(x: number, y: number, w: number, h: number, fill: number, r = 18, stroke?: number, line = 3, alpha = 1) {
    const g = this.add.graphics();
    g.fillStyle(fill, alpha).fillRoundedRect(x - w / 2, y - h / 2, w, h, r);
    if (stroke !== undefined) g.lineStyle(line, stroke, 1).strokeRoundedRect(x - w / 2, y - h / 2, w, h, r);
    return g;
  }

  /** Chunky candy button: darker base under a bright face, pressed state, optional pulse. */
  private btn(x: number, y: number, w: number, h: number, text: string, onClick: () => void,
    o: { face?: number; base?: number; size?: number; color?: string; enabled?: boolean; depth?: number; icon?: string } = {}) {
    const { face = N.mango, base = N.mangoDark, size = 30, color = INK, enabled = true, depth = 0 } = o;
    const g = this.add.graphics();
    const r = Math.min(22, h / 2);
    g.fillStyle(enabled ? base : 0x2a2a2a).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, r);
    g.fillStyle(enabled ? face : 0x3a3a3a).fillRoundedRect(-w / 2, -h / 2, w, h - 4, r);
    g.fillStyle(0xffffff, enabled ? 0.28 : 0.08).fillRoundedRect(-w / 2 + 8, -h / 2 + 5, w - 16, (h - 4) * 0.36, r * 0.7);
    g.lineStyle(3, 0x000000, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h + 6, r);
    const label = this.txt(0, -2, o.icon ? `${o.icon} ${text}` : text, size, enabled ? color : '#7a766c', { head: true });
    const c = this.add.container(x, y, [g, label]).setDepth(depth);
    if (enabled) {
      const hit = this.add.zone(0, 0, w, h + 6).setInteractive({ useHandCursor: true });
      c.add(hit);
      hit.on('pointerdown', () => c.setScale(0.95));
      hit.on('pointerout', () => c.setScale(1));
      hit.on('pointerup', () => { c.setScale(1); onClick(); });
    }
    return c;
  }

  /** Round side icon button like the small shortcuts beside the arena. */
  private sideBtn(x: number, y: number, icon: string, name: string, color: number, onClick: () => void, badge = 0) {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.85).fillRoundedRect(-42, -40, 84, 86, 18);
    g.fillStyle(color).fillRoundedRect(-38, -38, 76, 76, 16);
    g.fillStyle(0xffffff, 0.25).fillRoundedRect(-32, -33, 64, 24, 10);
    g.lineStyle(3, N.brass).strokeRoundedRect(-38, -38, 76, 76, 16);
    const parts: Phaser.GameObjects.GameObject[] = [g, this.txt(0, -4, icon, 38), this.txt(0, 60, name, 17, CREAM, { head: true, stroke: true })];
    if (badge) {
      parts.push(this.add.circle(34, -36, 16, N.pink).setStrokeStyle(3, 0x000000));
      parts.push(this.txt(34, -37, String(badge), 18, '#ffffff', { head: true }));
    }
    const c = this.add.container(x, y, parts);
    const hit = this.add.zone(0, 0, 90, 110).setInteractive({ useHandCursor: true });
    c.add(hit);
    hit.on('pointerdown', () => c.setScale(0.93));
    hit.on('pointerout', () => c.setScale(1));
    hit.on('pointerup', () => { c.setScale(1); onClick(); });
    return c;
  }

  // ---------- screen ----------
  private render() {
    this.tweens.killAll();
    this.children.removeAll(true);
    const account = player.account;
    const ranked = Boolean(account?.hasAccount);
    const trophies = ranked ? Number(account!.trophies) : 0;
    const arena = arenaFor(trophies);

    this.background();
    this.topBar(arena, trophies, ranked);
    this.profileRow(trophies, ranked, arena);
    this.walletBar();
    this.arenaCard(arena);

    const pending = player.address ? walletQueue(player.address).pending.length : 0;
    this.sideBtn(72, 420, '🏆', 'Top 10', N.grape, () => this.open('leaders'));
    if (pending && player.address) {
      const address = player.address;
      this.sideBtn(72, 560, '💾', 'Save', N.mango, () => {
        if (!ranked || player.busy) return toast(this, 'Create an account first to save ranked results.');
        void this.save(address);
      }, pending);
    }
    this.sideBtn(W - 72, 420, '🎯', 'Practice', N.grape, () => { if (!player.busy) void this.play('practice'); });
    this.sideBtn(W - 72, 560, '⚔️', 'Ranked', N.grape, () => this.open('mode'));

    const battle = this.btn(W / 2, 870, 400, 120, 'BATTLE', () => this.open('mode'), { size: 60, enabled: !player.busy });
    if (!player.busy) this.tweens.add({ targets: battle, scale: 1.04, duration: 750, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const status = this.notice
      || (player.loading ? 'Checking your account…'
        : player.error ? player.error
        : ranked ? `${account!.chests} reward${Number(account!.chests) === 1 ? '' : 's'} waiting in the Shop`
        : player.address ? 'Create an account to climb the ladder' : 'Practice is free. Connect to play Ranked.');
    this.txt(W / 2, 962, status, 20, this.notice ? '#EDBE73' : SOFT, { wrap: W - 80 });

    this.topThree(1080);
    this.tabs();
    if (this.dialog === 'mode') this.modeDialog();
    if (this.dialog === 'leaders') this.leadersDialog();
    if (this.dialog === 'settings') this.settingsDialog();
  }

  private open(d: Lobby['dialog']) {
    if (player.busy) return;
    this.dialog = d;
    this.render();
  }

  private background() {
    const g = this.add.graphics();
    g.fillGradientStyle(N.night, N.night, 0x2a2420, 0x2a2420, 1).fillRect(0, 0, W, H);
    // Soft diamond pattern, like a tiled market floor.
    g.lineStyle(2, 0xbb8546, 0.05);
    for (let i = -H; i < W + H; i += 64) {
      g.lineBetween(i, 0, i + H, H);
      g.lineBetween(i, H, i + H, 0);
    }
    // Glows behind the arena.
    this.add.circle(W / 2, 520, 330, N.mango, 0.06);
    this.add.circle(W / 2, 540, 240, N.mango, 0.05);
  }

  private topBar(arena: number, trophies: number, ranked: boolean) {
    this.box(W / 2, 46, W - 16, 72, N.plate, 20, N.brass, 2, 0.9);
    // Level badge = arena tier, XP bar = progress to the next arena.
    const next = ARENAS[arena + 1];
    const from = ARENAS[arena].minTrophies;
    const frac = next ? Phaser.Math.Clamp((trophies - from) / (next.minTrophies - from), 0, 1) : 1;
    this.box(205, 46, 230, 30, 0x050506, 15, N.brass, 2);
    if (frac > 0) this.box(90 + (220 * frac) / 2 + 5, 46, Math.max(28, 220 * frac), 22, N.mango, 11);
    this.txt(215, 46, next ? `${trophies}/${next.minTrophies}` : 'MAX', 18, '#ffffff', { head: true, stroke: true });
    const star = this.add.star(62, 46, 6, 24, 34, N.mint).setStrokeStyle(3, 0x000000);
    this.txt(star.x, 46, String(arena + 1), 26, INK, { head: true });

    // Currency counters (KUB from the wallet, heroes owned), + opens the Shop.
    const pill = (x: number, w: number, icon: string, value: string, tint: number) => {
      this.box(x, 46, w, 40, 0x050506, 20, tint, 2);
      this.txt(x - w / 2 + 22, 46, icon, 24);
      this.txt(x + 12, 46, value, 22, CREAM, { head: true });
      const plus = this.add.container(x + w / 2 - 4, 46, [
        this.box(0, 0, 34, 34, N.mint, 9, 0x000000, 2), this.txt(0, -2, '+', 28, INK, { head: true }),
      ]);
      plus.add(this.add.zone(0, 0, 44, 44).setInteractive({ useHandCursor: true }).on('pointerup', () => this.scene.start('Shop')));
    };
    pill(445, 170, '🪙', this.kub ?? (player.address ? '…' : '0'), N.mango);
    pill(625, 150, '🦸', String(ownedHeroes().length), N.pink);
  }

  private profileRow(trophies: number, ranked: boolean, arena: number) {
    this.box(W / 2, 140, W - 16, 92, N.grapeLight, 20, N.brass, 2, 0.85);
    this.box(58, 140, 66, 66, N.tentRed, 14, N.brass, 3);
    this.txt(58, 138, '🕰️', 34);
    const name = player.address ? shortAddr(player.address) : 'Guest player';
    this.txt(104, 124, name, 28, CREAM, { head: true, ox: 0, stroke: true });
    this.txt(104, 160, ranked ? ARENAS[arena].name : 'Practice mode', 19, '#EDBE73', { ox: 0 });
    this.box(500, 140, 160, 52, 0x050506, 16, N.mango, 2);
    this.txt(450, 138, '🏆', 28);
    this.txt(515, 140, ranked ? String(trophies) : '—', 28, '#EDBE73', { head: true });
    this.btn(W - 56, 136, 64, 64, '⚙', () => this.open('settings'), { face: N.grapeLight, base: 0x000000, size: 34, color: '#EDBE73', enabled: !player.busy });
  }

  private walletBar() {
    this.box(W / 2, 222, W - 40, 54, 0x050506, 16, undefined, 0, 0.7);
    const connected = Boolean(player.address);
    this.txt(40, 222, connected ? `● Wallet ${shortAddr(player.address!)}` : 'Practice needs no wallet', 20, connected ? '#EDBE73' : SOFT, { ox: 0 });
    this.btn(W - 118, 220, 170, 42, connected ? 'Disconnect' : 'Connect', () => {
      if (player.address) disconnectPlayer(); else void this.connect();
    }, { face: connected ? N.grapeLight : N.mango, base: connected ? 0x000000 : N.mangoDark, size: 20, color: connected ? '#EDBE73' : INK, enabled: !player.busy });
  }

  private arenaCard(arena: number) {
    const cx = W / 2, cy = 520, w = 440, h = 390;
    // Brass frame + picture.
    this.box(cx, cy + 8, w + 26, h + 26, 0x000000, 30, undefined, 0, 0.8);
    this.box(cx, cy, w + 20, h + 20, N.brass, 28);
    const key = `arena_${arena}`;
    if (this.textures.exists(key)) {
      const img = this.add.image(cx, cy, key);
      img.setScale(Math.max(w / img.width, h / img.height));
      const shape = this.make.graphics({}, false).fillStyle(0xffffff).fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 22);
      img.setMask(shape.createGeometryMask());
    } else {
      this.box(cx, cy, w, h, N.grape, 22);
      this.txt(cx, cy, '🕰️', 120);
    }
    this.box(cx, cy, w, h, 0x000000, 22, 0xedbe73, 3, 0);

    // Riveted brass header plate across the top of the frame (clockwork city, not a market stall).
    const top = cy - h / 2 - 16, aw = w + 60;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.6).fillRoundedRect(cx - aw / 2, top - 40, aw, 52, 12);
    g.fillStyle(N.brass).fillRoundedRect(cx - aw / 2, top - 44, aw, 48, 12);
    g.fillStyle(N.cream, 0.35).fillRoundedRect(cx - aw / 2 + 6, top - 40, aw - 12, 10, 5);
    g.lineStyle(3, N.tentRed).strokeRoundedRect(cx - aw / 2, top - 44, aw, 48, 12);
    for (let x = cx - aw / 2 + 22; x < cx + aw / 2 - 10; x += 44) g.fillStyle(N.tentRed).fillCircle(x, top - 20, 5).fillStyle(N.cream).fillCircle(x - 1, top - 21, 2);

    // Warm lamps strung over the arena.
    const colors = [0xff9125, 0xedbe73, 0xf7dca0, 0xedbe73];
    const lights: Phaser.GameObjects.Arc[] = [];
    const wire = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(12, 250), new Phaser.Math.Vector2(W / 2, 330), new Phaser.Math.Vector2(W - 12, 250));
    this.add.graphics().lineStyle(2, 0x050506, 0.9).strokePoints(wire.getPoints(30));
    wire.getSpacedPoints(16).forEach((p, i) => {
      this.add.circle(p.x, p.y + 10, 14, colors[i % 4], 0.25);
      lights.push(this.add.circle(p.x, p.y + 9, 7, colors[i % 4]).setStrokeStyle(2, 0x000000));
    });
    lights.forEach((l, i) => this.tweens.add({ targets: l, alpha: 0.45, duration: 600 + (i % 3) * 200, yoyo: true, repeat: -1, delay: i * 90 }));

    // Name plate.
    this.box(cx, cy + h / 2 + 30, 340, 70, N.plate, 18, N.brass, 3);
    this.txt(cx, cy + h / 2 + 14, `ARENA ${arena + 1}`, 18, '#EDBE73', { head: true });
    this.txt(cx, cy + h / 2 + 42, ARENAS[arena].name, 30, CREAM, { head: true });
  }

  private topThree(cy: number) {
    const h = 170;
    this.box(W / 2, cy, W - 40, h, N.plate, 22, N.brass, 3, 0.9);
    this.txt(46, cy - 58, 'TOP PLAYERS', 24, '#EDBE73', { head: true, ox: 0 });
    this.txt(W - 46, cy - 58, 'See top 10 ›', 20, '#EDBE73', { ox: 1 });
    this.add.zone(W / 2, cy, W - 40, h).setInteractive({ useHandCursor: true }).on('pointerup', () => this.open('leaders'));
    const medal = [N.mango, 0xd7dce8, 0xcd7f32];
    if (!this.leaders.length) {
      const msg = this.leaderState === 'loading' ? 'Loading…' : this.leaderState === 'error' ? 'Leaderboard offline. Tap to retry.' : 'No ranked players yet. Be the first!';
      this.txt(W / 2, cy + 18, msg, 22, SOFT);
      return;
    }
    this.leaders.slice(0, 3).forEach(({ player: address, trophies }, i) => {
      const y = cy - 18 + i * 40;
      const mine = address.toLowerCase() === player.address?.toLowerCase();
      if (mine) this.box(W / 2, y, W - 70, 36, N.pink, 12, undefined, 0, 0.35);
      this.add.circle(66, y, 15, medal[i]).setStrokeStyle(2, 0x000000);
      this.txt(66, y, String(i + 1), 18, INK, { head: true });
      this.txt(96, y, `${shortAddr(address)}${mine ? '  (you)' : ''}`, 21, CREAM, { ox: 0 });
      this.txt(W - 50, y, `🏆 ${trophies}`, 22, '#EDBE73', { head: true, ox: 1 });
    });
  }

  private tabs() { tabs(this, 'Lobby'); }

  // ---------- dialogs ----------
  private sheet(title: string, h: number) {
    const D = 1000;
    const close = () => { this.dialog = 'none'; this.render(); };
    this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.8).setDepth(D).setInteractive().on('pointerup', close);
    this.box(W / 2, H / 2, W - 60, h, N.grape, 28, N.brass, 5).setDepth(D + 1);
    this.add.zone(W / 2, H / 2, W - 60, h).setInteractive().setDepth(D + 1);
    this.txt(W / 2, H / 2 - h / 2 + 50, title, 40, '#EDBE73', { head: true, stroke: true }).setDepth(D + 2);
    return { D: D + 2, close, top: H / 2 - h / 2 };
  }

  private modeDialog() {
    const { D, close, top } = this.sheet('CHOOSE MODE', 760);
    this.deckPicker(top + 118, D);
    const ranked = !player.busy && !player.loading;
    const modes: [Mode, string, string, number, number, string, boolean][] = [
      ['practice', 'Practice', 'Free · no wallet · no rewards', N.mint, N.mangoDark, INK, !player.busy],
      ['pve', 'Ranked vs AI', 'Earn trophies and rewards', N.mango, N.mangoDark, INK, ranked],
      ['pvp', 'Ranked PvP', 'Face another player\'s deck', N.grapeLight, 0x000000, '#EDBE73', ranked],
    ];
    modes.forEach(([mode, name, desc, face, base, color, enabled], i) => {
      const y = top + 240 + i * 140;
      this.btn(W / 2, y, 540, 92, name, () => { this.dialog = 'none'; void this.play(mode); }, { face, base, color, size: 36, enabled, depth: D });
      this.txt(W / 2, y + 64, desc, 20, SOFT).setDepth(D);
    });
    this.btn(W / 2, top + 690, 260, 60, 'Cancel', close, { face: N.grapeLight, base: 0x000000, color: '#EDBE73', size: 24, depth: D });
  }

  /** Tap to cycle through your saved decks that are usable; the choice is saved per wallet. */
  private deckPicker(y: number, depth: number) {
    const book = loadBook();
    const usable = book.decks.flatMap((d, i) => (d && deckProblem(d.heroes) === null ? [i] : []));
    const cur = applyActiveDeck(book);
    const text = cur ? `Deck: ${cur.name}  ▸` : usable.length ? 'Deck: pick one  ▸' : 'Deck: starter (make more in Team)';
    this.btn(W / 2, y, 540, 60, text, () => {
      if (!usable.length) { this.dialog = 'none'; return this.scene.start('Team'); }
      book.active = usable[(usable.indexOf(book.active) + 1) % usable.length];
      saveBook(book);
      this.render();
    }, { face: N.grapeLight, base: 0x000000, color: '#EDBE73', size: 24, depth });
  }

  private leadersDialog() {
    const { D, close, top } = this.sheet('TOP 10', 900);
    this.txt(W / 2, top + 95, 'Ranked by trophies', 20, '#EDBE73').setDepth(D);
    const medal = [N.mango, 0xd7dce8, 0xcd7f32];
    this.leaders.slice(0, 10).forEach(({ player: address, trophies }, i) => {
      const y = top + 150 + i * 60;
      const mine = address.toLowerCase() === player.address?.toLowerCase();
      this.box(W / 2, y, W - 110, 52, mine ? N.pink : i % 2 ? N.grapeLight : N.plate, 14, undefined, 0, mine ? 0.55 : 0.6).setDepth(D);
      this.add.circle(92, y, 18, medal[i] ?? N.grapeLight).setStrokeStyle(2, 0x000000).setDepth(D);
      this.txt(92, y, String(i + 1), 20, i < 3 ? INK : CREAM, { head: true }).setDepth(D);
      this.txt(126, y, `${shortAddr(address)}${mine ? '  (you)' : ''}`, 22, CREAM, { ox: 0 }).setDepth(D);
      this.txt(W - 78, y, `🏆 ${trophies}`, 24, '#EDBE73', { head: true, ox: 1 }).setDepth(D);
    });
    if (!this.leaders.length) {
      if (this.leaderState === 'error') this.btn(W / 2, H / 2, 340, 64, 'Retry', () => {
        this.leaderState = 'loading'; this.render(); void this.loadLeaders();
      }, { depth: D, size: 26 });
      else this.txt(W / 2, H / 2, this.leaderState === 'loading' ? 'Loading…' : 'No ranked players yet', 24, SOFT).setDepth(D);
    }
    this.btn(W / 2, top + 840, 260, 60, 'Close', close, { face: N.grapeLight, base: 0x000000, color: '#EDBE73', size: 24, depth: D });
  }

  private settingsDialog() {
    const { D, close, top } = this.sheet('SETTINGS', 460);
    const connected = Boolean(player.address);
    this.txt(W / 2, top + 130, connected ? `Wallet ${shortAddr(player.address!)}` : 'No wallet connected', 26, CREAM, { head: true }).setDepth(D);
    this.txt(W / 2, top + 170, 'KUB Chain · Practice needs no wallet', 20, SOFT).setDepth(D);
    this.btn(W / 2, top + 260, 400, 76, connected ? 'Disconnect wallet' : 'Connect wallet', () => {
      this.dialog = 'none';
      this.render();
      if (player.address) disconnectPlayer(); else void this.connect();
    }, { face: N.mango, base: N.mangoDark, color: INK, size: 28, depth: D, enabled: !player.busy });
    this.btn(W / 2, top + 380, 260, 60, 'Close', close, { face: N.grapeLight, base: 0x000000, color: '#EDBE73', size: 24, depth: D });
  }

  // ---------- actions (unchanged flow) ----------
  private async connect() {
    await withWallet(this, connectPlayer, 'Connecting wallet…');
    if (this.scene.isActive()) { this.render(); void this.loadBalance(); }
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
      this.notice = 'Results saved. Check the Shop for your rewards.';
      void this.loadLeaders();
    }
    this.render();
  }
}
