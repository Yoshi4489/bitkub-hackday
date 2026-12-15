// Shop: buy a specific Rare or Epic hero at a fixed price. Never a random roll, so it is not a loot box.
import Phaser from 'phaser';
import { HEROES } from './sim-placeholder';
import { C, MUTED, W, button, header, heroCard, label, tabBar, toast, withWallet } from '../ui/ui';
import { chain, type Token } from '../store/chain-stub';
import { ownedHeroes } from '../store/session';
import { SHOP_HEROES, SHOP_PRICES } from '../config';

export class Shop extends Phaser.Scene {
  constructor() {
    super('Shop');
  }

  create() {
    this.render();
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Shop', 'Pick the exact hero you want. No random rolls.');
    const owned = ownedHeroes();

    SHOP_HEROES.forEach((heroId, i) => {
      const y = 250 + i * 215;
      const hero = HEROES[heroId];
      const price = SHOP_PRICES[hero.rarity];
      this.add.rectangle(W / 2, y, W - 40, 200, C.panel).setStrokeStyle(2, C.panelLight);
      heroCard(this, 100, y, heroId, { w: 130, h: 175 });
      label(this, 190, y - 55, hero.name, 28).setOrigin(0, 0.5);
      label(this, 190, y - 15, `${hero.rarity}  ·  ${hero.trait}`, 20, MUTED, 340).setOrigin(0, 0.5);
      if (owned.includes(heroId)) {
        label(this, 190, y + 45, 'Owned ✓', 26, '#a5d6a7').setOrigin(0, 0.5);
      } else {
        button(this, 300, y + 50, `${price.KUB} KUB`, () => this.buy(heroId, 'KUB'), { w: 200, h: 64, size: 24 });
        button(this, 540, y + 50, `${price.USDT} USDT`, () => this.buy(heroId, 'USDT'), { w: 220, h: 64, size: 24, color: C.good });
      }
    });

    tabBar(this, 'Shop');
  }

  private async buy(heroId: number, token: Token) {
    if (!chain.hasAccount) return toast(this, 'Create an account first (Lobby → Ranked)');
    const ok = await withWallet(this, () => chain.buyHero(heroId, token).then(() => true));
    if (!ok) return;
    this.render();
    toast(this, `${HEROES[heroId].name} is yours`);
  }
}
