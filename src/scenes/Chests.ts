// Chests: earned by ranked wins (never sold). Opening one mints a hero NFT.
import Phaser from 'phaser';
import { HEROES } from './sim-placeholder';
import { C, MUTED, W, button, header, heroCard, label, tabBar, withWallet } from '../ui/ui';
import { chain } from '../store/chain-stub';

export class Chests extends Phaser.Scene {
  constructor() {
    super('Chests');
  }

  create() {
    this.render();
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Chests', 'Win ranked matches to earn chests (max 5)');
    label(this, W / 2, 180, `You have ${chain.chests} / 5`, 34);

    const chest = this.add.container(W / 2, 430, [
      this.add.rectangle(0, 20, 280, 180, 0x8d5a2b).setStrokeStyle(8, 0xffca28),
      this.add.rectangle(0, -80, 300, 70, 0xa86b34).setStrokeStyle(8, 0xffca28),
      this.add.rectangle(0, -40, 50, 60, 0xffca28),
    ]);
    if (!chain.chests) chest.setAlpha(0.35);

    button(this, W / 2, 700, 'Open chest', () => this.open(chest), { w: 560, enabled: chain.chests > 0 });
    label(this, W / 2, 800, 'Odds: Common 60%  ·  Rare 28%  ·  Epic 10%  ·  Legendary 2%', 22, MUTED);
    label(this, W / 2, 840, 'Each hero is minted to your wallet as an NFT.', 22, MUTED);
    button(this, W / 2, 960, 'Back to Lobby', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight });
    tabBar(this, 'Lobby');
  }

  private async open(chest: Phaser.GameObjects.Container) {
    const shake = this.tweens.add({ targets: chest, angle: { from: -6, to: 6 }, duration: 90, yoyo: true, repeat: -1 });
    const heroId = await withWallet(this, () => chain.openChest(), 'Confirm in your wallet… then rolling');
    shake.stop();
    if (heroId === undefined) return this.render();
    this.reveal(heroId);
  }

  private reveal(heroId: number) {
    this.children.removeAll(true);
    const hero = HEROES[heroId];
    this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0.7);
    const glow = this.add.circle(W / 2, 480, 220, 0xffca28, 0.25);
    this.tweens.add({ targets: glow, scale: { from: 0.6, to: 1.2 }, alpha: { from: 0.6, to: 0.15 }, duration: 900, yoyo: true, repeat: -1 });
    const card = heroCard(this, W / 2, 480, heroId, { w: 260, h: 330 }).setScale(0);
    this.tweens.add({ targets: card, scale: 1, angle: { from: -20, to: 0 }, duration: 600, ease: 'Back.easeOut' });
    label(this, W / 2, 140, 'New hero!', 56, '#ffcc80');
    label(this, W / 2, 720, `${hero.name}`, 40);
    label(this, W / 2, 775, `${hero.rarity}  ·  ${hero.trait}`, 26, MUTED);
    button(this, W / 2, 920, 'Nice!', () => this.render(), { w: 400, color: C.good });
  }
}
