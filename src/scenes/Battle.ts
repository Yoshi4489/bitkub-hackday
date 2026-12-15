// The match, drawn on a football-field style arena: one rectangle, two Clocktowers at the ends,
// three lanes, a halfway line and deployment boxes. Obstacles are real: they live in the sim
// (src/sim/arena.ts) and units step around them. This scene only draws what the sim says and
// sends the player's taps to it (playCard). Same sim, same rules, for you and the AI.
import Phaser from 'phaser';
import {
  HEROES, MATCH_TICKS, MAX_STEAM, OBSTACLES, SIDESTEP_TICKS, TICK_RATE, TOWER_HP,
  getState, playCard, update as simUpdate, tick as simTick,
  type MatchView, type Side, type SimEvent, type UnitView,
} from '../sim';
import { C, MUTED, TEXT, W, button, fadeIn, fadeTo, label, toast } from '../ui/ui';
import { floatText, puff, ring } from '../ui/fx';
import { setupBattle, type BattleSetup } from '../store/battleSetup';
import { finishMatch } from '../game/modes';
import { walletQueue } from '../store/player';
import type { ResultData } from './Result';

// ---- geometry: portrait 720x1280 ----
const FIELD_L = 20;
const FIELD_R = 700;
const FIELD_TOP = 205; // lane position 100 (rival Clocktower end)
const FIELD_BOT = 880; // lane position 0 (your Clocktower end)
const LANE_W = (FIELD_R - FIELD_L) / 3;
const PPU = (FIELD_BOT - FIELD_TOP) / 100; // pixels per lane unit
const laneX = (lane: number) => FIELD_L + LANE_W * (lane + 0.5);
const posY = (pos: number) => FIELD_BOT - pos * PPU;
const TOWER_X = W / 2;
const TOWER_Y: Record<Side, number> = { 0: 945, 1: 152 };
const UNIT_BOX = 76; // sprites fit inside this square
const IVORY = 0xf7dca0;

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
  img: Phaser.GameObjects.Image | null;
  side: Side;
  heroId: number;
  hp: number;
  maxHp: number;
  fresh: boolean;
}

export class Battle extends Phaser.Scene {
  private setup!: BattleSetup;
  private nodes = new Map<number, UnitNode>();
  private sideOf = new Map<number, Side>();
  private stats!: Stats;
  private selected: number | null = null; // index into the hand
  private hoverLane: number | null = null;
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
  private entry = 0;

  constructor() {
    super('Battle');
  }

  async create() {
    const entry = ++this.entry;
    // Scene objects are reused between matches, so reset every field here.
    this.nodes = new Map();
    this.sideOf = new Map();
    this.stats = { deployed: 0, kills: 0, lost: 0, damageDealt: 0, towerDamage: 0 };
    this.selected = null;
    this.hoverLane = null;
    this.handKey = '';
    this.cards = [];
    this.ended = true;
    this.modal = [];
    const loading = label(this, W / 2, 540, 'Preparing match…', 31);
    const back = button(this, W / 2, 650, 'Back to Lobby', () => fadeTo(this, 'Lobby'), { w: 440, color: C.panelLight });
    const active = () => entry === this.entry && this.scene.isActive();
    try {
      const setup = await setupBattle();
      if (!active()) return;
      this.setup = setup;
    } catch (error) {
      if (active()) loading.setText((error as Error).message || 'Could not start the match.');
      return;
    }
    loading.destroy();
    back.destroy();
    this.ended = false;

    fadeIn(this);
    this.drawBackground();
    this.drawField();
    this.drawObstacles();
    this.lanesFx = this.add.graphics().setDepth(1);
    this.towerBars = this.add.graphics().setDepth(3);
    this.makeTower(0);
    this.makeTower(1);
    this.hud = this.add.graphics().setDepth(10);
    this.makeHud();

    // One touch area over the whole field: tap a lane on your half to deploy the selected card.
    const field = this.add.rectangle((FIELD_L + FIELD_R) / 2, (FIELD_TOP + FIELD_BOT) / 2, FIELD_R - FIELD_L, FIELD_BOT - FIELD_TOP, 0, 0.001).setInteractive();
    const laneAt = (p: Phaser.Input.Pointer) => Phaser.Math.Clamp(Math.floor((p.worldX - FIELD_L) / LANE_W), 0, 2);
    field.on('pointermove', (p: Phaser.Input.Pointer) => (this.hoverLane = this.selected === null ? null : laneAt(p)));
    field.on('pointerout', () => (this.hoverLane = null));
    field.on('pointerup', (p: Phaser.Input.Pointer) => this.tapField(laneAt(p), p.worldY));
  }

  // ---------------------------------------------------------------- static scenery

  private drawBackground() {
    const key = `arena_${this.setup.arena}`;
    if (this.textures.exists(key)) {
      const bg = this.add.image(W / 2, 640, key);
      bg.setScale(Math.max(W / bg.width, 1280 / bg.height));
    }
    this.add.rectangle(W / 2, 640, W, 1280, C.bg, 0.55);
  }

  /** The football-field markings: stripes, border, halfway line, centre circle, deployment boxes. */
  private drawField() {
    const g = this.add.graphics();
    const w = FIELD_R - FIELD_L;
    const h = FIELD_BOT - FIELD_TOP;
    g.fillStyle(C.panel, 0.55);
    g.fillRect(FIELD_L, FIELD_TOP, w, h);
    for (let i = 0; i < 10; i += 2) {
      g.fillStyle(IVORY, 0.05);
      g.fillRect(FIELD_L, FIELD_TOP + (h / 10) * i, w, h / 10); // mown-lawn style bands
    }
    // Deployment boxes at both ends, tinted by owner
    g.fillStyle(C.player, 0.12);
    g.fillRect(FIELD_L + 40, posY(20), w - 80, posY(0) - posY(20));
    g.fillStyle(C.rival, 0.12);
    g.fillRect(FIELD_L + 40, posY(100), w - 80, posY(80) - posY(100));
    g.lineStyle(3, IVORY, 0.55);
    g.strokeRect(FIELD_L + 40, posY(20), w - 80, posY(0) - posY(20));
    g.strokeRect(FIELD_L + 40, posY(100), w - 80, posY(80) - posY(100));
    // Lane dividers (dashed), halfway line, centre circle
    g.fillStyle(IVORY, 0.3);
    for (const x of [FIELD_L + LANE_W, FIELD_L + LANE_W * 2])
      for (let y = FIELD_TOP + 8; y < FIELD_BOT - 8; y += 26) g.fillRect(x - 2, y, 4, 14);
    g.lineStyle(4, IVORY, 0.7);
    g.lineBetween(FIELD_L, posY(50), FIELD_R, posY(50));
    g.strokeCircle(W / 2, posY(50), 66);
    g.fillStyle(IVORY, 0.8);
    g.fillCircle(W / 2, posY(50), 6);
    g.lineStyle(6, IVORY, 0.85);
    g.strokeRect(FIELD_L, FIELD_TOP, w, h);
    g.setDepth(0);
  }

  /** Obstacles from the sim: brass-rimmed boilers on the flanks, a hazard-striped gear barricade in the middle. */
  private drawObstacles() {
    for (const o of OBSTACLES) {
      const x = laneX(o.lane);
      const top = posY(o.to);
      const hgt = (o.to - o.from) * PPU;
      const wd = LANE_W - 36;
      const c = this.add.container(x, top + hgt / 2).setDepth(posY((o.from + o.to) / 2));
      const g = this.add.graphics();
      g.fillStyle(0x000000, 0.4);
      g.fillRoundedRect(-wd / 2 + 6, -hgt / 2 + 8, wd, hgt + 8, 10); // shadow
      g.fillStyle(0x2a292d, 1);
      g.fillRoundedRect(-wd / 2, -hgt / 2 - 6, wd, hgt + 12, 10);
      g.lineStyle(4, C.brass, 1);
      g.strokeRoundedRect(-wd / 2, -hgt / 2 - 6, wd, hgt + 12, 10);
      if (o.kind === 'gear') {
        // hazard stripes
        const rect = new Phaser.Geom.Rectangle(-wd / 2 + 6, -hgt / 2 - 1, wd - 12, hgt + 2);
        g.fillStyle(C.accent, 0.9);
        for (let sx = rect.x - 20; sx < rect.right; sx += 34) g.fillPoints([{ x: Math.max(sx, rect.x), y: rect.bottom }, { x: Math.min(sx + 16, rect.right), y: rect.bottom }, { x: Math.min(sx + 36, rect.right), y: rect.y }, { x: Math.max(sx + 20, rect.x), y: rect.y }], true);
      } else {
        g.fillStyle(C.brass, 0.9);
        g.fillCircle(0, 0, hgt * 0.34); // pressure gauge
        g.lineStyle(2, 0x16161a, 1);
        g.strokeCircle(0, 0, hgt * 0.34);
        g.lineBetween(0, 0, hgt * 0.22, -hgt * 0.16);
      }
      g.fillStyle(C.steam, 1); // rivets
      for (const rx of [-wd / 2 + 10, wd / 2 - 10]) g.fillCircle(rx, 0, 3.5);
      c.add(g);
      const glow = this.add.circle(wd / 2 - 24, -hgt / 2 + 4, 4, C.accent, 1);
      this.tweens.add({ targets: glow, alpha: 0.25, duration: 700 + o.id * 90, yoyo: true, repeat: -1 });
      c.add(glow);
    }
  }

  private makeTower(side: Side) {
    const x = TOWER_X;
    const y = TOWER_Y[side];
    const col = side === 0 ? C.player : C.rival;
    const parts: Phaser.GameObjects.GameObject[] = [
      this.add.ellipse(0, 40, 170, 38, col, 0.35).setStrokeStyle(4, col, 0.9),
    ];
    if (this.textures.exists('clocktower')) {
      const img = this.add.image(0, 0, 'clocktower');
      img.setScale(118 / img.height);
      if (side === 1) img.setTint(0xffc4b8);
      parts.push(img);
    } else {
      parts.push(this.add.rectangle(0, 0, 110, 130, C.panel).setStrokeStyle(4, C.brass));
    }
    this.towers[side] = this.add.container(x, y, parts).setDepth(2);
  }

  // ---------------------------------------------------------------- HUD

  private makeHud() {
    button(this, 58, 62, '✕', () => this.askLeave(), { w: 84, h: 70, color: C.panelLight, size: 30 }).setDepth(20);
    this.timerText = label(this, W / 2, 62, '2:00', 34).setDepth(21);
    const modeName = { practice: 'Practice', 'ranked-pve': 'Ranked', 'ranked-pvp': 'Ranked PVP' }[this.modeKey()];
    label(this, W - 110, 48, modeName, 24, TEXT).setDepth(21);
    label(this, W - 110, 82, `${this.setup.arenaName}`, 20, MUTED).setDepth(21);
    label(this, 150, 98, `vs ${this.setup.opponentName}`, 20, MUTED).setDepth(21).setAlpha(0.9);
    this.towerText = [
      label(this, W / 2, 0, '', 26, '#ffffff').setDepth(22).setStroke('#16161a', 5),
      label(this, W / 2, 0, '', 26, '#ffffff').setDepth(22).setStroke('#16161a', 5),
    ];
    this.steamText = label(this, 56, 1033, '', 34, '#16161a').setDepth(21);
    this.hint = label(this, W / 2, posY(32), 'Pick a card, then tap a lane', 26, TEXT).setDepth(5000).setStroke('#16161a', 6).setAlpha(0.95);
  }

  private modeKey(): 'practice' | 'ranked-pve' | 'ranked-pvp' {
    const mode = this.setup.game.mode;
    return mode === 'practice' ? 'practice' : mode === 'pvp' ? 'ranked-pvp' : 'ranked-pve';
  }

  private drawHud(v: MatchView) {
    const g = this.hud;
    g.clear();

    // Timer dial: a brass ring that unwinds, turning wine-red in the last 15 s
    const frac = v.timeLeft / (MATCH_TICKS / TICK_RATE);
    const urgent = v.timeLeft <= 15;
    g.fillStyle(C.bg, 0.9);
    g.fillCircle(W / 2, 62, 46);
    g.lineStyle(6, C.brass, 1);
    g.strokeCircle(W / 2, 62, 46);
    g.lineStyle(7, urgent ? C.rival : C.accent, 1);
    g.beginPath();
    g.arc(W / 2, 62, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false);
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
    this.towerBar(bars, 1, v.enemy.towerHp, 211);
    this.towerBar(bars, 0, v.player.towerHp, 873);
    this.towerText[1].setPosition(W / 2, 211).setText(`${v.enemy.towerHp}`);
    this.towerText[0].setPosition(W / 2, 873).setText(`${v.player.towerHp}`);
    for (const side of [0, 1] as Side[]) {
      const hp = side === 0 ? v.player.towerHp : v.enemy.towerHp;
      this.towers[side]?.setAlpha(hp / TOWER_HP < 0.3 ? 0.75 + 0.25 * Math.sin(this.time.now / 120) : 1);
    }
  }

  private towerBar(g: Phaser.GameObjects.Graphics, side: Side, hp: number, y: number) {
    const w = 360;
    const x = W / 2 - w / 2;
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
    if (this.textures.exists(`hero_${v.player.next}`)) nc.add(this.fitImage(`hero_${v.player.next}`, 0, -2, 64, 56));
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
    const c = this.add.container(x, sel ? y - 18 : y).setDepth(20);
    const bg = this.add.rectangle(0, 0, w, hh, sel ? C.panelLight : C.panel).setStrokeStyle(sel ? 6 : 4, sel ? C.accent : rar);
    c.add(bg);
    if (ok && !sel) {
      const glow = this.add.rectangle(0, 0, w + 10, hh + 10).setStrokeStyle(3, C.accent, 0.8);
      this.tweens.add({ targets: glow, alpha: 0.2, duration: 650, yoyo: true, repeat: -1 });
      c.add(glow);
    }
    if (this.textures.exists(`hero_${heroId}`)) c.add(this.fitImage(`hero_${heroId}`, 0, -34, w - 20, 84));
    else c.add(this.add.circle(0, -34, 34, C.brass));
    c.add(label(this, 0, 36, h.name, 17, TEXT, w - 8));
    c.add(this.add.circle(-w / 2 + 22, -hh / 2 + 22, 20, C.brass).setStrokeStyle(3, C.chili));
    c.add(label(this, -w / 2 + 22, -hh / 2 + 22, String(h.cost), 24, '#16161a'));
    c.add(label(this, 0, 74, ok ? 'READY' : `need ${h.cost - steam} more`, 17, ok ? '#ffb347' : MUTED, w - 8));
    c.setAlpha(ok ? 1 : 0.55);
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerup', () => {
      this.selected = this.selected === slot ? null : slot;
      this.handKey = '';
    });
    return c;
  }

  private tapField(lane: number, worldY: number) {
    if (this.ended) return;
    if (this.selected === null) return toast(this, 'Pick a card first', posY(50));
    if (worldY < posY(50)) return toast(this, 'Deploy on your half of the field', posY(50));
    const v = getState(this.setup.match);
    const heroId = v.player.hand[this.selected];
    const r = playCard(this.setup.match, heroId, lane as 0 | 1 | 2);
    if (!r.ok) return toast(this, r.reason.includes('steam') ? 'Not enough steam yet' : r.reason, posY(50));
    this.selected = null;
    this.handKey = '';
    this.hint.setVisible(false);
  }

  // ---------------------------------------------------------------- units and effects

  private makeNode(u: UnitView): UnitNode {
    const col = u.side === 0 ? C.player : C.rival;
    const c = this.add.container(laneX(u.lane), posY(u.pos));
    const shadow = this.add.ellipse(0, 26, 64, 18, 0x000000, 0.4);
    const base = this.add.circle(0, 8, 36, col, 0.16).setStrokeStyle(4, col, 0.95);
    c.add([shadow, base]);
    let img: Phaser.GameObjects.Image | null = null;
    const key = `hero_${u.heroId}`;
    if (this.textures.exists(key)) {
      img = this.add.image(0, -4, key);
      img.setScale(Math.min(UNIT_BOX / img.width, UNIT_BOX / img.height));
      if (u.side === 1) img.setFlipX(true); // heroes face right; rivals face left
      c.add(img);
    } else c.add(this.add.circle(0, -4, 26, HEROES[u.heroId] ? C.brass : C.panel).setStrokeStyle(3, col));
    const bar = this.add.graphics();
    c.add(bar);
    return { c, bar, img, side: u.side, heroId: u.heroId, hp: u.hp, maxHp: u.maxHp, fresh: true };
  }

  private syncUnits(v: MatchView) {
    const seen = new Set<number>();
    for (const u of v.units) {
      seen.add(u.uid);
      this.sideOf.set(u.uid, u.side);
      let n = this.nodes.get(u.uid);
      if (!n) {
        n = this.makeNode(u);
        this.nodes.set(u.uid, n);
      }
      // Lane position, easing across to the next lane while stepping around an obstacle
      const t = u.shift > 0 ? 1 - u.shift / SIDESTEP_TICKS : 0;
      const tx = laneX(u.lane) + (laneX(u.toLane) - laneX(u.lane)) * t;
      const ty = posY(u.pos);
      if (n.fresh) {
        n.c.setPosition(tx, ty);
        n.fresh = false;
      } else n.c.setPosition(n.c.x + (tx - n.c.x) * 0.45, n.c.y + (ty - n.c.y) * 0.45);
      n.c.setDepth(n.c.y);
      n.hp = u.hp;
      const g = n.bar;
      g.clear();
      g.fillStyle(0x000000, 0.65);
      g.fillRoundedRect(-30, -56, 60, 9, 3);
      g.fillStyle(u.side === 0 ? 0x7bd88f : 0xe0604c, 1);
      g.fillRoundedRect(-29, -55, 58 * Math.max(0, u.hp / u.maxHp), 7, 3);
      if (u.stunned > 0) {
        g.fillStyle(C.chili, 1);
        g.fillCircle(0, -66, 5);
      }
      if (u.shield) {
        g.lineStyle(3, C.chili, 0.9);
        g.strokeCircle(0, 4, 42);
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
    if (uid < 0) return { x: TOWER_X, y: TOWER_Y[(-1 - uid) as Side] }; // shots from a tower: -1 - side
    const n = this.nodes.get(uid);
    return n ? { x: n.c.x, y: n.c.y } : null;
  }

  private flash(uid: number) {
    const n = this.nodes.get(uid);
    if (!n?.img) return;
    n.img.setTint(0xff6b5a);
    this.time.delayedCall(110, () => n.img?.clearTint());
  }

  private lunge(uid: number, toward: { x: number; y: number }) {
    const n = this.nodes.get(uid);
    if (!n) return;
    const dx = toward.x - n.c.x;
    const dy = toward.y - n.c.y;
    const len = Math.hypot(dx, dy) || 1;
    this.tweens.add({ targets: n.c, x: n.c.x + (dx / len) * 8, y: n.c.y + (dy / len) * 8, duration: 70, yoyo: true });
  }

  private bolt(from: { x: number; y: number }, to: { x: number; y: number }, color: number) {
    const g = this.add.graphics().setDepth(4500);
    g.lineStyle(5, color, 0.95);
    g.lineBetween(from.x, from.y, to.x, to.y);
    this.tweens.add({ targets: g, alpha: 0, duration: 160, onComplete: () => g.destroy() });
  }

  private handle(events: SimEvent[]) {
    for (const e of events) {
      if (e.t === 'spawn') {
        const p = this.pos(e.uid) ?? { x: laneX(e.lane), y: posY(e.side === 0 ? 3 : 97) };
        ring(this, p.x, p.y, e.side === 0 ? C.player : C.rival);
        puff(this, p.x, p.y + 10, C.steam, 6, 28);
        if (e.side === 0) this.stats.deployed++;
      } else if (e.t === 'hit') {
        const to = this.pos(e.to);
        const from = this.pos(e.from);
        const toSide = this.sideOf.get(e.to);
        if (to) {
          floatText(this, to.x, to.y - 50, `-${e.dmg}`, toSide === 0 ? '#ff9d8a' : '#ffd37a', 28);
          this.flash(e.to);
          if (from && e.from < 0) this.bolt(from, to, C.accent);
          else if (from) this.lunge(e.from, to);
        }
        if (toSide === 1) this.stats.damageDealt += e.dmg;
      } else if (e.t === 'heal') {
        const to = this.pos(e.to);
        if (to) {
          floatText(this, to.x, to.y - 50, `+${e.amount}`, '#8fe39a', 28);
          ring(this, to.x, to.y, 0x8fe39a, 10, 44);
        }
      } else if (e.t === 'tower') {
        const t = this.towers[e.side];
        floatText(this, TOWER_X, TOWER_Y[e.side] + 10, `-${e.dmg}`, e.side === 0 ? '#ff9d8a' : '#ffd37a', 34);
        if (t) this.tweens.add({ targets: t, x: TOWER_X + 7, duration: 45, yoyo: true, repeat: 2, onComplete: () => t.setX(TOWER_X) });
        const from = this.pos(e.from);
        if (from) this.lunge(e.from, { x: TOWER_X, y: TOWER_Y[e.side] });
        if (e.side === 1) this.stats.towerDamage += e.dmg;
      } else if (e.t === 'die') {
        const n = this.nodes.get(e.uid);
        if (n) {
          puff(this, n.c.x, n.c.y, n.side === 0 ? C.player : C.rival, 9, 42);
          puff(this, n.c.x, n.c.y, 0x8a8478, 5, 26);
          n.c.destroy();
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
    this.handle(simUpdate(m, Math.min(delta, 100)));
    const v = getState(m);
    this.syncUnits(v);
    this.drawHud(v);
    this.drawLanes(v);
    this.buildHand(v);
    if (v.over) this.finish();
  }

  /** Lane highlights while a card is selected: your half glows, the lane under the finger glows more. */
  private drawLanes(v: MatchView) {
    const g = this.lanesFx;
    g.clear();
    if (this.selected === null) return;
    const card = HEROES[v.player.hand[this.selected]];
    if (!card) return;
    const ok = card.cost <= v.player.steam;
    for (let lane = 0; lane < 3; lane++) {
      const hot = this.hoverLane === lane;
      g.fillStyle(ok ? C.accent : C.rival, hot ? 0.3 : 0.14);
      g.fillRect(FIELD_L + LANE_W * lane + 6, posY(50), LANE_W - 12, posY(0) - posY(50));
      g.fillStyle(ok ? C.steam : C.rival, 0.9);
      const cx = laneX(lane);
      const by = posY(9) + Math.sin(this.time.now / 180) * 5; // bouncing chevron: "deploy here"
      g.fillTriangle(cx - 20, by + 10, cx + 20, by + 10, cx, by - 14);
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
    if (this.ended || this.modal.length) return;
    const ranked = this.setup.ranked;
    const shade = this.add.rectangle(W / 2, 640, W, 1280, 0x000000, 0.7).setDepth(2000).setInteractive();
    const panel = this.add.rectangle(W / 2, 600, 560, 330, C.panel).setStrokeStyle(4, C.brass).setDepth(2001);
    const t1 = label(this, W / 2, 510, ranked ? 'End the match early?' : 'Leave this match?', 36).setDepth(2002);
    const t2 = label(this, W / 2, 575, ranked ? 'The sim plays out the remaining time without more moves. You can still save the result.' : 'Practice matches are not saved.', 24, MUTED, 480).setDepth(2002);
    const stay = button(this, 250, 690, 'Keep playing', () => this.closeModal(), { w: 240, h: 76, size: 26, color: C.good }).setDepth(2002);
    const leave = button(this, 470, 690, ranked ? 'Finish' : 'Leave', () => this.leave(), { w: 200, h: 76, size: 26, color: C.rival }).setDepth(2002);
    this.modal = [shade, panel, t1, t2, stay, leave];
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
