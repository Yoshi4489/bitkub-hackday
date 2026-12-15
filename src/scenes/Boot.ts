// Boot: the Brass Hours Duel loading screen (THEME.md Brass Hours style). The bar follows the real asset loader.
// If a file fails to load the player can retry, or play anyway (cards fall back to drawn shapes).
import Phaser from 'phaser';
import { HEROES } from '../sim';
import { W, fadeTo } from '../ui/ui';
import { drawGear } from '../ui/fx';
import { BG, CREAM, GOLD, SOFT, background, box, btn, txt } from '../ui/brass';
import { preloadHeroCommon } from '../ui/heroArt';
import { preloadTowers } from '../ui/clocktower';

const MIN_MS = 900; // show the brand for at least this long, even when everything is cached
const BAR_W = 500;
const BAR_X = (W - BAR_W) / 2;
const BAR_Y = 900;

export class Boot extends Phaser.Scene {
  private failed: string[] = [];
  private target = 0;
  private shown = 0;
  private done = false;
  private started = 0;
  private bar!: Phaser.GameObjects.Graphics;
  private pct!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private gears: Phaser.GameObjects.Graphics[] = [];
  private leaving = false;

  constructor() {
    super('Boot');
  }

  init() {
    this.failed = [];
    this.target = 0;
    this.shown = 0;
    this.done = false;
    this.leaving = false;
    this.gears = [];
  }

  preload() {
    this.started = this.time.now;
    this.drawScreen();

    const progress = (value: number) => { this.target = value; };
    const fileProgress = (file: Phaser.Loader.File) => this.status.setText(this.describe(file.key));
    const error = (file: Phaser.Loader.File) => this.failed.push(file.key);
    this.load.on('progress', progress);
    this.load.on('fileprogress', fileProgress);
    this.load.on('loaderror', error);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.load.off('progress', progress);
      this.load.off('fileprogress', fileProgress);
      this.load.off('loaderror', error);
    });

    // Card art: our Blender portraits of the hero rigs (not the old generated images in assets/heroes)
    for (const { id } of HEROES) this.load.image(`hero_${id}`, `assets/hero-anims/portraits/hero_${id}.webp`);
    preloadHeroCommon(this);
    preloadTowers(this);
    for (let i = 0; i < 4; i++) {
      this.load.image(`arena_${i}`, `assets/arena-renders/arena_${i}.jpg`); // Lobby and Shop: model renders too
      this.load.image(`battle_arena_${i}`, `assets/arena-renders/arena_${i}.jpg`);
    }
  }

  create() {
    this.target = 1;
    this.done = true;
  }

  private describe(key: string): string {
    if (key.startsWith('hero_') || key.startsWith('battle_hero_')) return `Winding ${HEROES[Number(key.split('_').pop())]?.name ?? 'a hero'}…`;
    if (key.startsWith('clocktower_')) return 'Raising the Clocktower…';
    if (key.startsWith('arena_') || key.startsWith('battle_arena_')) return 'Polishing the arena…';
    return 'Loading…';
  }

  private drawScreen() {
    const texts: Phaser.GameObjects.Text[] = [];
    const t = (...a: Parameters<typeof txt>) => { const o = txt(...a); texts.push(o); return o; };
    background(this);
    this.add.circle(W / 2, 470, 320, BG.amber, 0.06);

    // Slowly turning gears behind the logo
    [[110, 300, 120, 12, 1], [620, 420, 90, 10, -1.4], [580, 1040, 150, 14, 0.8], [130, 1110, 80, 9, -1.8]].forEach(([x, y, r, teeth, speed]) => {
      const g = this.add.graphics({ x, y });
      drawGear(g, r, teeth, BG.sepia, BG.brass, 0.25);
      this.gears.push(g);
      this.tweens.add({ targets: g, angle: speed > 0 ? 360 : -360, duration: 26000 / Math.abs(speed), repeat: -1 });
    });

    // Clocktower dial over the logo: brass rim, ivory face, a ticking amber hand.
    const dial = this.add.graphics({ x: W / 2, y: 175 });
    dial.fillStyle(BG.brass).fillCircle(0, 0, 92).fillStyle(BG.polished).fillCircle(0, 0, 84).fillStyle(0xf7dca0).fillCircle(0, 0, 74);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      dial.fillStyle(BG.black).fillCircle(Math.cos(a) * 62, Math.sin(a) * 62, i % 3 ? 3 : 6);
    }
    this.add.rectangle(W / 2, 175, 8, 44, BG.black).setOrigin(0.5, 1);
    const hand = this.add.rectangle(W / 2, 175, 6, 62, BG.amber).setOrigin(0.5, 1);
    this.time.addEvent({ delay: 1000, loop: true, callback: () => { hand.angle += 30; } });
    this.add.circle(W / 2, 175, 9, BG.brass).setStrokeStyle(2, BG.black);
    const wire = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(10, 60), new Phaser.Math.Vector2(W / 2, 140), new Phaser.Math.Vector2(W - 10, 60));
    this.add.graphics().lineStyle(2, 0x0b0b0d, 0.9).strokePoints(wire.getPoints(30));
    const colors = [BG.amber, BG.polished, 0xf7dca0, BG.polished];
    wire.getSpacedPoints(16).forEach((p, i) => {
      this.add.circle(p.x, p.y + 10, 14, colors[i % 4], 0.25);
      const bulb = this.add.circle(p.x, p.y + 9, 7, colors[i % 4]).setStrokeStyle(2, 0x000000);
      this.tweens.add({ targets: bulb, alpha: 0.45, duration: 600 + (i % 3) * 200, yoyo: true, repeat: -1, delay: i * 90 });
    });

    // Logo plate
    box(this, W / 2, 500, 560, 330, BG.plate, 30, BG.brass, 5, 0.92);
    box(this, W / 2, 500, 536, 306, BG.plate, 24, BG.polished, 2, 0);
    t(this, W / 2, 400, 'BRASS HOURS', 64, GOLD, { head: true, stroke: true });
    const duel = t(this, W / 2, 500, 'DUEL', 128, '#FF9125', { head: true, stroke: true });
    this.tweens.add({ targets: duel, scale: 1.04, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add.rectangle(W / 2, 585, 380, 4, BG.brass);
    t(this, W / 2, 620, 'A clockwork lane duel on KUB Chain', 24, SOFT);

    // Progress bar: brass frame, amber fill
    box(this, W / 2, BAR_Y, BAR_W + 24, 52, 0x0b0b0d, 26, BG.brass, 4);
    this.bar = this.add.graphics();
    this.pct = t(this, W / 2, BAR_Y + 66, '0%', 32, CREAM, { head: true });
    this.status = t(this, W / 2, BAR_Y + 112, 'Warming the boilers…', 22, SOFT);

    // Kanit/Prompt may still be downloading: redraw these texts once they arrive.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.load('700 32px Kanit').then(() => fonts.load('400 20px Prompt'))
      .then(() => texts.forEach((o) => { if (o.active) o.updateText(); })).catch(() => undefined);
  }

  update() {
    if (this.leaving) return;
    this.shown += (this.target - this.shown) * 0.12;
    if (this.done && this.target >= 1) this.shown = Math.min(1, this.shown + 0.02);
    this.bar.clear();
    const fill = BAR_W * this.shown;
    if (fill > 1) {
      this.bar.fillStyle(this.failed.length ? BG.wine : BG.amber, 1).fillRoundedRect(BAR_X, BAR_Y - 17, Math.max(fill, 34), 34, 17);
      this.bar.fillStyle(0xffffff, 0.2).fillRoundedRect(BAR_X + 6, BAR_Y - 13, Math.max(fill - 12, 22), 10, 5);
    }
    this.pct.setText(`${Math.floor(this.shown * 100)}%`);

    const ready = this.done && this.shown >= 0.995 && this.time.now - this.started >= MIN_MS;
    if (!ready) return;
    this.leaving = true;
    this.pct.setText('100%');
    if (this.failed.length) return this.showError();
    this.status.setText('Ready');
    fadeTo(this, 'Lobby', undefined, 350);
  }

  /** Some files did not load: say which, and let the player retry or continue with shapes. */
  private showError() {
    this.status.setText('');
    const names = [...new Set(this.failed.map((k) => this.describe(k).replace('…', '')))].slice(0, 3).join(', ');
    box(this, W / 2, 1115, W - 80, 250, BG.plate, 24, BG.wine, 4, 0.96);
    txt(this, W / 2, 1040, `Couldn't load ${this.failed.length} file${this.failed.length > 1 ? 's' : ''}`, 30, '#F7DCA0', { head: true });
    txt(this, W / 2, 1082, `${names}. Check your connection.`, 20, SOFT, { wrap: W - 140 });
    btn(this, 200, 1165, 280, 72, 'Retry', () => this.scene.restart(), { size: 28 });
    btn(this, 520, 1165, 280, 72, 'Play anyway', () => fadeTo(this, 'Lobby'), { size: 26, dark: true });
  }
}
