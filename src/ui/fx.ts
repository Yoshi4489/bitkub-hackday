// Small visual effects shared by scenes: floating numbers, puffs, gears. Shapes only, no assets needed.
import Phaser from 'phaser';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** A number or word that floats up and fades, e.g. "-25", "+25", "BLOCK". */
export function floatText(scene: Phaser.Scene, x: number, y: number, text: string, color = '#ffffff', size = 28) {
  const t = scene.add
    .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#16161a', strokeThickness: 5 })
    .setOrigin(0.5)
    .setDepth(5000);
  scene.tweens.add({ targets: t, y: y - 46, alpha: 0, duration: 750, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
}

/** A short burst of circles, for deaths and spawns. */
export function puff(scene: Phaser.Scene, x: number, y: number, color: number, count = 7, radius = 34) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const dot = scene.add.circle(x, y, 7 + (i % 3) * 2, color, 0.9).setDepth(4000);
    scene.tweens.add({
      targets: dot,
      x: x + Math.cos(a) * radius,
      y: y + Math.sin(a) * radius,
      scale: 0.2,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => dot.destroy(),
    });
  }
}

/** An expanding ring. */
export function ring(scene: Phaser.Scene, x: number, y: number, color: number, from = 14, to = 52) {
  const r = scene.add.circle(x, y, from).setStrokeStyle(4, color, 0.95).setDepth(4000);
  scene.tweens.add({ targets: r, scale: to / from, alpha: 0, duration: 380, onComplete: () => r.destroy() });
}

/** Draws a gear outline into a Graphics object, centred on (0,0). */
export function drawGear(g: Phaser.GameObjects.Graphics, radius: number, teeth: number, fill: number, line: number, alpha = 1) {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : radius * 0.8;
    pts.push(new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    const a2 = ((i + 0.5) / (teeth * 2)) * Math.PI * 2;
    pts.push(new Phaser.Math.Vector2(Math.cos(a2) * r, Math.sin(a2) * r));
  }
  g.fillStyle(fill, alpha);
  g.lineStyle(3, line, alpha);
  g.fillPoints(pts, true);
  g.strokePoints(pts, true);
  g.fillStyle(0x16161a, alpha);
  g.fillCircle(0, 0, radius * 0.28);
  g.strokeCircle(0, 0, radius * 0.28);
}
