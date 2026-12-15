import Phaser from 'phaser';
import { C, H, W } from './ui/ui';
import { Boot } from './scenes/Boot';
import { Lobby } from './scenes/Lobby';
import { Team } from './scenes/Team';
import { Battle } from './scenes/Battle';
import { Result } from './scenes/Result';
import { CreateAccount } from './scenes/CreateAccount';
import { Chests } from './scenes/Chests';
import { Shop } from './scenes/Shop';
import { Opponents } from './scenes/Opponents';

// Portrait 720x1280, scaled to fit any phone or desktop window.
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: W,
  height: H,
  backgroundColor: C.bg,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 },
  scene: [Boot, Lobby, Team, Battle, Result, CreateAccount, Chests, Shop, Opponents],
});
