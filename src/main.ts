// Placeholder entry so `npm run build` and the Vercel deploy work. Korn replaces
// this scene with Boot/Lobby/Team/Battle (see docs/project-structure.md).
import Phaser from 'phaser';

class Placeholder extends Phaser.Scene {
  constructor() {
    super('placeholder');
  }
  create() {
    const { width, height } = this.scale;
    this.add.text(width / 2, height / 2, 'Night Market Duel', { fontSize: '32px', color: '#ffd37a' }).setOrigin(0.5);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#140d1f',
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [Placeholder],
});
