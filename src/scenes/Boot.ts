// Boot: preload assets, then open the Lobby.
// When Frong adds sprites, load them here as `hero_<id>` (public/assets/heroes/hero_<id>.png)
// and the hero cards pick them up with no other change.
import Phaser from 'phaser';
import { ARENAS, HEROES } from '../sim';

export class Boot extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    for (const { id } of HEROES) this.load.image(`hero_${id}`, `assets/heroes/hero_${id}.png`);
    this.load.image('clocktower', 'assets/towers/clocktower.png');
    for (const { id } of ARENAS) this.load.image(`arena_${id}`, `assets/arenas/arena_${id}.jpg`);
  }

  create() {
    this.scene.start('Lobby');
  }
}
