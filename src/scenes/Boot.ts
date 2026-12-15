// Boot: preload assets, then open the Lobby.
// When Frong adds sprites, load them here as `hero_<id>` (public/assets/heroes/hero_<id>.png)
// and the hero cards pick them up with no other change.
import Phaser from 'phaser';

export class Boot extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    // this.load.image('hero_0', 'assets/heroes/hero_0.png');
  }

  create() {
    this.scene.start('Lobby');
  }
}
