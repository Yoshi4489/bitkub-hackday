// Reusable UI pieces: text, buttons, hero cards, tab bar, toast and a wallet "busy" overlay.
// Everything is drawn with shapes until Frong's UI art lands in public/assets/ui/.
import Phaser from 'phaser';
import { PALETTE } from '../theme';
import { HEROES } from '../sim';
import { player, reviewPlayerAccess, watchPlayer } from '../store/player';
import { errorText, needsPermissionReview } from './walletErrors';
import { WalletNotFound } from '../chain/wallet';
import { walletHelp, walletPermissionHelp } from './walletHelp';

export const W = 720;
export const H = 1280;
export const C = {
  bg: 0x16161a,
  panel: 0x343338,
  panelLight: 0x4d4a50,
  accent: 0xff9125,
  steam: 0xedbe73,
  chili: 0xedbe73,
  brass: 0xbb8546,
  sepia: 0x615348,
  wine: 0x622e24,
  good: 0x6fa05a,
  player: 0x4fc3c7,
  rival: 0xd9503f,
  disabled: 0x3a383d,
};
export const TEXT = '#fff5e6';
export const MUTED = '#b8a9d9';
export const RARITY_COLOR: Record<string, number> = { common: 0x9e9e9e, rare: 0x42a5f5, epic: 0xab47bc, legendary: 0xffca28 };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

type Scene = Phaser.Scene;

export function label(scene: Scene, x: number, y: number, str: string, size = 32, color = TEXT, wrap = W - 60) {
  return scene.add
    .text(x, y, str, { fontFamily: FONT, fontSize: `${size}px`, color, align: 'center', wordWrap: { width: wrap } })
    .setOrigin(0.5);
}

export type ButtonOpts = { w?: number; h?: number; color?: number; size?: number; enabled?: boolean; brass?: boolean };

export function button(scene: Scene, x: number, y: number, text: string, onClick: () => void, o: ButtonOpts = {}) {
  const { w = 320, h = 88, color = C.accent, size = 32, enabled = true } = o;
  const bg = scene.add.rectangle(0, 0, w, h, enabled ? color : C.disabled).setStrokeStyle(3, 0x000000, 0.35);
  const t = label(scene, 0, 0, text, size, enabled ? TEXT : MUTED, w - 16);
  const c = scene.add.container(x, y, [bg, t]);
  if (o.brass) {
    bg.setFillStyle(enabled ? C.panel : C.bg).setStrokeStyle(3, enabled ? C.brass : C.sepia);
    t.setColor(enabled ? PALETTE.ivory : PALETTE.polishedBrass);
    if (!enabled) c.setAlpha(0.65);
    const rim = scene.add.graphics();
    rim.lineStyle(2, C.steam, 0.65).lineBetween(-w / 2 + 3, -h / 2 + 3, w / 2 - 3, -h / 2 + 3);
    if (w >= 500 && enabled) {
      for (const side of [-1, 1]) {
        const px = side * (w / 2 - 32);
        rim.fillStyle(C.accent, 0.2).fillCircle(px, 0, 14);
        rim.fillStyle(C.accent).fillCircle(px, 0, 7);
      }
      t.setFontStyle('bold');
    }
    c.add(rim);
    if (enabled) {
      bg.on('pointerdown', () => bg.setFillStyle(C.sepia).setStrokeStyle(4, C.accent));
      bg.on('pointerup', restore).on('pointerout', restore);
      function restore() { bg.setFillStyle(C.panel).setStrokeStyle(3, C.brass); }
    }
  }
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

export type CardOpts = { w?: number; h?: number; selected?: boolean; dim?: boolean; onClick?: () => void; border?: number };

/** A hero card. Uses the `hero_<id>` texture when Frong's sprite is loaded, else a coloured disc. */
export function heroCard(scene: Scene, x: number, y: number, heroId: number, o: CardOpts = {}) {
  const { w = 140, h = 180, selected = false, dim = false, onClick } = o;
  const hero = HEROES[heroId];
  const parts: Phaser.GameObjects.GameObject[] = [];
  const bg = scene.add
    .rectangle(0, 0, w, h, selected ? C.panelLight : C.panel)
    .setStrokeStyle(selected ? 6 : 4, selected ? C.accent : o.border ?? RARITY_COLOR[hero.rarity]);
  parts.push(bg);
  const key = `hero_${heroId}`;
  if (scene.textures.exists(key)) {
    // Portrait fills the card above the name: scale to cover the box, crop the overflow
    // (keep more of the top, where the head is)
    const bw = w - 10, bh = h * 0.66, top = -h / 2 + 5;
    const image = scene.add.image(0, 0, key);
    const k = Math.max(bw / image.width, bh / image.height);
    const cw = bw / k, ch = bh / k, cx = (image.width - cw) / 2, cy = (image.height - ch) * 0.15;
    image.setScale(k).setCrop(cx, cy, cw, ch);
    // a cropped image still positions by its full size, so shift it so the crop box sits at the top
    image.setPosition((image.width / 2 - cx - cw / 2) * k, top + bh / 2 + (image.height / 2 - cy - ch / 2) * k);
    parts.push(image);
  } else {
    parts.push(scene.add.circle(0, -h * 0.12, w * 0.27, RARITY_COLOR[hero.rarity]).setStrokeStyle(3, 0x000000, 0.3));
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

export function header(scene: Scene, title: string, subtitle?: string) {
  scene.add.rectangle(W / 2, 55, W, 110, C.panel);
  label(scene, W / 2, subtitle ? 40 : 55, title, 40);
  if (subtitle) label(scene, W / 2, 84, subtitle, 22, MUTED);
}

const fading = new WeakSet<Scene>();
export function fadeTo(scene: Scene, key: string, data?: object, ms = 250) {
  if (fading.has(scene)) return;
  fading.add(scene);
  const camera = scene.cameras.main;
  const change = () => scene.scene.start(key, data);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    fading.delete(scene);
    camera.off('camerafadeoutcomplete', change);
  });
  camera.once('camerafadeoutcomplete', change);
  camera.fadeOut(ms, 22, 22, 26);
}

export const fadeIn = (scene: Scene, ms = 250) => scene.cameras.main.fadeIn(ms, 22, 22, 26);

const TABS = [
  { name: 'Team', scene: 'Team' },
  { name: 'Lobby', scene: 'Lobby' },
  { name: 'Shop', scene: 'Shop' },
  { name: 'Auction', scene: 'Auction' },
];

export function tabBar(scene: Scene, active: string, brass = false) {
  const tabW = W / TABS.length;
  scene.add.rectangle(W / 2, H - 60, W, 120, C.panel).setStrokeStyle(2, C.panelLight);
  TABS.forEach((t, i) => {
    const x = tabW * i + tabW / 2;
    const isActive = t.name === active;
    if (isActive) {
      scene.add.rectangle(x, H - 60, tabW - 12, 100, brass ? C.bg : C.panelLight);
      if (brass) scene.add.rectangle(x, H - 110, tabW - 12, 4, C.accent);
    }
    const l = label(scene, x, H - 60, t.name, 26, brass ? PALETTE.ivory : isActive ? TEXT : MUTED);
    if (!isActive) {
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

const walletDialogs = new WeakSet<Scene>();
export function showPlayerChanges(scene: Scene, render: () => void) {
  const unsubscribe = watchPlayer(() => {
    if (scene.scene.isActive() && !walletDialogs.has(scene)) render();
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
}

/** Runs a wallet or chain call behind a blocking overlay, and shows a toast on error. */
export async function withWallet<T>(scene: Scene, fn: () => Promise<T>, busy = 'Confirm in your wallet…'): Promise<T | undefined> {
  if (walletDialogs.has(scene)) return;
  walletDialogs.add(scene);
  const shade = scene.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.65).setDepth(900).setInteractive();
  const msg = label(scene, W / 2, H / 2, busy, 34).setDepth(901);
  try {
    while (true) {
      try {
        return await fn();
      } catch (error) {
        const account = player.address;
        if (account && needsPermissionReview(error)) {
          if (scene.scene.isActive() && await walletPermissionHelp(scene,account)) {
            msg.setText('Check wallet permissions…');
            await reviewPlayerAccess(account);
            if (scene.scene.isActive()) scene.time.delayedCall(0, () =>
              toast(scene,'Account and network checked. Review your action before trying again.'));
          }
          // Never repeat a transaction after refreshing permissions.
          return undefined;
        }
        if (!(error instanceof WalletNotFound)) throw error;
        if (!scene.scene.isActive() || !(await walletHelp(scene))) return undefined;
      }
    }
  } catch (e) {
    if (scene.scene.isActive()) scene.time.delayedCall(0, () => toast(scene, errorText(e)));
    return undefined;
  } finally {
    shade.destroy();
    msg.destroy();
    walletDialogs.delete(scene);
  }
}
