// Black and yellow look shared by the Lobby and Team screens (Night Market Duel).
// Drawn with shapes only, so it works before any UI art lands.
import Phaser from 'phaser';
import { H, W } from './ui';

export const BG = {
  black: 0x0b0b0d, panel: 0x17171b, panelLight: 0x2a2a31, plate: 0x111114,
  yellow: 0xffc400, yellowDark: 0xb88a00,
};
export const INK = '#111111';
export const CREAM = '#fff8e1';
export const SOFT = '#a8a39a';
export const GOLD = '#ffc400';
const HEAD = 'Kanit, system-ui, sans-serif';
const BODY = 'Prompt, system-ui, sans-serif';
type Scene = Phaser.Scene;

export function txt(scene: Scene, x: number, y: number, s: string, size: number, color = CREAM,
  o: { head?: boolean; ox?: number; stroke?: boolean; wrap?: number } = {}) {
  const t = scene.add.text(x, y, s, {
    fontFamily: o.head ? HEAD : BODY, fontSize: `${size}px`, color, fontStyle: o.head ? 'bold' : 'normal', align: 'center',
    wordWrap: o.wrap ? { width: o.wrap } : undefined,
  }).setOrigin(o.ox ?? 0.5, 0.5);
  if (o.stroke) t.setStroke('#000000', Math.max(3, size / 8));
  return t;
}

export function box(scene: Scene, x: number, y: number, w: number, h: number, fill: number, r = 18, stroke?: number, line = 3, alpha = 1) {
  const g = scene.add.graphics();
  g.fillStyle(fill, alpha).fillRoundedRect(x - w / 2, y - h / 2, w, h, r);
  if (stroke !== undefined) g.lineStyle(line, stroke, 1).strokeRoundedRect(x - w / 2, y - h / 2, w, h, r);
  return g;
}

/** Chunky button: yellow face with black text, or dark face with yellow text when `dark`. */
export function btn(scene: Scene, x: number, y: number, w: number, h: number, text: string, onClick: () => void,
  o: { dark?: boolean; size?: number; enabled?: boolean; depth?: number } = {}) {
  const { dark = false, size = 28, enabled = true, depth = 0 } = o;
  const face = dark ? BG.panelLight : BG.yellow;
  const base = dark ? 0x000000 : BG.yellowDark;
  const r = Math.min(20, h / 2);
  const g = scene.add.graphics();
  g.fillStyle(enabled ? base : 0x2a2a2a).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, r);
  g.fillStyle(enabled ? face : 0x3a3a3a).fillRoundedRect(-w / 2, -h / 2, w, h - 4, r);
  g.fillStyle(0xffffff, enabled ? 0.22 : 0.06).fillRoundedRect(-w / 2 + 8, -h / 2 + 5, w - 16, (h - 4) * 0.36, r * 0.7);
  g.lineStyle(dark ? 2 : 3, dark ? BG.yellow : 0x000000, 0.9).strokeRoundedRect(-w / 2, -h / 2, w, h + 6, r);
  const label = txt(scene, 0, -2, text, size, enabled ? (dark ? GOLD : INK) : '#7a766c', { head: true });
  const c = scene.add.container(x, y, [g, label]).setDepth(depth);
  if (enabled) {
    const hit = scene.add.zone(0, 0, w, h + 6).setInteractive({ useHandCursor: true });
    c.add(hit);
    hit.on('pointerdown', () => c.setScale(0.95));
    hit.on('pointerout', () => c.setScale(1));
    hit.on('pointerup', () => { c.setScale(1); onClick(); });
  }
  return c;
}

export function background(scene: Scene) {
  const g = scene.add.graphics();
  g.fillGradientStyle(BG.black, BG.black, BG.panel, BG.panel, 1).fillRect(0, 0, W, H);
  g.lineStyle(2, BG.yellow, 0.04);
  for (let i = -H; i < W + H; i += 64) {
    g.lineBetween(i, 0, i + H, H);
    g.lineBetween(i, H, i + H, 0);
  }
}

export function titleBar(scene: Scene, title: string) {
  scene.add.rectangle(W / 2, 50, W, 100, BG.plate);
  const g = scene.add.graphics();
  for (let x = 0; x < W; x += 40) g.fillStyle(x % 80 ? 0x000000 : BG.yellow).fillRect(x, 96, 40, 8);
  txt(scene, W / 2, 48, title, 44, GOLD, { head: true, stroke: true });
}

/** Bottom tabs: Team / Lobby / Shop, the active one raised in yellow. */
export function tabs(scene: Scene, active: string) {
  const list = [{ name: 'Team', icon: '🃏' }, { name: 'Lobby', icon: '⚔️' }, { name: 'Shop', icon: '🛍️' }];
  const y = H - 60, tw = W / 3;
  scene.add.rectangle(W / 2, y, W, 120, BG.plate).setStrokeStyle(3, BG.yellow);
  list.forEach((t, i) => {
    const x = tw * i + tw / 2;
    if (t.name === active) {
      box(scene, x, y - 8, tw - 4, 136, BG.yellowDark, 22, 0x000000, 3);
      box(scene, x, y - 12, tw - 12, 124, BG.yellow, 20);
      txt(scene, x, y - 30, t.icon, 46);
      txt(scene, x, y + 26, t.name, 24, INK, { head: true });
    } else {
      box(scene, x, y, tw - 14, 100, BG.panel, 18, BG.panelLight, 2);
      txt(scene, x, y - 16, t.icon, 38);
      txt(scene, x, y + 30, t.name, 20, SOFT, { head: true });
      scene.add.zone(x, y, tw, 120).setInteractive({ useHandCursor: true }).on('pointerup', () => scene.scene.start(t.name));
    }
  });
}
