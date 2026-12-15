import { Arena3D, preloadArena } from '../ui/arena3d';
import Phaser from 'phaser';
import { makeHeroAnims, preloadHeroAtlases } from '../ui/heroArt';
import { towerStage } from '../ui/clocktower';
import { BattleAudio } from '../ui/battleAudio';
import { UltimateCutin, type Charge } from '../ui/ultimateCutin';
import {
  HEROES, MATCH_TICKS, MAX_STEAM, deployment, laneForX, opponentTower, waypoint, type Placement, TICK_RATE, TOWER_HP,
  getState, playCard, update as simUpdate, tick as simTick, ULTIMATES,
  type MatchView, type Side, type SimEvent, type UnitView,
} from '../sim';
import { C, MUTED, TEXT, W, button, fadeIn, fadeTo, label, toast } from '../ui/ui';
import { floatText, puff, ring } from '../ui/fx';
import { BG, CREAM, GOLD, SOFT, box, btn, txt } from '../ui/brass';
import { setupBattle, type BattleSetup } from '../store/battleSetup';
import { finishMatch } from '../game/modes';
import { walletQueue } from '../store/player';
import type { ResultData } from './Result';

// ---- geometry: portrait 720x1280 ----
const FIELD_L = 20;
const FIELD_R = 700;
const FIELD_TOP = 205; // lane position 100 (rival Clocktower end)
const FIELD_BOT = 880; // lane position 0 (your Clocktower end)
const VIEW_H = 1000;
const PPU = (FIELD_BOT - FIELD_TOP) / 100; // pixels per lane unit
const screenX = (x: number) => FIELD_L + (FIELD_R - FIELD_L) * x / 100;
const posY = (pos: number) => FIELD_BOT - pos * PPU;
const project = (p: Placement) => ({ x: screenX(p.x), y: posY(p.pos) });
const TOWER_X = W / 2;
const TOWER_Y: Record<Side, number> = { 0: 884, 1: 136 };
type Point = { x: number; y: number };

interface Stats {
  deployed: number;
  kills: number;
  lost: number;
  damageDealt: number;
  towerDamage: number;
}

interface UnitNode {
  c: Phaser.GameObjects.Container;
  bar: Phaser.GameObjects.Graphics;
  img: Phaser.GameObjects.Sprite | null;
  key: string;
  face: string;
  busyUntil: number;
  walkingUntil: number;
  stepAt: number;
  side: Side;
  heroId: number;
  hp: number;
  maxHp: number;
  ground: Point;
  action: string;
  actionAt: number;
  yaw: number;
  flashUntil: number;
}

export class Battle extends Phaser.Scene {
  private entry = 0;
  private board: Arena3D | null = null;
  private cutin: UltimateCutin | null = null;
  private charges: Charge[] = [];
  private showChargeAt = 0;
  private fallen = new Set<UnitNode>();
  private setup!: BattleSetup;
  private audio!: BattleAudio;
  private towerImages: Partial<Record<Side, Phaser.GameObjects.Image>> = {};
  private nodes = new Map<number, UnitNode>();
  private sideOf = new Map<number, Side>();
  private stats!: Stats;
  private selected: number | null = null; // index into the hand
  private handKey = '';
  private cards: Phaser.GameObjects.Container[] = [];
  private ended = false;
  private hud!: Phaser.GameObjects.Graphics;
  private lanesFx!: Phaser.GameObjects.Graphics;
  private towerBars!: Phaser.GameObjects.Graphics;
  private towers: Record<Side, Phaser.GameObjects.Container | null> = { 0: null, 1: null };
  private towerText!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private timerText!: Phaser.GameObjects.Text;
  private steamText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private modal: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('Battle');
  }

  async create() {
    const entry = ++this.entry;
    this.ended = true;
    this.board = null;
    let cancelled = false;
    const loading = label(this, W / 2, 540, 'Preparing match…', 31, TEXT, W - 60);
    const back = button(this, W / 2, 650, 'Back to Lobby', () => {
      cancelled = true;
      fadeTo(this, 'Lobby');
    }, { w: 440, color: C.panelLight });
    const active = () => !cancelled && entry === this.entry && this.scene.isActive();
    try {
      const setup = await setupBattle();
      if (!active()) return;
      this.setup = setup;
    } catch (error) {
      if (active()) loading.setText(error instanceof Error ? error.message : 'Could not start the match.');
      return;
    }

    const ids = this.setup.match.state.sides.flatMap(s => s.deck);
    preloadArena(this, ids);
    preloadHeroAtlases(this, ids);
    const ready = () => {
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, clean);
      if (!active()) return;
      loading.destroy();
      back.destroy();
      this.startBattle();
    };
    const clean = () => this.load.off(Phaser.Loader.Events.COMPLETE, ready);
    if (this.load.list.size > 0) {
      loading.setText('Loading arena…');
      this.load.once(Phaser.Loader.Events.COMPLETE, ready);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, clean);
      this.load.start();
    } else {
      ready();
    }
  }

  private startBattle() {
    // Scene objects are reused between matches, so reset every field here.
    this.nodes = new Map();
    this.sideOf = new Map();
    this.stats = { deployed: 0, kills: 0, lost: 0, damageDealt: 0, towerDamage: 0 };
    this.selected = null;
    this.handKey = '';
    this.cards = [];
    this.ended = false;
    this.modal = [];
    this.cutin = null;
    this.charges = [];
    this.showChargeAt = 0;
    this.audio = new BattleAudio(this);
    this.towerImages = {};
    fadeIn(this);
    this.fallen.clear();
    this.board = Arena3D.open(this, this.setup.match.state.sides.flatMap(s => s.deck), this.setup.arena);
    if (!this.board) this.drawBackground();
    this.lanesFx = this.add.graphics().setDepth(4);
    this.towerBars = this.add.graphics().setDepth(3);
    this.towers = { 0: null, 1: null };
    if (!this.board) {
      this.makeTower(0);
      this.makeTower(1);
    }
    this.add.rectangle(W / 2, 1140, W, 280, C.bg).setDepth(10);
    this.hud = this.add.graphics().setDepth(10);
    this.makeHud();

    this.setupControls();
  }

  private setupControls() {
    const world = this.cameras.main.setViewport(0, 0, W, VIEW_H);
    const ui = this.cameras.add(0, 0, W, 1280);
    // The hand, header, toasts and dialogs use screen coordinates even when the board turns.
    const filter = () => {
      for (const obj of this.children.list) {
        if (this.cutin) {
          obj.cameraFilter = obj === this.cutin.layer ? world.id : world.id | ui.id;
          continue;
        }
        const depth = 'depth' in obj && typeof obj.depth === 'number' ? obj.depth : 0;
        const fixed = (depth >= 10 && depth <= 24) || (depth >= 1000 && depth < 4000);
        obj.cameraFilter = fixed ? world.id : ui.id;
      }
    };
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, filter);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.POST_UPDATE, filter));

    this.input.mouse?.disableContextMenu();
    let angle = 0;
    const reset = () => {
      this.board?.reset();
      angle = 0;
      world.setScroll(0, 0).setZoom(1).setRotation(angle);
    };
    this.input.keyboard?.on('keydown-ZERO', reset);
    const blocked = () => this.ended || this.modal.length > 0 || !!this.cutin;
    const limitPan = () => world.setScroll(
      Phaser.Math.Clamp(world.scrollX, -W / 2, W / 2),
      Phaser.Math.Clamp(world.scrollY, -VIEW_H / 2, VIEW_H / 2),
    );
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (blocked() || p.y >= VIEW_H) return;
      if (this.board) return this.board.magnify(p, dy);
      const at = world.getWorldPoint(p.x, p.y);
      const zoom = Phaser.Math.Clamp(world.zoom * Math.exp(-dy * .0013), 1, 3);
      const ratio = 1 - world.zoom / zoom;
      world.scrollX += (at.x - world.scrollX - W / 2) * ratio;
      world.scrollY += (at.y - world.scrollY - VIEW_H / 2) * ratio;
      world.setZoom(zoom);
      limitPan();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (blocked() || p.y >= VIEW_H) return;
      const dx = p.x - p.prevPosition.x, dy = p.y - p.prevPosition.y;
      if (this.board) {
        if (p.rightButtonDown()) this.board.orbit(dx, dy);
        if (p.middleButtonDown()) this.board.pan(dx, dy);
        return;
      }
      if (p.rightButtonDown()) {
        angle += dx * .007;
        world.setRotation(angle);
      }
      if (p.middleButtonDown()) {
        const c = Math.cos(angle), s = Math.sin(angle);
        world.scrollX -= (c * dx + s * dy) / world.zoom;
        world.scrollY -= (c * dy - s * dx) / world.zoom;
        limitPan();
      }
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (blocked() || p.button !== 0 || over.length || this.selected === null) return;
      const point = this.fieldPoint(p);
      if (point) this.tapField(point);
    });
  }

  private fieldPoint(p: Phaser.Input.Pointer): Placement | null {
    if (p.y < 0 || p.y >= VIEW_H || p.x < 0 || p.x > W) return null;
    const at = this.board?.pick(p) ?? this.cameras.main.getWorldPoint(p.x, p.y);
    if (at.x < FIELD_L || at.x > FIELD_R || at.y < FIELD_TOP || at.y > FIELD_BOT) return null;
    return { x: (at.x - FIELD_L) * 100 / (FIELD_R - FIELD_L), pos: (FIELD_BOT - at.y) / PPU };
  }

  // ---------------------------------------------------------------- static scenery

  private drawBackground() {
    const key = `battle_arena_${this.setup.arena}`;
    if (this.textures.exists(key)) {
      this.add.image(W / 2, VIEW_H / 2, key).setDisplaySize(2300, 2600).setTint(0x454045);
      const bg = this.add.image(W / 2, 640, key);
      bg.setScale(Math.max(W / bg.width, 1280 / bg.height));
    }
    this.add.rectangle(W / 2, 640, W, 1280, C.bg, 0.13);
  }

  private makeTower(side: Side) {
    const x = TOWER_X;
    const y = TOWER_Y[side];
    const col = side === 0 ? C.player : C.rival;
    const parts: Phaser.GameObjects.GameObject[] = [
      this.add.ellipse(0, 73, 173, 62, col, 0.35).setStrokeStyle(4, col, 0.9),
    ];
    const key = side === 0 ? 'clocktower_intact-rear' : 'clocktower_intact';
    if (this.textures.exists(key)) {
      const img = this.add.image(0, 0, key);
      this.towerImages[side] = img;
      img.setScale(228 / img.height);
      if (side === 1) img.setTint(0xffc4b8);
      parts.push(img);
    } else {
      parts.push(this.add.rectangle(0, 0, 110, 130, C.panel).setStrokeStyle(4, C.brass));
    }
    this.towers[side] = this.add.container(x, y, parts).setDepth(2);
  }

  // ---------------------------------------------------------------- HUD

  private makeHud() {
    // Leave: cast-iron plate with a brass rim and an amber exit arrow.
    const exit = this.add.container(58, 62).setDepth(20);
    const eg = this.add.graphics();
    eg.fillStyle(0x000000, 0.55).fillRoundedRect(-40, -32, 80, 70, 16);
    eg.fillStyle(BG.panel).fillRoundedRect(-40, -36, 80, 68, 16);
    eg.fillStyle(0xffffff, 0.08).fillRoundedRect(-34, -31, 68, 20, 9);
    eg.lineStyle(3, BG.brass).strokeRoundedRect(-40, -36, 80, 68, 16);
    exit.add([eg, txt(this, 0, -3, '⇤', 38, GOLD, { head: true })]);
    const hit = this.add.zone(0, 0, 90, 80).setInteractive({ useHandCursor: true });
    exit.add(hit);
    hit.on('pointerdown', () => exit.setScale(0.92));
    hit.on('pointerout', () => exit.setScale(1));
    hit.on('pointerup', () => { exit.setScale(1); this.askLeave(); });
    const sound = label(this, 610, 125, '', 22, TEXT).setDepth(21).setPadding(12).setInteractive({useHandCursor:true});
    const refresh = () => sound.setText(this.sound.mute ? '♪ OFF' : '♪ ON');
    refresh();
    sound.on('pointerup', () => {
      this.sound.mute = !this.sound.mute;
      refresh();
      this.audio.play('pick');
    });
    this.timerText = label(this, 176, 58, '2:00', 34).setDepth(21);
    const modeName = { practice: 'Practice', 'ranked-pve': 'Ranked', 'ranked-pvp': 'Ranked PVP' }[this.modeKey()];
    label(this, W - 110, 48, modeName, 24, TEXT).setDepth(21);
    label(this, W - 110, 82, `${this.setup.arenaName}`, 20, MUTED).setDepth(21);
    label(this, 133, 135, `vs ${this.setup.opponentName}`, 20, TEXT, 226).setDepth(21);
    this.towerText = [
      label(this, W / 2, 0, '', 26, '#ffffff').setDepth(3).setStroke('#16161a', 5),
      label(this, W / 2, 0, '', 26, '#ffffff').setDepth(3).setStroke('#16161a', 5),
    ];
    this.steamText = label(this, 56, 1033, '', 34, '#16161a').setDepth(21);
    this.hint = label(this, 140, 954, 'Pick a card to deploy', 23, TEXT).setDepth(21).setStroke('#16161a', 6).setAlpha(0.95);
  }

  private modeKey(): 'practice' | 'ranked-pve' | 'ranked-pvp' {
    const mode = this.setup.game.mode;
    return mode === 'practice' ? 'practice' : mode === 'pvp' ? 'ranked-pvp' : 'ranked-pve';
  }

  private drawHud(v: MatchView) {
    const g = this.hud;
    g.clear();

    // Contrast against the animated scene, independent of camera orientation.
    g.fillStyle(C.bg, .82);
    g.fillRoundedRect(12, 111, 245, 46, 12);
    g.fillRoundedRect(508, 17, 198, 135, 17);

    // Timer dial: a brass ring that unwinds, turning wine-red in the last 15 s
    const frac = v.timeLeft / (MATCH_TICKS / TICK_RATE);
    const urgent = v.timeLeft <= 15;
    g.fillStyle(C.bg, 0.9);
    g.fillCircle(176, 58, 40);
    g.lineStyle(6, C.brass, 1);
    g.strokeCircle(176, 58, 46);
    g.lineStyle(7, urgent ? C.rival : C.accent, 1);
    g.beginPath();
    g.arc(176, 58, 33, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false);
    g.strokePath();
    const secs = Math.ceil(v.timeLeft);
    this.timerText.setText(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`).setColor(urgent ? '#ff9d8a' : TEXT).setFontSize(urgent ? 32 : 30);

    // Steam meter: 10 segments, whole ones lit, next one filling
    const x0 = 100;
    const segW = 60;
    g.fillStyle(C.brass, 1);
    g.fillCircle(56, 1033, 34);
    g.lineStyle(4, C.steam, 1);
    g.strokeCircle(56, 1033, 34);
    for (let i = 0; i < MAX_STEAM; i++) {
      const x = x0 + i * segW;
      g.fillStyle(0x000000, 0.55);
      g.fillRoundedRect(x, 1015, segW - 6, 36, 6);
      if (i < v.player.steam) {
        g.fillStyle(C.steam, 1);
        g.fillRoundedRect(x, 1015, segW - 6, 36, 6);
        g.fillStyle(0xffffff, 0.25);
        g.fillRoundedRect(x, 1015, segW - 6, 10, 6);
      } else if (i === v.player.steam) {
        g.fillStyle(C.steam, 0.45);
        g.fillRoundedRect(x, 1015, (segW - 6) * v.player.steamFrac, 36, 6);
      }
    }
    this.steamText.setText(String(v.player.steam));

    // Tower health bars, drawn next to each tower
    const bars = this.towerBars;
    bars.clear();
    this.towerBar(bars, 1, v.enemy.towerHp, 180);
    this.towerBar(bars, 0, v.player.towerHp, 925);
    this.towerText[1].setPosition(570, 180).setText(`${v.enemy.towerHp}`);
    this.towerText[0].setPosition(570, 925).setText(`${v.player.towerHp}`);
    for (const side of [0, 1] as Side[]) {
      const hp = side === 0 ? v.player.towerHp : v.enemy.towerHp;
      const texture = 'clocktower_' + towerStage(hp, TOWER_HP) + (side === 0 ? '-rear' : '');
      const img = this.towerImages[side];
      if (img && img.texture.key !== texture && this.textures.exists(texture)) {
        img.setTexture(texture);
        puff(this, TOWER_X, TOWER_Y[side], C.steam, 9, 48);
      }
    }
  }

  private towerBar(g: Phaser.GameObjects.Graphics, side: Side, hp: number, y: number) {
    const w = 196;
    const x = 570 - w / 2;
    const col = side === 0 ? C.player : C.rival;
    g.fillStyle(0x000000, 0.7);
    g.fillRoundedRect(x - 4, y - 16, w + 8, 32, 8);
    g.fillStyle(col, 1);
    g.fillRoundedRect(x, y - 12, w * Math.max(0, hp / TOWER_HP), 24, 6);
    g.lineStyle(3, C.brass, 1);
    g.strokeRoundedRect(x - 4, y - 16, w + 8, 32, 8);
  }

  // ---------------------------------------------------------------- hand

  private buildHand(v: MatchView) {
    const afford = v.player.hand.map((id) => HEROES[id].cost <= v.player.steam);
    const key = `${v.player.hand.join(',')}|${this.selected}|${afford.join('')}|${v.player.steam}`;
    if (key === this.handKey) return;
    this.handKey = key;
    this.cards.forEach((c) => c.destroy());
    this.cards = v.player.hand.map((heroId, i) => this.makeCard(90 + i * 148, 1165, heroId, i, afford[i], v.player.steam));
    const next = HEROES[v.player.next];
    const nc = this.add.container(656, 1165).setDepth(20);
    nc.add([
      this.add.rectangle(0, 0, 84, 120, C.panel, 0.8).setStrokeStyle(2, C.panelLight),
      label(this, 0, -46, 'NEXT', 16, MUTED),
      label(this, 0, 42, next.name, 13, TEXT, 78),
    ]);
    if (this.textures.exists(`battle_hero_${v.player.next}`)) nc.add(this.fitImage(`battle_hero_${v.player.next}`, 0, -2, 64, 56));
    this.cards.push(nc);
  }

  private fitImage(key: string, x: number, y: number, maxW: number, maxH: number) {
    const img = this.add.image(x, y, key);
    return img.setScale(Math.min(maxW / img.width, maxH / img.height));
  }

  private makeCard(x: number, y: number, heroId: number, slot: number, ok: boolean, steam: number) {
    const h = HEROES[heroId];
    const sel = this.selected === slot;
    const w = 138;
    const hh = 188;
    const rar = { common: 0x9a9388, rare: 0x6fb1c9, epic: 0xb783d6, legendary: 0xedbe73 }[h.rarity];
    const c = this.add.container(x, sel ? y - 16 : y).setDepth(sel ? 22 : 20).setAngle(sel ? -3 : 0);
    const bg = this.add.rectangle(0, 0, w, hh, sel ? C.panelLight : C.panel).setStrokeStyle(sel ? 6 : 4, sel ? C.accent : rar);
    c.add(bg);
    if (ok && !sel) {
      const glow = this.add.rectangle(0, 0, w + 10, hh + 10).setStrokeStyle(3, C.accent, 0.8);
      glow.setAlpha(.36);
      c.add(glow);
    }
    if (this.textures.exists(`battle_hero_${heroId}`)) c.add(this.fitImage(`battle_hero_${heroId}`, 0, -11, w - 6, 155));
    else c.add(this.add.circle(0, -34, 34, C.brass));
    c.add(this.add.rectangle(0, 59, w - 6, 64, 0x16161a, .87));
    c.add(label(this, 0, 47, h.name, 17, TEXT, w - 8));
    c.add(this.add.circle(-w / 2 + 22, -hh / 2 + 22, 20, C.brass).setStrokeStyle(3, C.chili));
    c.add(label(this, -w / 2 + 22, -hh / 2 + 22, String(h.cost), 24, '#16161a'));
    c.add(label(this, 0, 74, ok ? 'READY' : `need ${h.cost - steam} more`, 17, ok ? '#ffb347' : MUTED, w - 8));
    c.setAlpha(ok ? 1 : 0.55);
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.button !== 0 || this.ended || this.modal.length || this.cutin) return;
      this.audio.play(ok ? 'pick' : 'deny', heroId);
      if (this.selected !== slot) {
        const shine = this.add.rectangle(x, y - 12, w, hh).setStrokeStyle(5, ok ? C.steam : C.rival).setDepth(24);
        this.tweens.add({ targets: shine, scale: 1.19, alpha: 0, duration: 240, onComplete: () => shine.destroy() });
      }
      this.selected = this.selected === slot ? null : slot;
      this.handKey = '';
      this.hint.setVisible(this.selected !== null).setText('Tap your half');
    });
    return c;
  }

  private tapField(point: Placement) {
    if (this.ended) return;
    if (this.selected === null) return toast(this, 'Pick a card first', posY(50));
    if (point.pos > 50) return toast(this, 'Deploy on your half of the field', posY(50));
    const v = getState(this.setup.match);
    const heroId = v.player.hand[this.selected];
    const r = playCard(this.setup.match, heroId, laneForX(point.x), point);
    if (!r.ok) {
      this.audio.play('deny');
      return toast(this, r.reason.includes('steam') ? 'Not enough steam yet' : r.reason, posY(50));
    }
    this.selected = null;
    this.handKey = '';
    this.hint.setVisible(false);
  }

  // ---------------------------------------------------------------- units and effects

  private place(p: Placement) {
    const ground = project(p);
    return this.board?.project(ground) ?? ground;
  }

  private towerPoint(side: Side) {
    return this.board?.tower(side) ?? { x: TOWER_X, y: TOWER_Y[side] };
  }

  private makeNode(u: UnitView): UnitNode {
    const col = u.side === 0 ? C.player : C.rival;
    const at = this.place(u);
    const c = this.add.container(at.x, at.y);
    if (!this.board) c.add(this.add.ellipse(0, 17, 70, 24, col, .23).setStrokeStyle(3, col, .88));
    let img: Phaser.GameObjects.Sprite | null = null;
    const tex = 'heroAnim_' + u.heroId;
    const face = u.side === 0 ? 'N' : 'S';
    let key = '';
    if (!this.board && this.textures.exists(tex) && this.cache.json.exists('heroAnims')) {
      key = makeHeroAnims(this, u.heroId);
      img = this.add.sprite(0, 20, tex, key + '/idle_0').setScale(1.02);
      c.add(img);
    } else if (!this.board) c.add(this.add.circle(0, -4, 26, C.brass).setStrokeStyle(3, col));
    const bar = this.add.graphics();
    c.add(bar);
    return { c, bar, img, key, face, side: u.side, heroId: u.heroId, hp: u.hp, maxHp: u.maxHp,
      action: 'idle', actionAt: this.time.now, ground: project(u), yaw: u.side ? Math.PI/2 : -Math.PI/2, flashUntil: 0,
      busyUntil: 0, walkingUntil: 0, stepAt: 0 };
  }

  private face(n: UnitNode, dx: number, dy: number) {
    if (Math.hypot(dx, dy) < .1) return;
    n.yaw = Math.atan2(dy * 8.76 / 6.75, dx * 640 / 680);
    if (!n.img) return;
    const angle = Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI;
    n.face = angle < -65 ? 'N' : angle < -21 ? 'NE' : angle < 21 ? 'E' : angle < 65 ? 'SE' : 'S';
    n.img.setFlipX(dx < -.5 && n.face !== 'N' && n.face !== 'S');
  }

  private animate(n: UnitNode, action: string) {
    if (n.action !== action) {
      n.action = action;
      n.actionAt = this.time.now;
    }
    if (!n.img) return;
    const directional = n.key + ':' + n.face + ':' + action;
    const key = this.anims.exists(directional) ? directional : n.key + ':' + action;
    n.img?.play(key, true);
  }

  private smoke(x: number, y: number, size = 1) {
    if (!this.textures.exists('hero_fx')) return;
    const cloud = this.add.image(x, y, 'hero_fx', 'steam_2').setDepth(200 + Phaser.Math.Clamp(y - 26, 0, 750)).setScale(.48 * size).setAlpha(.68);
    this.tweens.add({ targets: cloud, y: y - 21 * size, scale: size * 1.32, alpha: 0, duration: 430,
      onComplete: () => cloud.destroy() });
  }

  private syncUnits(v: MatchView) {
    const seen = new Set<number>();
    for (const u of v.units) {
      seen.add(u.uid);
      const n = this.nodes.get(u.uid)!;
      const tx = screenX(u.x);
      const ty = posY(u.pos);
      const dx = tx - n.ground.x, dy = ty - n.ground.y;
      n.ground.x += dx * .45;
      n.ground.y += dy * .45;
      const at = this.board?.project(n.ground, 24) ?? n.ground;
      n.c.setPosition(at.x, at.y);
      n.c.setDepth(200 + Phaser.Math.Clamp(at.y,0,750));
      const now = this.time.now;
      if (u.castAt !== undefined) {
        n.busyUntil = 0;
        this.animate(n, 'ultimate');
      } else if (u.stunned > 0) {
        n.busyUntil = 0;
        this.animate(n, 'idle');
      } else if (now >= n.busyUntil) {
        if (Math.hypot(dx, dy) > .32) {
          this.face(n, dx, dy);
          n.walkingUntil = now + 95;
        }
        const walking = now < n.walkingUntil;
        this.animate(n, walking ? 'move' : 'idle');
        if (walking && now >= n.stepAt) {
          const sign = (Math.floor(now / 225) % 2) ? 1 : -1;
          this.smoke(n.c.x + sign * 12 - Math.sign(dx) * 10, n.c.y + 18 - Math.sign(dy) * 14);
          if (u.side === 0) this.audio.play('step', u.heroId);
          n.stepAt = now + 225;
        }
      }
      n.hp = u.hp;
      const g = n.bar;
      g.clear();
      if (this.board) {
        const top = this.board.project(n.ground,110);
        g.y = top.y - at.y + 57;
      }
      g.fillStyle(0x000000, 0.65);
      g.fillRoundedRect(-30, -76, 60, 9, 3);
      g.fillStyle(u.side === 0 ? 0x7bd88f : 0xe0604c, 1);
      g.fillRoundedRect(-29, -75, 58 * Math.max(0, u.hp / u.maxHp), 7, 3);
      const {hits,color} = ULTIMATES[u.heroId];
      const energy = u.energy ?? 0;
      const full = energy === hits;
      g.fillStyle(0x090c1a,.94).fillRoundedRect(-30,-67,60,9,3);
      if (u.ultUsed) {
        g.lineStyle(2,0x9dabb7).lineBetween(-5,-63,-1,-60).lineBetween(-1,-60,5,-66);
      } else {
        const w = 58/hits;
        for (let i=0;i<hits;i++) {
          g.fillStyle(i >= energy ? 0x34415a : full ? 0xffdb65 : 0x53ceff);
          g.fillRect(-29+i*w,-66,w-1,6);
        }
        if (full) g.lineStyle(2,0xffec96,.68+.32*Math.sin(now*.025)).strokeRoundedRect(-30,-67,60,9,3);
      }
      if (u.castAt !== undefined) {
        g.lineStyle(3,color,.88).strokeCircle(0, -6, 34 + 3*(u.castAt-v.tick));
      }
      if (u.stunned > 0) {
        g.fillStyle(C.chili, 1);
        g.fillCircle(0, -86, 5);
      }
      if (u.barrier) {
        g.lineStyle(3,0x81efff,.93).strokeCircle(0,-8,43*(this.board?.zoom ?? 1));
      }
      if (u.shield) {
        g.lineStyle(3, C.chili, 0.9);
        g.strokeCircle(0, 4, 42 * (this.board?.zoom ?? 1));
      }
    }
    for (const [uid, n] of this.nodes) {
      if (!seen.has(uid)) {
        n.c.destroy();
        this.nodes.delete(uid);
      }
    }
  }

  private pos(uid: number): { x: number; y: number } | null {
    if (uid < 0) return this.towerPoint((-1 - uid) as Side); // shots from a tower: -1 - side
    const n = this.nodes.get(uid);
    return n ? { x: n.c.x, y: n.c.y } : null;
  }

  private flash(uid: number) {
    const n = this.nodes.get(uid);
    if (!n) return;
    n.flashUntil = this.time.now + 105;
    if (!n.img) return;
    n.img.setTint(0xff6b5a);
    this.time.delayedCall(110, () => { if (n.img?.active) n.img.clearTint(); });
  }

  private impact(p: Point, color: number) {
    const spark = this.add.star(p.x, p.y, 7, 6, 26, color).setDepth(4501).setStrokeStyle(2, 0xfff4d6);
    this.tweens.add({targets: spark, angle: 48, scale: .13, alpha: 0, duration: 195, onComplete: () => spark.destroy()});
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * .4;
      const chip = this.add.rectangle(p.x, p.y, 14, 3, C.steam).setRotation(a).setDepth(4500);
      this.tweens.add({targets: chip, x:p.x + 39*Math.cos(a), y:p.y + 39*Math.sin(a), alpha:0, duration:200,
        onComplete:()=>chip.destroy()});
    }
  }

  private strike(uid: number, goal: Point, heal = false) {
    const from = this.pos(uid);
    if (!from) return;
    const n = this.nodes.get(uid);
    const dx = goal.x - from.x, dy = goal.y - from.y;
    const angle = Math.atan2(dy, dx);
    const ranged = !n || HEROES[n.heroId].range > 8 || heal;
    const color = heal ? 0x91f9bd : ranged ? C.accent : C.steam;
    if (n && this.time.now >= n.busyUntil) {
      if (this.board) {
        const a = this.board.pick(from), b = this.board.pick(goal);
        this.face(n, b.x-a.x, b.y-a.y);
      } else this.face(n, dx, dy);
      this.animate(n, 'attack');
      n.busyUntil = this.time.now + 390;
      if (n.img) {
        const push = ranged ? -6 : 15;
        this.tweens.add({targets:n.img, x:push*Math.cos(angle), y:20+push*Math.sin(angle), duration:95, yoyo:true});
      }
    }
    this.audio.play(heal ? 'heal' : ranged ? 'shot' : 'hit', n?.heroId);
    if (ranged) {
      const frame = heal ? 'amber_spark' : n?.heroId === 5 ? 'slag' : 'cog_bolt';
      const bolt = this.textures.exists('hero_fx')
        ? this.add.image(from.x, from.y, 'hero_fx', frame).setTint(heal ? 0x7bffac : 0xffffff)
        : this.add.circle(from.x, from.y, 9, color);
      bolt.setDepth(4500);
      const ms = Phaser.Math.Clamp(Math.hypot(dx,dy) * .66, 94, 230);
      this.tweens.add({targets: bolt, x: goal.x, y: goal.y, angle: 310, duration: ms,
        onUpdate: () => {
          const trail = this.add.circle(bolt.x, bolt.y, 5, color, .68).setDepth(4499);
          this.tweens.add({targets:trail, alpha:0, scale:.08, duration:100, onComplete:()=>trail.destroy()});
        },
        onComplete: () => { bolt.destroy(); this.impact(goal, color); }});
    } else {
      const arc = this.add.graphics().setDepth(4500).setPosition(goal.x, goal.y);
      arc.lineStyle(6, color, .98).beginPath().arc(0,0,30,angle+2,angle+4.4).strokePath();
      this.tweens.add({targets:arc, angle:56, scale:1.36, alpha:0, duration:190, onComplete:()=>arc.destroy()});
      this.impact(goal, color);
    }
  }

  private handle(events: SimEvent[]) {
    for (const e of events) {
      if (e.t === 'spawn') {
        const p = this.place(e);
        ring(this, p.x, p.y, e.side === 0 ? C.player : C.rival);
        this.audio.play('drop', e.heroId);
        const node = this.nodes.get(e.uid);
        if (node) {
          node.c.setScale(.24);
          this.tweens.add({targets:node.c,scale:1,duration:260,ease:'Back.easeOut'});
        }
        for (const side of [-1,1]) this.smoke(p.x + side*24, p.y + 24, 1.75);
        puff(this, p.x, p.y + 10, C.steam, 6, 28);
        if (e.side === 0) this.stats.deployed++;
      } else if (e.t === 'ultimate') {
        const n = this.nodes.get(e.uid);
        const skill = ULTIMATES[e.heroId];
        if (n) {
          this.animate(n,'ultimate');
          n.busyUntil = this.time.now+375;
          floatText(this,n.c.x,n.c.y-80,skill.name,'#ffe297',24);
          ring(this,n.c.x,n.c.y,skill.color,14,123);
        }
        for (const uid of e.targets) {
          const p = this.pos(uid);
          if (p) {
            ring(this,p.x,p.y,skill.color,8,71);
            this.impact(p,skill.color);
          }
        }
      } else if (e.t === 'hit') {
        const to = this.pos(e.to);
        const from = this.pos(e.from);
        const toSide = this.sideOf.get(e.to);
        if (to) {
          floatText(this, to.x, to.y - 50, `-${e.dmg}`, toSide === 0 ? '#ff9d8a' : '#ffd37a', 28);
          this.flash(e.to);
          if (from) this.strike(e.from, to);
        }
        if (toSide === 1) this.stats.damageDealt += e.dmg;
      } else if (e.t === 'heal') {
        const to = this.pos(e.to);
        if (to) {
          floatText(this, to.x, to.y - 50, `+${e.amount}`, '#8fe39a', 28);
          ring(this, to.x, to.y, 0x8fe39a, 10, 44);
          const attacking = events.some(hit => (hit.t === 'hit' || hit.t === 'tower') && hit.from === e.from);
          if (!attacking) this.strike(e.from, to, true);
          else this.audio.play('heal');
        }
      } else if (e.t === 'tower') {
        const t = this.towers[e.side];
        this.board?.hit(e.side, this.time.now);
        const tower = this.towerPoint(e.side);
        floatText(this, tower.x, tower.y + 10, `-${e.dmg}`, e.side === 0 ? '#ff9d8a' : '#ffd37a', 34);
        if (t) this.tweens.add({ targets: t, x: TOWER_X + 7, duration: 45, yoyo: true, repeat: 2, onComplete: () => t.setX(TOWER_X) });
        const from = this.pos(e.from);
        if (from) this.strike(e.from, tower);
        this.audio.play('tower');
        if (e.side === 1) this.stats.towerDamage += e.dmg;
      } else if (e.t === 'die') {
        const n = this.nodes.get(e.uid);
        if (n) {
          puff(this, n.c.x, n.c.y, n.side === 0 ? C.player : C.rival, 9, 42);
          puff(this, n.c.x, n.c.y, 0x8a8478, 5, 26);
          n.bar.setVisible(false);
          this.animate(n, 'down');
          if (this.board) this.fallen.add(n);
          this.tweens.add({ targets:n.c, alpha:0, delay:345, duration:185, onComplete:()=>{this.fallen.delete(n); n.c.destroy()} });
          this.nodes.delete(e.uid);
          if (n.side === 1) this.stats.kills++;
          else this.stats.lost++;
        }
      } else if (e.t === 'stun') {
        const p = this.pos(e.uid);
        if (p) floatText(this, p.x, p.y - 60, 'STUN', '#ffe08a', 22);
      } else if (e.t === 'block') {
        const p = this.pos(e.uid);
        if (p) {
          this.strike(e.from, p);
          floatText(this, p.x, p.y - 60, 'BLOCK', '#cfe8ff', 24);
          ring(this, p.x, p.y, 0xcfe8ff, 20, 54);
        }
      }
    }
  }

  // ---------------------------------------------------------------- frame loop

  update(_time: number, delta: number) {
    if (this.ended) return;
    const m = this.setup.match;
    // Show the full gold meter first. Pause combat for each charge, even if the
    // skill must wait for a target. The later release only plays battlefield FX.
    while (!this.modal.length && (this.cutin || this.charges.length)) {
      if (this.time.now < this.showChargeAt) return;
      if (!this.cutin) {
        const charge = this.charges.shift()!;
        this.cutin = new UltimateCutin(this,this.board,charge);
        this.audio.play('ultimate',charge.heroId);
      }
      if (this.cutin.advance(delta)) return;
      this.cutin = null;
    }
    const events = simUpdate(m, Math.min(delta, 100));
    for (const event of events) {
      if (event.t === 'ultimateReady') {
        this.charges.push(event);
        this.showChargeAt = this.time.now + 120;
      }
    }
    const v = getState(m);
    // Register new arrivals before effects, and retain casualties until the hit has played.
    for (const u of v.units) {
      if (!this.nodes.has(u.uid)) {
        this.nodes.set(u.uid, this.makeNode(u));
        this.sideOf.set(u.uid, u.side);
      }
    }
    this.handle(events);
    this.syncUnits(v);
    if (this.board) {
      const poses = [...this.nodes.values(), ...this.fallen].map(n => ({
        id: n.heroId, ground: n.ground, side: n.side, yaw: n.yaw,
        action: n.action, elapsed: Math.max(0, this.time.now - n.actionAt),
        size: n.c.scaleX * n.c.alpha, flash: this.time.now < n.flashUntil,
      }));
      this.board.render(poses, [v.player.towerHp, v.enemy.towerHp], TOWER_HP, this.time.now);
    }
    this.drawHud(v);
    this.drawLanes(v);
    this.buildHand(v);
    if (v.over) this.finish();
  }

  private drawLanes(v: MatchView) {
    const g = this.lanesFx;
    g.clear();
    if (this.selected === null || v.over || this.modal.length) return;
    const point = this.fieldPoint(this.input.activePointer);
    const aim = point && point.pos <= 50 ? deployment(point, laneForX(point.x), 0, v.units) : null;
    const card = HEROES[v.player.hand[this.selected]];
    if (!card) return;
    const ok = card.cost <= v.player.steam;
    const color = ok ? C.steam : C.rival;
    const area = (pos: number) => [
      this.place({x:0,pos:50}), this.place({x:100,pos:50}), this.place({x:100,pos}), this.place({x:0,pos}),
    ];
    g.fillStyle(0x100e14, .34).fillPoints(area(100), true);
    g.fillStyle(color, .12).fillPoints(area(0), true);
    g.lineStyle(2, color, .8).strokePoints(area(0), true, true);
    // Use the same land and occupancy rules as the sim.
    for (const start of aim ? [aim] : [{ x: 25, pos: 3 }, { x: 75, pos: 3 }]) {
      const a = this.place(start);
      const path = [a];
      let leg = start;
      while (leg.pos !== opponentTower(0).pos && path.length < 4) {
        leg = waypoint(leg, laneForX(start.x), 0);
        path.push(this.place(leg));
      }
      const alpha = aim ? 1 : .55;
      let offset = (this.time.now / 23) % 20;
      for (let i = 1; i < path.length; i++) {
        const from = path[i-1], to = path[i];
        const dx = to.x - from.x, dy = to.y - from.y;
        const len = Math.hypot(dx, dy);
        for (; offset < len; offset += 20) {
          const x = from.x + dx * offset / len, y = from.y + dy * offset / len;
          g.fillStyle(C.bg, .7 * alpha).fillCircle(x, y, 5);
          g.fillStyle(color, alpha).fillCircle(x, y, 3.5);
        }
        offset -= len;
      }
      const size = 72 + Math.sin(this.time.now / 135) * 6;
      g.fillStyle(color, .25 * alpha).fillEllipse(a.x, a.y, size, size * .56);
      g.lineStyle(3, color, alpha).strokeEllipse(a.x, a.y, size, size * .56);
      g.lineBetween(a.x - 10, a.y, a.x + 10, a.y).lineBetween(a.x, a.y - 8, a.x, a.y + 8);
    }
  }

  // ---------------------------------------------------------------- end of match

  private finish() {
    if (this.ended) return;
    this.ended = true;
    this.hint.setVisible(false);
    const { game, arenaName, opponentName } = this.setup;
    const outcome = finishMatch(game, game.player ? walletQueue(game.player) : undefined);
    if (!outcome) return;
    const r = outcome.result;
    this.audio.play(r.won ? 'win' : 'loss');
    const shade = this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0).setDepth(3000);
    this.tweens.add({ targets: shade, fillAlpha: 0.55, duration: 400 });
    const banner = label(this, W / 2, 560, r.won ? 'VICTORY' : 'DEFEAT', 120, r.won ? '#ffd37a' : '#ff9d8a').setDepth(3001).setStroke('#16161a', 10).setScale(0.3).setAlpha(0);
    this.tweens.add({ targets: banner, scale: 1, alpha: 1, duration: 450, ease: 'Back.easeOut' });
    label(this, W / 2, 660, r.reason === 'tower' ? (r.won ? 'Rival Clocktower destroyed' : 'Your Clocktower fell') : 'Time is up: the stronger tower wins', 28, TEXT).setDepth(3001);
    const data: ResultData = { outcome, wallet: game.player, stats: this.stats, arenaName, opponentName };
    this.time.delayedCall(1700, () => fadeTo(this, 'Result', data, 350));
  }

  // ---------------------------------------------------------------- leaving

  private askLeave() {
    if (this.ended || this.modal.length || this.cutin) return;
    const ranked = this.setup.ranked;
    const D = 2000, cy = 610;
    const shade = this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0.72).setDepth(D).setInteractive();
    shade.on('pointerup', () => this.closeModal());
    // Brass-framed plate with a wine title band and a clock badge, per THEME.md.
    const sheet = this.add.container(W / 2, cy).setDepth(D + 1);
    sheet.add(this.add.zone(0, 0, 580, 400).setInteractive());
    sheet.add([
      box(this, 0, 8, 584, 404, 0x000000, 30, undefined, 0, 0.6),
      box(this, 0, 0, 580, 400, BG.plate, 28, BG.brass, 5),
      box(this, 0, 0, 556, 376, BG.plate, 22, BG.polished, 2, 0),
      box(this, 0, -140, 500, 64, BG.wine, 18, BG.brass, 3),
    ]);
    const badge = this.add.graphics();
    badge.fillStyle(BG.brass).fillCircle(0, -206, 40).fillStyle(0xf7dca0).fillCircle(0, -206, 31);
    badge.lineStyle(4, BG.black).lineBetween(0, -206, 0, -226).lineBetween(0, -206, 13, -206);
    sheet.add(badge);
    sheet.add(txt(this, 0, -141, ranked ? 'END THE MATCH EARLY?' : 'LEAVE THIS MATCH?', 32, GOLD, { head: true, stroke: true }));
    sheet.add(txt(this, 0, -50, ranked
      ? 'The clocks run out the remaining time with no more moves. You can still save the result.'
      : 'Practice matches are not saved.', 24, CREAM, { wrap: 480 }));
    sheet.add(txt(this, 0, 18, ranked ? 'Your heroes on the field keep fighting.' : 'Your deck stays as it is.', 20, SOFT, { wrap: 480 }));
    sheet.add(btn(this, -135, 120, 240, 80, 'Keep playing', () => this.closeModal(), { size: 26 }));
    sheet.add(btn(this, 135, 120, 240, 80, ranked ? 'Finish' : 'Leave', () => this.leave(), { size: 26, dark: true }));
    sheet.setScale(0.85).setAlpha(0);
    this.tweens.add({ targets: sheet, scale: 1, alpha: 1, duration: 220, ease: 'Back.easeOut' });
    this.modal = [shade, sheet];
  }

  private closeModal() {
    this.modal.forEach((o) => o.destroy());
    this.modal = [];
  }

  private leave() {
    this.closeModal();
    if (!this.setup.ranked) return fadeTo(this, 'Lobby');
    // Ranked: play the rest of the match out with no more taps, so the result is real and verifiable.
    this.handle(simTick(this.setup.match, MATCH_TICKS));
    this.finish();
  }
}
