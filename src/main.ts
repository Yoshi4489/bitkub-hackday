// Placeholder entry so `npm run build` and the Vercel deploy work. Korn replaces
// this scene with Boot/Lobby/Team/Battle (see docs/project-structure.md).
import Phaser from 'phaser';
import { PALETTE } from './theme';

class Placeholder extends Phaser.Scene {
  constructor() {
    super('placeholder');
  }
  create() {
    const { width, height } = this.scale;
    this.add.text(width / 2, height / 2, 'Brass Hours Duel', { fontSize: '32px', color: PALETTE.polishedBrass }).setOrigin(0.5);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: PALETTE.smoke,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [Placeholder],
});
