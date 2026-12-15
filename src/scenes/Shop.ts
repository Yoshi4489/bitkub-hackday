import Phaser from 'phaser';
import { HEROES, RARITY_ODDS } from '../sim';
import { C, MUTED, RARITY_COLOR, W, button, header, heroCard, label, showPlayerChanges, tabBar, withWallet } from '../ui/ui';
import { idleChest, playChestOpen } from '../ui/chest';
import { buyChest, connectPlayer, openChest, player, refreshPlayer, resumeChest, type ChestOutcome } from '../store/player';

const BRASS = 0xbb8546;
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

  private render() {
    this.tweens.killAll();
    this.children.removeAll(true);
    const cx = W / 2;
    const art = this.add.graphics();
    art.fillStyle(0x161521).fillRect(0, 0, W, 1160);
    for (let r = 350; r >= 20; r -= 15) {
      art.fillStyle(0x3eaaad, 0.035).fillCircle(cx, 324, r);
    }
    for (const side of [-1, 1]) {
      art.lineStyle(2, BRASS).lineBetween(cx + side * 165, 62, cx + side * 295, 62);
      this.add.rectangle(cx + side * 302, 62, 11, 11, C.steam).setAngle(45);
    }
    label(this, cx, 58, 'Hero Chest', 49, '#ffdc95').setFontFamily('Georgia, serif').setFontStyle('bold');
    idleChest(this, cx, 324, 1.63);

    art.fillStyle(0x242333).fillRoundedRect(28, 553, W - 56, 109, 24);
    for (const [i, rarity] of (['common', 'rare', 'epic', 'legendary'] as const).entries()) {
      const x = 111 + i * 166;
      const color = RARITY_COLOR[rarity];
      if (i) art.lineStyle(2, 0x494456).lineBetween(x - 83, 577, x - 83, 638);
      this.add.rectangle(x - 47, 587, 14, 14, color).setAngle(45);
      label(this, x + 10, 585, RARITY_ODDS[rarity] + '%', 32).setFontStyle('bold');
      label(this, x, 626, rarity[0].toUpperCase() + rarity.slice(1), 22, '#dad5e8');
    }
    const count = player.account?.chests;
    const capacity = player.maxChests;
    label(this, cx, 710, count === undefined || capacity === null
      ? (!player.address ? 'Connect to see your chests' : player.loading ? 'Checking inventory…' : 'Inventory unavailable')
      : `Chests   ${count} / ${capacity}${player.error ? ' (last checked)' : ''}`, 30, '#ffe2ab');
    if (!player.address) {
      button(this, cx, 800, 'Connect wallet', () => this.perform(connectPlayer, 'Connecting wallet…'), { w: 570, color: 0x12756e });
    } else if (player.account && !player.account.hasAccount) {
      button(this, cx, 800, 'Create account', () => this.scene.start('CreateAccount'), { w: 570, color: 0x12756e });
    } else if (player.pending) {
      button(this, cx, 800, 'Resume pending chest', () => this.act(resumeChest), { w: 570, color: 0x12756e, enabled: !player.busy });
      label(this, cx, 898, 'A transaction was submitted. Resume it without starting another.', 23, MUTED, 535);
    } else {
      const ready = Boolean(player.account?.hasAccount && !player.loading && !player.busy && !player.error);
      button(this, cx, 800, 'Open chest', () => this.act(openChest), { w: 570, color: 0x12756e, enabled: ready && Boolean(count) });
      const canBuy = ready && capacity !== null && count !== undefined && count < capacity;
      for (const [i, currency] of (['KUB', 'USDT'] as const).entries()) {
        const quote = player.chestPrice?.[currency];
        if (!quote || quote === '0') continue;
        button(this, 218 + 284 * i, 898, `Buy · ${quote} ${currency}`, () => this.act(() => buyChest(currency), 'Confirm the purchase in your wallet.'), {
          w: 270, h: 78, size: 24, color: 0x82481e, enabled: canBuy,
        });
      }
    }
    const status = player.error || this.notice || 'Win and save a ranked match to earn one chest.';
    label(this, cx, player.address ? 992 : 915, status, 25, player.error ? '#ffbc9c' : MUTED, 610);
    if (player.address) {
      button(this, cx, 1095, player.loading ? 'Refreshing…' : 'Refresh inventory', () => {
        this.notice = '';
        void refreshPlayer();
      }, { w: 430, h: 68, size: 25, enabled: !player.loading && !player.busy, color: C.panelLight });
    }
    tabBar(this, 'Shop');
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
    header(this, 'Chest opened');
    playChestOpen(this, W / 2, 540, color, INTENSITY[hero.rarity] ?? 1, (x, y) => {
      const card = heroCard(this, x, 475, heroId, { w: 290, h: 345 }).setScale(0.1).setAlpha(0).setDepth(5000);
      this.tweens.add({ targets: card, scale: 1, alpha: 1, duration: 600, delay: 250, ease: 'Back.easeOut' });
      const texts = [
        label(this, W / 2, 730, hero.name, 42),
        label(this, W / 2, 790, `${hero.rarity.toUpperCase()}  ·  ${hero.traitText}`, 25, '#edbe73'),
        label(this, W / 2, 840, player.error ? 'NFT minted. Refresh Team if it has not appeared yet.' : 'Hero NFT confirmed in your wallet.', 24, MUTED),
        button(this, W / 2, 935, 'View in Team', () => this.scene.start('Team', { reward: heroId }), { w: 515, color: C.good }),
        button(this, W / 2, 1035, 'Back to chests', () => { this.revealing = false; this.render(); }, { w: 515, color: C.panelLight }),
      ];
      texts.forEach((t, i) => { t.setAlpha(0); this.tweens.add({ targets: t, alpha: 1, duration: 400, delay: 900 + i * 120 }); });
      if (hero.rarity === 'legendary' || hero.rarity === 'epic') {
        const t = label(this, x, 250, hero.rarity.toUpperCase() + '!', 64, '#' + color.toString(16).padStart(6, '0')).setStroke('#16161a', 8).setScale(0).setDepth(5000);
        this.tweens.add({ targets: t, scale: 1, duration: 450, delay: 500, ease: 'Back.easeOut' });
      }
    });
  }
}
