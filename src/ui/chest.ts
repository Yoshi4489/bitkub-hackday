import Phaser from 'phaser';
import { hex, PALETTE } from '../theme';
import { ring } from './fx';

const INK = hex(PALETTE.smoke), IRON = hex(PALETTE.castIron), SEPIA = hex(PALETTE.sepia);
const GOLD = hex(PALETTE.brass), LIGHT = hex(PALETTE.polishedBrass), AMBER = hex(PALETTE.amber);
const IVORY = hex(PALETTE.ivory);

function clockFace(g: Phaser.GameObjects.Graphics, radius: number) {
  for (let i = 0; i < 60; i++) {
    const a = i * Math.PI / 30;
    const major = i % 5 === 0;
    const r = radius * (major ? 0.86 : 0.94);
    g.lineStyle(radius / (major ? 48 : 110), major ? LIGHT : GOLD)
      .lineBetween(Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * radius, Math.cos(a) * radius);
  }
}

// Pieces share a local origin on the seam so the lid can pivot behind the front panel.
export function chestModel(scene: Phaser.Scene, x: number, y: number, scale = 1) {
  const body = scene.add.graphics();
  const lid = scene.add.graphics();
  for (const [part, top, height, radius] of [[body, 0, 72, 8], [lid, -64, 64, 26]] as const) {
    const corners = { tl: radius, tr: radius, bl: 5, br: 5 };
    part.fillStyle(INK, 0.65).fillRoundedRect(-108, top + 6, 226, height, corners);
    part.fillStyle(INK).fillRoundedRect(-113, top, 226, height, corners);
    part.fillStyle(SEPIA).fillRoundedRect(-110, top + 2, 220, height - 4, corners);
    part.fillStyle(GOLD).fillRoundedRect(-108, top + 3, 216, height - 9, corners);
    part.fillStyle(INK).fillRoundedRect(-102, top + 8, 204, height - 17, corners);
    part.fillStyle(IRON).fillRoundedRect(-99, top + 10, 198, height - 27, corners);
    part.fillStyle(SEPIA).fillRoundedRect(-90, top + 13, 180, 3, 1);
    for (const side of [-1, 1]) {
      const cx = side * 73;
      part.fillStyle(INK).fillRect(cx - 13, top, 26, height);
      part.fillStyle(SEPIA).fillRect(cx - 11, top + 1, 22, height - 3);
      part.fillStyle(GOLD).fillRect(cx - 10, top + 2, 17, height - 7);
      part.fillStyle(LIGHT).fillRect(cx - 9, top + 3, 4, height - 9);
      for (const cy of [top + 12, top + height - 15]) {
        part.fillStyle(SEPIA).fillCircle(cx, cy, 4);
        part.fillStyle(LIGHT).fillCircle(cx - 1, cy - 1, 2);
      }
      const px = side * 46, py = top + height / 2;
      part.fillStyle(LIGHT).fillTriangle(px - 7, py - 10, px + 7, py - 10, px, py);
      part.fillStyle(GOLD).fillTriangle(px - 7, py + 10, px + 7, py + 10, px, py);
    }
  }
  for (const width of [12, 6, 2]) {
    body.fillStyle(AMBER, 2 / width).fillRect(-106, 2 - width / 2, 212, width);
  }
  const dial = scene.add.graphics();
  for (const [r, color] of [[39, INK], [36, GOLD], [34, LIGHT], [32, SEPIA], [29, INK]]) {
    dial.fillStyle(color).fillCircle(0, 0, r);
  }
  clockFace(dial, 26);
  const hands = scene.add.graphics();
  hands.lineStyle(3, LIGHT).lineBetween(-10, -9, 0, 0).lineBetween(0, 0, 13, -14);
  hands.fillStyle(AMBER).fillCircle(0, 0, 4);
  const lock = scene.add.container(0, 0, [dial, hands]);
  const root = scene.add.container(x, y, [lid, body, lock]).setScale(scale);
  return { root, lid, lock, hands };
}

export function idleChest(scene: Phaser.Scene, x: number, y: number, scale: number) {
  const light = scene.add.graphics({ x, y });
  for (let radius = 245; radius >= 50; radius -= 10) {
    light.fillStyle(AMBER, 0.045).fillCircle(-10, -8, radius);
  }
  const halo = scene.add.graphics({ x, y }).setAlpha(0.58);
  clockFace(halo, 204);
  halo.lineStyle(2, GOLD, 0.5).strokeCircle(0, 0, 212).strokeCircle(0, 0, 170);
  const shadow = scene.add.ellipse(x + 9, y + 139, 344, 25, INK, 0.75);
  const chest = chestModel(scene, x, y, scale);
  const breathe = { duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' };
  scene.tweens.add({ targets: shadow, scaleX: 0.8, alpha: 0.35, ...breathe });
  scene.tweens.add({ targets: chest.root, y: y - 12, ...breathe });
  scene.tweens.add({ targets: chest.hands, angle: 360, duration: 30000, repeat: -1, ease: 'Stepped', easeParams: [60] });
  for (let i = 0; i < 10; i++) {
    const px = x + (i % 2 ? 1 : -1) * (137 + i * 14);
    const py = y + Math.sin(i * 4) * 120;
    const spark = scene.add.star(px, py, 4, 2, 10, i % 3 ? LIGHT : AMBER).setAlpha(0);
    scene.tweens.add({ targets: spark, alpha: 1, y: py - 30, angle: 90, delay: i * 230, ...breathe });
  }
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
      targets: chest.root, angle: { from: -amp, to: amp }, duration: Math.max(40, 95 - n * 12), yoyo: true, repeat: 1 + n,
      onComplete: () => {
        ring(scene, x, y, color, 40, 120 + n * 40);
        if (n < 2 + Math.ceil(intensity / 2)) scene.time.delayedCall(120, shake); else pop();
      },
    });
  };
  const pop = () => {
    const flash = scene.add.circle(x, y, 180, LIGHT, 0.8).setDepth(4600);
    scene.tweens.add({ targets: flash, alpha: 0, duration: 650, onComplete: () => flash.destroy() });
    scene.cameras.main.shake(300, 0.006 * intensity);
    chest.root.setAngle(0);
    scene.tweens.add({ targets: chest.lid, y: -58, scaleY: -0.32, duration: 330, ease: 'Back.easeOut' });
    [40, 90, 150].forEach((r, i) => ring(scene, x, y - 30, i === 1 ? IVORY : color, r / 3, r * 3));
    burst(scene, x, y - 40, [GOLD, LIGHT, color, IVORY], 18 + intensity * 10);
    rays(scene, x, y - 60, color);
    scene.tweens.add({ targets: chest.root, y: y + 260, alpha: 0, duration: 700, delay: 500, ease: 'Quad.easeIn' });
    onReveal(x, y - 60);
  };
  scene.tweens.add({ targets: chest.hands, angle: 720, duration: 620, ease: 'Cubic.easeIn' });
  scene.tweens.add({
    targets: chest.lock, scale: 1.4, alpha: 0, duration: 240, delay: 620, onComplete: shake,
  });
}
