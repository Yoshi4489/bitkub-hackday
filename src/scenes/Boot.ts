// Boot: the branded loading screen. The bar follows the real asset loader.
// If a file fails to load the player can retry, or play anyway (cards fall back to drawn shapes).
import Phaser from 'phaser';
import { HEROES } from '../sim';
import { C, MUTED, TEXT, W, H, button, fadeTo, label } from '../ui/ui';
import { drawGear } from '../ui/fx';

const MIN_MS = 900; // show the brand for at least this long, even when everything is cached
const BAR_W = 520;
const BAR_X = (W - BAR_W) / 2;
const BAR_Y = 880;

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

    for (const { id } of HEROES) this.load.image(`hero_${id}`, `assets/heroes/hero_${id}.png`);
    this.load.image('clocktower', 'assets/towers/clocktower.png');
    for (let i = 0; i < 4; i++) this.load.image(`arena_${i}`, `assets/arenas/arena_${i}.jpg`);
  }

  create() {
    this.target = 1;
    this.done = true;
  }

  private describe(key: string): string {
    if (key.startsWith('hero_')) return `Winding ${HEROES[Number(key.slice(5))]?.name ?? 'a hero'}…`;
    if (key === 'clocktower') return 'Raising the Clocktower…';
    if (key.startsWith('arena_')) return 'Polishing the arena…';
    return 'Loading…';
  }

  private drawScreen() {
    this.cameras.main.setBackgroundColor(C.bg);
    // Slowly turning gears behind the logo
    [[130, 250, 120, 12, 1], [610, 380, 90, 10, -1.4], [560, 1010, 150, 14, 0.8], [150, 1090, 80, 9, -1.8]].forEach(([x, y, r, teeth, speed]) => {
      const g = this.add.graphics({ x, y });
      drawGear(g, r, teeth, C.sepia, C.brass, 0.28);
      this.gears.push(g);
      this.tweens.add({ targets: g, angle: speed > 0 ? 360 : -360, duration: 26000 / Math.abs(speed), repeat: -1 });
    });

    label(this, W / 2, 420, 'BRASS HOURS', 84, '#edbe73').setStroke('#16161a', 8);
    label(this, W / 2, 520, 'DUEL', 120, '#ff9125').setStroke('#16161a', 8);
    this.add.rectangle(W / 2, 600, 440, 4, C.brass);
    label(this, W / 2, 645, 'A clockwork lane duel on KUB', 28, MUTED);

    // Progress bar: brass frame, amber fill
    this.add.rectangle(W / 2, BAR_Y, BAR_W + 16, 46, C.panel).setStrokeStyle(4, C.brass);
    this.bar = this.add.graphics();
    this.pct = label(this, W / 2, BAR_Y + 62, '0%', 30, TEXT);
    this.status = label(this, W / 2, BAR_Y + 108, 'Warming the boilers…', 24, MUTED);
  }

  update() {
    if (this.leaving) return;
    this.shown += (this.target - this.shown) * 0.12;
    if (this.done && this.target >= 1) this.shown = Math.min(1, this.shown + 0.02);
    this.bar.clear();
    this.bar.fillStyle(this.failed.length ? C.rival : C.accent, 1);
    this.bar.fillRect(BAR_X, BAR_Y - 15, BAR_W * this.shown, 30);
    this.bar.fillStyle(0xffffff, 0.18);
    this.bar.fillRect(BAR_X, BAR_Y - 15, BAR_W * this.shown, 8);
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
    this.add.rectangle(W / 2, 1060, W - 80, 250, C.panel, 0.96).setStrokeStyle(3, C.rival);
    label(this, W / 2, 1000, `Couldn't load ${this.failed.length} file${this.failed.length > 1 ? 's' : ''}`, 30, '#ff9d8a');
    label(this, W / 2, 1042, `${names}. Check your connection.`, 20, MUTED, W - 140);
    button(this, 200, 1120, 'Retry', () => this.scene.restart(), { w: 280, h: 72, size: 28 });
    button(this, 520, 1120, 'Play anyway', () => fadeTo(this, 'Lobby'), { w: 280, h: 72, size: 26, color: C.panelLight });
  }
}
