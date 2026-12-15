// Brass chest model + the flashy open sequence. Shapes only, no assets.
import Phaser from 'phaser';
import { ring } from './fx';

const BRASS = 0xbb8546, GOLD = 0xedbe73, DARK = 0x5a3a1c, WOOD = 0x7a4a24;

export type Chest = { root: Phaser.GameObjects.Container; lid: Phaser.GameObjects.Container };

/** Wooden chest with brass bands and a lock. The lid hinges at the back edge of the body. */
export function chestModel(scene: Phaser.Scene, x: number, y: number, scale = 1): Chest {
  const body = scene.add.graphics();
  body.fillStyle(DARK).fillRoundedRect(-84, -12, 168, 104, 10);
  body.fillStyle(WOOD).fillRoundedRect(-80, -8, 160, 96, 8);
  body.lineStyle(2, DARK, 0.6);
  for (const py of [16, 40, 64]) body.lineBetween(-80, py, 80, py); // planks
  body.fillStyle(BRASS).fillRect(-62, -8, 22, 96).fillRect(40, -8, 22, 96);
  body.fillStyle(GOLD).fillRect(-62, -8, 6, 96).fillRect(40, -8, 6, 96);
  body.fillStyle(BRASS).fillRect(-84, 74, 168, 18);
  const lock = scene.add.graphics();
  lock.fillStyle(DARK).fillRoundedRect(-19, -12, 38, 46, 8);
  lock.fillStyle(GOLD).fillRoundedRect(-16, -9, 32, 40, 7);
  lock.fillStyle(DARK).fillCircle(0, 8, 6).fillRect(-2.5, 8, 5, 12);
  const lidArt = scene.add.graphics();
  lidArt.fillStyle(DARK).fillRoundedRect(-88, -64, 176, 62, { tl: 34, tr: 34, bl: 4, br: 4 });
  lidArt.fillStyle(WOOD).fillRoundedRect(-84, -60, 168, 56, { tl: 30, tr: 30, bl: 2, br: 2 });
  lidArt.fillStyle(BRASS).fillRect(-62, -60, 22, 56).fillRect(40, -60, 22, 56);
  lidArt.fillStyle(GOLD).fillRect(-62, -60, 6, 56).fillRect(40, -60, 6, 56).fillRoundedRect(-84, -10, 168, 8, 2);
  lidArt.fillStyle(0xffffff, 0.18).fillRoundedRect(-70, -54, 140, 8, 4);
  const lid = scene.add.container(0, -8, [lidArt]);
  const root = scene.add.container(x, y, [body, lock, lid]).setScale(scale);
  return { root, lid };
}

/** Soft glow that breathes; returns the circles so callers can tint or scale them. */
export function glow(scene: Phaser.Scene, x: number, y: number, color: number, r: number, alpha = 0.3) {
  const layers = [1, 0.7, 0.45].map((k) => scene.add.circle(x, y, r * k, color, alpha * (1.4 - k)));
  scene.tweens.add({ targets: layers, scale: 1.12, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return layers;
}

/** Idle shop look: bobbing chest, breathing glow, twinkling sparkles. Tweens die with the scene's tweens.killAll(). */
export function idleChest(scene: Phaser.Scene, x: number, y: number, scale: number) {
  glow(scene, x, y, 0xedbe73, 125);
  const chest = chestModel(scene, x, y, scale);
  scene.tweens.add({ targets: chest.root, y: y - 12, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  scene.tweens.add({ targets: chest.lid, angle: -2, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  for (let i = 0; i < 6; i++) {
    const s = scene.add.star(x + Phaser.Math.Between(-150, 150), y + Phaser.Math.Between(-150, 90), 4, 3, 11, 0xfff3c4).setAlpha(0);
    scene.tweens.add({ targets: s, alpha: 1, scale: { from: 0.2, to: 1 }, angle: 90, duration: 700, yoyo: true, repeat: -1, delay: i * 330, repeatDelay: 900 });
  }
  return chest;
}

/** Coins and sparks that fly up then fall under gravity. */
function burst(scene: Phaser.Scene, x: number, y: number, colors: number[], count: number) {
  for (let i = 0; i < count; i++) {
    const a = Phaser.Math.FloatBetween(-Math.PI * 0.95, -Math.PI * 0.05);
    const v = Phaser.Math.FloatBetween(180, 400);
    const vx = Math.cos(a) * v, vy = Math.sin(a) * v;
    const bit = i % 3 === 0
      ? scene.add.star(x, y, 4, 4, 11, colors[i % colors.length])
      : scene.add.circle(x, y, Phaser.Math.Between(5, 10), colors[i % colors.length]);
    bit.setDepth(4500);
    scene.tweens.addCounter({
      from: 0, to: 1.1, duration: 1100, ease: 'Linear',
      onUpdate: (t) => {
        const s = t.getValue() ?? 0;
        bit.setPosition(x + vx * s, y + vy * s + 700 * s * s).setAlpha(Math.min(1, (1.1 - s) * 3)).setAngle(s * 400);
      },
      onComplete: () => bit.destroy(),
    });
  }
}

/** Rotating light rays behind the reveal. */
function rays(scene: Phaser.Scene, x: number, y: number, color: number) {
  const g = scene.add.graphics({ x, y }).setAlpha(0).setDepth(-1); // behind header and tab bar
  g.fillStyle(color, 0.35);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, b = a + 0.17;
    g.fillTriangle(0, 0, Math.cos(a) * 420, Math.sin(a) * 420, Math.cos(b) * 420, Math.sin(b) * 420);
  }
  scene.tweens.add({ targets: g, alpha: 1, duration: 500 });
  scene.tweens.add({ targets: g, angle: 360, duration: 16000, repeat: -1 });
  return g;
}

/**
 * Shake, flash, lid pops, loot sprays, rays appear. Calls `onReveal(x, y)` at the burst
 * so the caller can drop in the hero card; `intensity` 1..4 follows rarity.
 */
export function playChestOpen(scene: Phaser.Scene, x: number, y: number, color: number, intensity: number, onReveal: (x: number, y: number) => void) {
  const aura = scene.add.circle(x, y, 40, color, 0.5).setDepth(-1);
  const chest = chestModel(scene, x, y, 1.7);
  scene.tweens.add({ targets: aura, scale: 5 + intensity * 0.5, alpha: 0.18, duration: 1500, ease: 'Quad.easeIn' });
  scene.tweens.add({ targets: chest.root, y: y + 10, duration: 200 }); // sets down
  let n = 0;
  const shake = () => {
    n++;
    const amp = 4 + n * 4;
    scene.tweens.add({
      targets: chest.root, angle: { from: -amp, to: amp }, duration: Math.max(40, 95 - n * 12), yoyo: true, repeat: 3 + n,
      onComplete: () => {
        ring(scene, x, y, color, 40, 120 + n * 40);
        if (n < 2 + Math.ceil(intensity / 2)) scene.time.delayedCall(120, shake); else pop();
      },
    });
  };
  const pop = () => {
    const flash = scene.add.rectangle(scene.scale.width / 2, scene.scale.height / 2, scene.scale.width, scene.scale.height, 0xffffff).setDepth(6000);
    scene.tweens.add({ targets: flash, alpha: 0, duration: 650, onComplete: () => flash.destroy() });
    scene.cameras.main.shake(300, 0.006 * intensity);
    chest.root.setAngle(0);
    scene.tweens.add({ targets: chest.lid, y: -90, angle: -28, scaleY: 0.5, duration: 260, ease: 'Back.easeOut' });
    [40, 90, 150].forEach((r, i) => ring(scene, x, y - 30, i === 1 ? 0xffffff : color, r / 3, r * 3));
    burst(scene, x, y - 40, [0xffd37a, 0xfff3c4, color, 0xffffff], 18 + intensity * 10);
    rays(scene, x, y - 60, color);
    scene.tweens.add({ targets: chest.root, y: y + 260, alpha: 0, duration: 700, delay: 500, ease: 'Quad.easeIn' });
    onReveal(x, y - 60);
  };
  shake();
}
