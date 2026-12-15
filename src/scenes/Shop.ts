import Phaser from 'phaser';
import { HEROES, RARITY_ODDS } from '../sim';
import { C, H, W, button, heroCard, label, showPlayerChanges, withWallet } from '../ui/ui';
import { tabs } from '../ui/brass';
import { idleChest, playChestOpen } from '../ui/chest';
import { buyChest, connectPlayer, openChest, player, refreshPlayer, resumeChest, type ChestOutcome } from '../store/player';
import { PALETTE } from '../theme';

const RARITY_COLOR: Record<string, number> = {
  common: C.sepia, rare: C.brass, epic: C.steam, legendary: C.accent,
};
const INTENSITY: Record<string, number> = { common: 1, rare: 2, epic: 3, legendary: 4 };

export class Shop extends Phaser.Scene {
  private revealing = false;
  private notice = '';
  constructor() { super('Shop'); }

  create() {
    this.revealing = false;
    this.notice = '';
    this.render();
    showPlayerChanges(this, () => { if (!this.revealing) this.render(); });
    if (player.address) void refreshPlayer();
  }

  private workshop(title: string) {
    if (this.textures.exists('arena_3')) {
      this.add.image(W / 2, H / 2, 'arena_3').setDisplaySize(W, H).setDepth(-4);
    }
    this.add.rectangle(W / 2, H / 2, W, H, C.bg, 0.53).setDepth(-3);
    this.add.rectangle(W / 2, 850, W, 620, C.bg, 0.82).setDepth(-2);
    const trim = this.add.graphics();
    trim.lineStyle(3, C.brass).lineBetween(0, 540, W, 540);
    trim.fillStyle(C.bg, 0.92).fillRoundedRect(141, 22, 438, 78, 12);
    trim.lineStyle(2, C.brass).strokeRoundedRect(141, 22, 438, 78, 12);
    for (const x of [166, 554]) {
      trim.fillStyle(C.brass).fillCircle(x, 61, 6);
      trim.fillStyle(C.steam).fillCircle(x - 2, 59, 3);
    }
    label(this, W / 2, 58, title, 45, PALETTE.ivory).setFontFamily('Georgia, serif').setFontStyle('bold');
  }

  private render() {
    this.tweens.killAll();
    this.children.removeAll(true);
    const cx = W / 2;
    this.workshop('Hero Chest');
    const art = this.add.graphics();
    idleChest(this, cx, 324, 1.63);

    art.fillStyle(C.panel).fillRoundedRect(28, 553, W - 56, 109, 12);
    art.lineStyle(2, C.brass).strokeRoundedRect(28, 553, W - 56, 109, 12);
    for (const [i, rarity] of (['common', 'rare', 'epic', 'legendary'] as const).entries()) {
      const x = 111 + i * 166;
      const color = RARITY_COLOR[rarity];
      if (i) art.lineStyle(2, C.sepia).lineBetween(x - 83, 577, x - 83, 638);
      this.add.star(x - 48, 587, 4 + i, 7, 13, color).setStrokeStyle(1, C.steam);
      label(this, x + 10, 585, RARITY_ODDS[rarity] + '%', 32, PALETTE.ivory).setFontStyle('bold');
      label(this, x, 626, rarity[0].toUpperCase() + rarity.slice(1), 22, PALETTE.ivory);
    }
    const count = player.account?.chests;
    const capacity = player.maxChests;
    label(this, cx, 710, count === undefined || capacity === null
      ? (!player.address ? 'Connect to see your chests' : player.loading ? 'Checking inventory…' : 'Inventory unavailable')
      : `Chests   ${count} / ${capacity}${player.error ? ' (last checked)' : ''}`, 30, PALETTE.ivory);
    if (!player.address) {
      button(this, cx, 800, 'Connect wallet', () => this.perform(connectPlayer, 'Connecting wallet…'), { w: 570, brass: true });
    } else if (player.account && !player.account.hasAccount) {
      button(this, cx, 800, 'Create account', () => this.scene.start('CreateAccount'), { w: 570, brass: true });
    } else if (player.pending) {
      button(this, cx, 800, 'Resume pending chest', () => this.act(resumeChest), { w: 570, brass: true, enabled: !player.busy });
      label(this, cx, 898, 'A transaction was submitted. Resume it without starting another.', 23, PALETTE.ivory, 535);
    } else {
      const ready = Boolean(player.account?.hasAccount && !player.loading && !player.busy && !player.error);
      button(this, cx, 800, 'Open chest', () => this.act(openChest), { w: 570, brass: true, enabled: ready && Boolean(count) });
      const canBuy = ready && capacity !== null && count !== undefined && count < capacity;
      for (const [i, currency] of (['KUB', 'USDT'] as const).entries()) {
        const quote = player.chestPrice?.[currency];
        if (!quote || quote === '0') continue;
        button(this, 218 + 284 * i, 898, `Buy · ${quote} ${currency}`, () => this.act(() => buyChest(currency), 'Confirm the purchase in your wallet.'), {
          w: 270, h: 78, size: 24, brass: true, enabled: canBuy,
        });
      }
    }
    const status = player.error || this.notice || 'Win and save a ranked match to earn one chest.';
    const statusY = player.address ? 992 : 915;
    if (player.error) art.fillStyle(C.wine).fillRoundedRect(28, statusY - 46, W - 56, 92, 12);
    label(this, cx, statusY, player.error ? '⚠ ' + status : status, 25, PALETTE.ivory, 610);
    if (player.address) {
      button(this, cx, 1095, player.loading ? 'Refreshing…' : 'Refresh inventory', () => {
        this.notice = '';
        void refreshPlayer();
      }, { w: 430, h: 68, size: 25, enabled: !player.loading && !player.busy, brass: true });
    }
    tabs(this, 'Shop');
  }

  private async perform(work: () => Promise<unknown>, message: string) {
    await withWallet(this, work, message);
    if (this.scene.isActive()) this.render();
  }

  private async act(work: () => Promise<ChestOutcome>, message = 'Confirm in your wallet. Opening waits for the on-chain draw.') {
    this.notice = '';
    const wallet = player.address;
    const result = await withWallet(this, work, message);
    if (!this.scene.isActive()) return;
    if (wallet !== player.address) return this.render();
    if (result?.kind === 'open') return this.reveal(result.heroType);
    if (result?.kind === 'buy') this.notice = 'Chest added to your inventory.';
    this.render();
  }

  private reveal(heroId: number) {
    this.revealing = true;
    this.tweens.killAll();
    this.children.removeAll(true);
    const hero = HEROES[heroId];
    const color = RARITY_COLOR[hero.rarity];
    this.workshop('Chest opened');
    playChestOpen(this, W / 2, 540, color, INTENSITY[hero.rarity] ?? 1, (x, y) => {
      const card = heroCard(this, x, 475, heroId, { w: 290, h: 345, border: color }).setScale(0.1).setAlpha(0).setDepth(5000);
      this.tweens.add({ targets: card, scale: 1, alpha: 1, duration: 600, delay: 250, ease: 'Back.easeOut' });
      const texts = [
        label(this, W / 2, 730, hero.name, 42, PALETTE.ivory),
        label(this, W / 2, 790, `${hero.rarity.toUpperCase()}  ·  ${hero.traitText}`, 25, PALETTE.polishedBrass),
        label(this, W / 2, 840, player.error ? 'NFT minted. Refresh Team if it has not appeared yet.' : 'Hero NFT confirmed in your wallet.', 24, PALETTE.ivory),
        button(this, W / 2, 935, 'View in Team', () => this.scene.start('Team', { reward: heroId }), { w: 515, brass: true }),
        button(this, W / 2, 1035, 'Back to chests', () => { this.revealing = false; this.render(); }, { w: 515, brass: true }),
      ];
      texts.forEach((t, i) => { t.setAlpha(0); this.tweens.add({ targets: t, alpha: 1, duration: 400, delay: 900 + i * 120 }); });
      if (hero.rarity === 'legendary' || hero.rarity === 'epic') {
        const t = label(this, x, 250, hero.rarity.toUpperCase() + '!', 64, '#' + color.toString(16).padStart(6, '0')).setStroke('#16161a', 8).setScale(0).setDepth(5000);
        this.tweens.add({ targets: t, scale: 1, duration: 450, delay: 500, ease: 'Back.easeOut' });
      }
    });
  }
}
