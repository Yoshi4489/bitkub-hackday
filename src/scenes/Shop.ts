// Shop: chests in 3 tiers (decision 19). No direct hero sales.
// Each chest shows its odds before you buy. Earned chests are opened here too.
import Phaser from 'phaser';
import { HEROES } from './sim-placeholder';
import { C, MUTED, W, button, header, heroCard, label, tabBar, toast, withWallet } from '../ui/ui';
import { chain, type Token } from '../store/chain-stub';
import { CHEST_MAX, CHEST_TIERS, chestTotal, winsToNextChest, type ChestInfo } from '../store/chests';

const RARITIES = ['Common', 'Rare', 'Epic', 'Legendary'];

/** A simple chest drawn with shapes, in the tier's colour, until Frong's chest art lands. */
function chestArt(scene: Phaser.Scene, x: number, y: number, color: number, scale = 1) {
  return scene.add
    .container(x, y, [
      scene.add.rectangle(0, 14, 140, 90, color).setStrokeStyle(6, 0xffca28),
      scene.add.rectangle(0, -40, 150, 36, color).setStrokeStyle(6, 0xffca28),
      scene.add.rectangle(0, -18, 26, 30, 0xffca28),
    ])
    .setScale(scale);
}

export class Shop extends Phaser.Scene {
  constructor() {
    super('Shop');
  }

  create() {
    this.render();
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Shop', 'Chests only. Odds are shown on every chest.');

    if (chain.hasAccount) {
      label(this, W / 2, 150, `Earned chests ${chestTotal(chain.chests)}/${CHEST_MAX}  ·  next in ${winsToNextChest(chain.wins)} ranked win${winsToNextChest(chain.wins) > 1 ? 's' : ''}`, 22, '#ffcc80');
    } else {
      label(this, W / 2, 150, 'Create an account (Lobby → Ranked) to buy or earn chests', 22, '#ffcc80');
    }

    CHEST_TIERS.forEach((tier, i) => this.row(tier, 300 + i * 260));

    label(this, W / 2, 1060, 'Earn chests by playing ranked: your 1st win and every 3rd win give a Market Chest, every 10th win a Festival Chest, each new arena a Royal Chest.', 19, MUTED, W - 80);
    tabBar(this, 'Shop');
  }

  private row(tier: ChestInfo, y: number) {
    const owned = chain.chests[tier.id];
    this.add.rectangle(W / 2, y, W - 40, 240, C.panel).setStrokeStyle(3, tier.color);
    chestArt(this, 105, y - 10, tier.color, 0.85);
    if (owned) {
      this.add.circle(160, y - 70, 22, C.chili).setStrokeStyle(2, 0xffffff);
      label(this, 160, y - 70, String(owned), 22);
    }
    label(this, 210, y - 85, tier.name, 30).setOrigin(0, 0.5);
    const odds = tier.odds.map((p, r) => (p ? `${RARITIES[r]} ${p}%` : '')).filter(Boolean).join('  ·  ');
    label(this, 210, y - 40, odds, 19, MUTED, 470).setOrigin(0, 0.5);
    label(this, 210, y - 5, owned ? `You have ${owned} earned` : 'None earned yet', 20, owned ? '#a5d6a7' : MUTED).setOrigin(0, 0.5);

    const by = y + 65;
    button(this, 285, by, owned ? 'Open' : 'Open', () => this.open(tier), { w: 150, h: 70, size: 24, color: C.good, enabled: owned > 0 });
    button(this, 450, by, `${tier.price.KUB} KUB`, () => this.buy(tier, 'KUB'), { w: 160, h: 70, size: 22 });
    button(this, 618, by, `${tier.price.USDT} USDT`, () => this.buy(tier, 'USDT'), { w: 160, h: 70, size: 22 });
  }

  private async open(tier: ChestInfo) {
    const hero = await withWallet(this, () => chain.openChest(tier.id), 'Confirm in your wallet… then opening');
    if (hero !== undefined) this.reveal(hero, tier);
  }

  private async buy(tier: ChestInfo, token: Token) {
    if (!chain.hasAccount) return toast(this, 'Create an account first (Lobby → Ranked)');
    const busy = token === 'USDT' ? 'Confirm twice in your wallet (approve, then pay)…' : 'Confirm in your wallet…';
    const hero = await withWallet(this, () => chain.buyChest(tier.id, token), busy);
    if (hero !== undefined) this.reveal(hero, tier);
  }

  /** Shakes the chest, then flips the new hero card out of it. */
  private reveal(heroId: number, tier: ChestInfo) {
    this.children.removeAll(true);
    const hero = HEROES[heroId];
    this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0.75);
    label(this, W / 2, 140, tier.name, 40, '#ffcc80');
    const chest = chestArt(this, W / 2, 520, tier.color, 1.6);
    this.tweens.add({
      targets: chest,
      angle: { from: -8, to: 8 },
      duration: 80,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        this.tweens.add({ targets: chest, scale: 2.2, alpha: 0, duration: 250, onComplete: () => chest.destroy() });
        const glow = this.add.circle(W / 2, 480, 220, tier.color, 0.35);
        this.tweens.add({ targets: glow, scale: { from: 0.6, to: 1.2 }, alpha: { from: 0.7, to: 0.2 }, duration: 900, yoyo: true, repeat: -1 });
        const card = heroCard(this, W / 2, 480, heroId, { w: 260, h: 330 }).setScale(0);
        this.tweens.add({ targets: card, scale: 1, angle: { from: -20, to: 0 }, duration: 600, ease: 'Back.easeOut' });
        label(this, W / 2, 720, 'New hero!', 48, '#ffcc80');
        label(this, W / 2, 780, hero.name, 36);
        label(this, W / 2, 830, `${hero.rarity}  ·  ${hero.trait}`, 24, MUTED);
        label(this, W / 2, 875, 'Minted to your wallet as an NFT', 20, MUTED);
        button(this, W / 2, 990, 'Nice!', () => this.render(), { w: 400, color: C.good });
      },
    });
  }
}
