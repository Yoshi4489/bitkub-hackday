// Brass Hours look from THEME.md, shared by the Lobby and Team screens (Night Market Duel):
// ~70% smoke/cast iron, ~25% brass frames, ~5% amber for what you can tap.
// Drawn with shapes only, so it works before any UI art lands.
import Phaser from 'phaser';
import { H, W } from './ui';

export const BG = {
  black: 0x16161a, panel: 0x343338, panelLight: 0x4a4540, plate: 0x1d1d22, sepia: 0x615348,
  brass: 0xbb8546, polished: 0xedbe73, amber: 0xff9125, amberDark: 0xa8560d, wine: 0x622e24,
};
export const INK = '#16161A';
export const CREAM = '#F7DCA0';
export const SOFT = '#b5a48c';
export const GOLD = '#EDBE73';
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

/** Chunky button: amber face with dark text, or cast-iron face with brass text when `dark`. */
export function btn(scene: Scene, x: number, y: number, w: number, h: number, text: string, onClick: () => void,
  o: { dark?: boolean; size?: number; enabled?: boolean; depth?: number } = {}) {
  const { dark = false, size = 28, enabled = true, depth = 0 } = o;
  const face = dark ? BG.panel : BG.amber;
  const base = dark ? 0x0b0b0d : BG.amberDark;
  const r = Math.min(20, h / 2);
  const g = scene.add.graphics();
  g.fillStyle(enabled ? base : 0x2a2a2a).fillRoundedRect(-w / 2, -h / 2 + 6, w, h, r);
  g.fillStyle(enabled ? face : 0x3a3a3a).fillRoundedRect(-w / 2, -h / 2, w, h - 4, r);
  g.fillStyle(0xffffff, enabled ? 0.22 : 0.06).fillRoundedRect(-w / 2 + 8, -h / 2 + 5, w - 16, (h - 4) * 0.36, r * 0.7);
  g.lineStyle(dark ? 3 : 3, dark ? BG.brass : BG.polished, 0.95).strokeRoundedRect(-w / 2, -h / 2, w, h + 6, r);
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
  g.fillGradientStyle(BG.black, BG.black, 0x2a2420, 0x2a2420, 1).fillRect(0, 0, W, H);
  g.lineStyle(2, BG.brass, 0.05);
  for (let i = -H; i < W + H; i += 64) {
    g.lineBetween(i, 0, i + H, H);
    g.lineBetween(i, H, i + H, 0);
  }
}

export function titleBar(scene: Scene, title: string) {
  scene.add.rectangle(W / 2, 50, W, 100, BG.plate);
  const g = scene.add.graphics();
  for (let x = 0; x < W; x += 40) g.fillStyle(x % 80 ? BG.wine : BG.brass).fillRect(x, 96, 40, 8);
  txt(scene, W / 2, 48, title, 44, GOLD, { head: true, stroke: true });
}

/** Bottom tabs: Team / Lobby / Shop / Auction, the active one raised in amber. */
export function tabs(scene: Scene, active: string) {
  const list = [{ name: 'Team', icon: '🃏' }, { name: 'Lobby', icon: '⚔️' }, { name: 'Shop', icon: '🛍️' }, { name: 'Auction', icon: '🔨' }];
  const y = H - 60, tw = W / list.length;
  scene.add.rectangle(W / 2, y, W, 120, BG.plate).setStrokeStyle(3, BG.brass);
  list.forEach((t, i) => {
    const x = tw * i + tw / 2;
    if (t.name === active) {
      box(scene, x, y - 8, tw - 4, 136, BG.amberDark, 22, BG.polished, 3);
      box(scene, x, y - 12, tw - 12, 124, BG.amber, 20);
      txt(scene, x, y - 30, t.icon, 46);
      txt(scene, x, y + 26, t.name, 24, INK, { head: true });
    } else {
      box(scene, x, y, tw - 14, 100, BG.panel, 18, BG.brass, 2);
      txt(scene, x, y - 16, t.icon, 38);
      txt(scene, x, y + 30, t.name, 20, SOFT, { head: true });
      scene.add.zone(x, y, tw, 120).setInteractive({ useHandCursor: true }).on('pointerup', () => scene.scene.start(t.name));
    }
  });
}
