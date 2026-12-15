// Reusable UI pieces: text, buttons, hero cards, tab bar, toast and a wallet "busy" overlay.
// Everything is drawn with shapes until Frong's UI art lands in public/assets/ui/.
import Phaser from 'phaser';
import { HEROES } from './heroes';

export const W = 720;
export const H = 1280;
export const C = {
  // Brass Hours palette (THEME.md)
  bg: 0x16161a, // smoke
  panel: 0x343338, // cast iron
  panelLight: 0x4d4a50,
  accent: 0xff9125, // amber
  steam: 0xedbe73, // polished brass: the steam colour
  chili: 0xedbe73, // old key name, kept so older scenes compile
  brass: 0xbb8546,
  sepia: 0x615348,
  wine: 0x622e24,
  good: 0x6fa05a,
  player: 0x4fc3c7, // friendly units: teal
  rival: 0xd9503f, // enemy units: red
  disabled: 0x3a383d,
};
export const TEXT = '#fff5e6';
export const MUTED = '#b8a9d9';
export const RARITY_COLOR: Record<string, number> = { Common: 0x9e9e9e, Rare: 0x42a5f5, Epic: 0xab47bc, Legendary: 0xffca28 };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

type Scene = Phaser.Scene;

export function label(scene: Scene, x: number, y: number, str: string, size = 32, color = TEXT, wrap = W - 60) {
  return scene.add
    .text(x, y, str, { fontFamily: FONT, fontSize: `${size}px`, color, align: 'center', wordWrap: { width: wrap } })
    .setOrigin(0.5);
}

export type ButtonOpts = { w?: number; h?: number; color?: number; size?: number; enabled?: boolean };

export function button(scene: Scene, x: number, y: number, text: string, onClick: () => void, o: ButtonOpts = {}) {
  const { w = 320, h = 88, color = C.accent, size = 32, enabled = true } = o;
  const bg = scene.add.rectangle(0, 0, w, h, enabled ? color : C.disabled).setStrokeStyle(3, 0x000000, 0.35);
  const t = label(scene, 0, 0, text, size, enabled ? TEXT : MUTED, w - 16);
  const c = scene.add.container(x, y, [bg, t]);
  if (enabled) {
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerdown', () => c.setScale(0.96));
    bg.on('pointerout', () => c.setScale(1));
    bg.on('pointerup', () => {
      c.setScale(1);
      onClick();
    });
  }
  return c;
}

export type CardOpts = { w?: number; h?: number; selected?: boolean; dim?: boolean; onClick?: () => void };

/** A hero card. Uses the `hero_<id>` texture when Frong's sprite is loaded, else a coloured disc. */
export function heroCard(scene: Scene, x: number, y: number, heroId: number, o: CardOpts = {}) {
  const { w = 140, h = 180, selected = false, dim = false, onClick } = o;
  const hero = HEROES[heroId];
  const parts: Phaser.GameObjects.GameObject[] = [];
  const bg = scene.add
    .rectangle(0, 0, w, h, selected ? C.panelLight : C.panel)
    .setStrokeStyle(selected ? 6 : 4, selected ? C.accent : RARITY_COLOR[hero.rarity]);
  parts.push(bg);
  const key = `hero_${heroId}`;
  if (scene.textures.exists(key)) {
    parts.push(scene.add.image(0, -h * 0.1, key).setDisplaySize(w * 0.7, w * 0.7));
  } else {
    parts.push(scene.add.circle(0, -h * 0.12, w * 0.27, hero.color).setStrokeStyle(3, 0x000000, 0.3));
    const initials = hero.name.split(' ').map((p) => p[0]).join('').slice(0, 2);
    parts.push(label(scene, 0, -h * 0.12, initials, Math.round(w * 0.2), '#1a1326'));
  }
  parts.push(label(scene, 0, h * 0.3, hero.name, Math.max(14, Math.round(w * 0.12)), TEXT, w - 8));
  parts.push(scene.add.circle(-w / 2 + 20, -h / 2 + 20, 18, C.chili).setStrokeStyle(2, 0xffffff));
  parts.push(label(scene, -w / 2 + 20, -h / 2 + 20, String(hero.cost), 22));
  const c = scene.add.container(x, y, parts).setAlpha(dim ? 0.45 : 1);
  if (onClick) {
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerup', onClick);
  }
  return c;
}

/** Fade the camera out, then switch scene. */
export function fadeTo(scene: Scene, key: string, data?: object, ms = 250) {
  scene.cameras.main.once('camerafadeoutcomplete', () => scene.scene.start(key, data));
  scene.cameras.main.fadeOut(ms, 22, 22, 26);
}
export const fadeIn = (scene: Scene, ms = 250) => scene.cameras.main.fadeIn(ms, 22, 22, 26);

export function header(scene: Scene, title: string, subtitle?: string) {
  scene.add.rectangle(W / 2, 55, W, 110, C.panel);
  label(scene, W / 2, subtitle ? 40 : 55, title, 40);
  if (subtitle) label(scene, W / 2, 84, subtitle, 22, MUTED);
}

const TABS = [
  { name: 'Team', scene: 'Team' },
  { name: 'Lobby', scene: 'Lobby' },
  { name: 'Shop', scene: 'Shop' },
  { name: 'Auction', scene: '' }, // stretch goal, not built yet
];

export function tabBar(scene: Scene, active: string) {
  const tabW = W / TABS.length;
  scene.add.rectangle(W / 2, H - 60, W, 120, C.panel).setStrokeStyle(2, C.panelLight);
  TABS.forEach((t, i) => {
    const x = tabW * i + tabW / 2;
    const isActive = t.name === active;
    if (isActive) scene.add.rectangle(x, H - 60, tabW - 12, 100, C.panelLight);
    const l = label(scene, x, H - 60, t.scene ? t.name : `${t.name}\nsoon`, 26, isActive ? TEXT : MUTED);
    if (t.scene && !isActive) {
      const hit = scene.add.rectangle(x, H - 60, tabW, 120, 0x000000, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => scene.scene.start(t.scene));
      l.setDepth(1);
    }
  });
}

export function toast(scene: Scene, msg: string, y = H - 190) {
  const t = label(scene, W / 2, y, msg, 26, TEXT, W - 120).setDepth(1001);
  const bg = scene.add
    .rectangle(W / 2, y, Math.min(W - 60, t.width + 48), t.height + 28, 0x000000, 0.8)
    .setDepth(1000);
  scene.tweens.add({ targets: [t, bg], alpha: 0, delay: 1800, duration: 400, onComplete: () => { t.destroy(); bg.destroy(); } });
}

/** Friendly text for wallet and contract errors. Error 4001 is the user pressing cancel. */
export function errorText(e: unknown): string {
  const err = e as { code?: number; shortMessage?: string; message?: string; cause?: { code?: number } };
  if (err?.code === 4001 || err?.cause?.code === 4001) return 'Cancelled. Nothing was sent.';
  return err?.shortMessage ?? err?.message ?? 'Something went wrong. Please try again.';
}

/** Runs a wallet or chain call behind a blocking overlay, and shows a toast on error. */
export async function withWallet<T>(scene: Scene, fn: () => Promise<T>, busy = 'Confirm in your wallet…'): Promise<T | undefined> {
  const shade = scene.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.65).setDepth(900).setInteractive();
  const msg = label(scene, W / 2, H / 2, busy, 34).setDepth(901);
  try {
    return await fn();
  } catch (e) {
    toast(scene, errorText(e));
    return undefined;
  } finally {
    shade.destroy();
    msg.destroy();
  }
}
