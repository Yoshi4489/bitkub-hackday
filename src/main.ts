import Phaser from 'phaser';
import { C, H, W } from './ui/ui';
import { Boot } from './scenes/Boot';
import { Lobby } from './scenes/Lobby';
import { Team } from './scenes/Team';
import { Battle } from './scenes/Battle';
import { Result } from './scenes/Result';
import { CreateAccount } from './scenes/CreateAccount';
import { Shop } from './scenes/Shop';
import { Opponents } from './scenes/Opponents';
import { Auction } from './scenes/Auction';

// Portrait 720x1280, scaled to fit any phone or desktop window.
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: W,
  height: H,
  backgroundColor: C.bg,
  transparent: true, // composite the 3D arena under the Phaser HUD
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 },
  scene: [Boot, Lobby, Team, Battle, Result, CreateAccount, Shop, Opponents, Auction],
});
