// The match: one road out of each stall splitting into 3 lanes, the chili bar and a 4-card hand.
// Placement (decision 18): tap a card, then tap a spot on your half. The hero appears there,
// walks to the nearest lane and follows it, and leaves the lane to chase enemies that come close.
// The sim runs at a fixed 20 ticks per second.
import Phaser from 'phaser';
import {
  BEND, CHILI_EVERY, CHILI_MAX, DEPLOY_MAX, FIELD_LEN, HEROES, MATCH_TICKS, ROAD, STALL_HP, TICKS_PER_SECOND,
  createMatch, deployPoint, laneX, nearestLane, placeholderHash, playCard, step, type MatchState,
} from './sim-placeholder';
import { C, MUTED, W, button, heroCard, label, toast } from '../ui/ui';
import { PRACTICE_DECK, session } from '../store/session';

const TOP_Y = 200; // field y = FIELD_LEN (rival stall)
const BOTTOM_Y = 880; // field y = 0 (player stall)
const SCALE = (BOTTOM_Y - TOP_Y) / FIELD_LEN; // pixels per field unit, same across and along
const ROAD_W = 76;
const STEP_MS = 1000 / TICKS_PER_SECOND;
const px = (x: number) => x * SCALE;
const py = (y: number) => BOTTOM_Y - y * SCALE;

/** Where a tap would deploy: the clamped point, the lane it joins, and whether it is allowed. */
function aimAt(sx: number, sy: number) {
  const fx = sx / SCALE;
  const fy = (BOTTOM_Y - sy) / SCALE;
  const at = deployPoint(0, fx, fy);
  const pt = at ?? { x: fx, y: DEPLOY_MAX };
  return { x: pt.x, y: pt.y, lane: nearestLane(pt.x, pt.y), ok: at !== null };
}

/** Points along a lane's path, from your stall to the rival's. */
function lanePath(lane: number) {
  return [0, ROAD, ROAD + BEND, FIELD_LEN - ROAD - BEND, FIELD_LEN - ROAD, FIELD_LEN].map(
    (y) => new Phaser.Math.Vector2(px(laneX(lane, y)), py(y)),
  );
}

export class Battle extends Phaser.Scene {
  private state!: MatchState;
  private g!: Phaser.GameObjects.Graphics;
  private zoneG!: Phaser.GameObjects.Graphics;
  private ghost!: Phaser.GameObjects.Arc;
  private aimG!: Phaser.GameObjects.Graphics;
  private acc = 0;
  private selected: number | null = null;
  private handKey = '';
  private cards: Phaser.GameObjects.Container[] = [];
  private unitText = new Map<number, Phaser.GameObjects.Text>();
  private timerText!: Phaser.GameObjects.Text;
  private chiliText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private hpText!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private ended = false;

  constructor() {
    super('Battle');
  }

  create() {
    // Scene objects are reused between matches, so reset every field here.
    this.acc = 0;
    this.selected = null;
    this.handKey = '';
    this.cards = [];
    this.unitText = new Map();
    this.ended = false;

    const pvp = session.mode === 'ranked-pvp' && session.opponent;
    this.state = createMatch(session.deck, pvp ? session.opponent!.deck : PRACTICE_DECK);

    this.drawField();
    this.zoneG = this.add.graphics();
    this.aimG = this.add.graphics().setDepth(2);
    this.g = this.add.graphics();
    this.ghost = this.add.circle(0, 0, 30, 0xffffff, 0.45).setStrokeStyle(4, 0xffffff, 0.9).setVisible(false).setDepth(3);

    // One touch area over the whole field: drag to aim, lift to deploy.
    const field = this.add
      .rectangle(W / 2, (TOP_Y + BOTTOM_Y) / 2, W, BOTTOM_Y - TOP_Y + 40, 0x000000, 0.001)
      .setInteractive();
    field.on('pointerdown', (p: Phaser.Input.Pointer) => this.aim(p));
    field.on('pointermove', (p: Phaser.Input.Pointer) => this.aim(p));
    field.on('pointerout', () => this.hideAim());
    field.on('pointerup', (p: Phaser.Input.Pointer) => this.deploy(p));

    button(this, 60, 45, '✕', () => this.scene.start('Lobby'), { w: 80, h: 64, color: C.panelLight, size: 30 });
    this.timerText = label(this, W / 2, 45, '2:00', 40);
    const modeName = { practice: 'Practice', 'ranked-pve': 'Ranked', 'ranked-pvp': 'Ranked PVP' }[session.mode];
    label(this, W - 90, 45, modeName, 24, MUTED);
    this.hpText = [label(this, W / 2, 930, '', 26).setDepth(2), label(this, W / 2, 145, '', 26).setDepth(2)];
    this.chiliText = label(this, 60, 1008, '', 28).setOrigin(0, 0.5).setDepth(2);
    this.hintText = label(this, W / 2, py(70), 'Tap a card, then tap your side of the field', 24, MUTED).setAlpha(0.7);
  }

  private hideAim() {
    this.ghost.setVisible(false);
    this.aimG.clear();
  }

  /** Shows where the selected hero would land, and the lane it will walk to. */
  private aim(p: Phaser.Input.Pointer) {
    if (this.selected === null) return this.hideAim();
    const a = aimAt(p.worldX, p.worldY);
    const hero = HEROES[this.state.hands[0][this.selected]];
    const color = a.ok ? hero.color : 0xe53935;
    this.ghost
      .setPosition(px(a.x), py(a.y))
      .setFillStyle(color, 0.45)
      .setStrokeStyle(4, a.ok ? 0xffffff : 0xe53935, 0.9)
      .setVisible(true);
    this.aimG.clear();
    if (!a.ok) return;
    this.aimG.lineStyle(10, C.accent, 0.35);
    this.aimG.strokePoints(lanePath(a.lane).filter((pt) => pt.y <= py(a.y)));
    const joinX = px(laneX(a.lane, a.y + 4));
    const joinY = py(a.y + 4);
    this.aimG.lineStyle(3, 0xffffff, 0.7);
    this.aimG.lineBetween(px(a.x), py(a.y), joinX, joinY);
    this.aimG.fillStyle(0xffffff, 0.9);
    this.aimG.fillCircle(joinX, joinY, 6);
  }

  private deploy(p: Phaser.Input.Pointer) {
    this.hideAim();
    if (this.selected === null) return toast(this, 'Pick a card first', py(50));
    const a = aimAt(p.worldX, p.worldY);
    if (!a.ok) return toast(this, 'Deploy on your half of the field', py(50));
    if (!playCard(this.state, 0, this.selected, a.x, a.y)) return toast(this, 'Not enough chili', py(50));
    this.selected = null;
    this.hintText.setVisible(false);
    // Small landing ring so the drop feels placed
    const ring = this.add.circle(px(a.x), py(a.y), 30).setStrokeStyle(4, C.accent).setDepth(3);
    this.tweens.add({ targets: ring, scale: 2, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
  }

  update(_time: number, delta: number) {
    if (this.ended) return;
    this.acc += Math.min(delta, 250);
    while (this.acc >= STEP_MS && !this.state.over) {
      step(this.state);
      this.acc -= STEP_MS;
    }
    this.draw();
    if (this.state.over) {
      this.ended = true;
      this.time.delayedCall(900, () => this.finish());
    }
  }

  private finish() {
    const s = this.state;
    const won = s.stallHp[0] > s.stallHp[1]; // a tie counts as a loss
    const opponent = session.mode === 'ranked-pvp' && session.opponent ? session.opponent : null;
    const replayHash = placeholderHash({ deck: session.deck, opponent: opponent?.address ?? 'pve', inputs: s.inputs });
    this.scene.start('Result', { won, stallHp: [...s.stallHp], replayHash });
  }

  /** The road out of each stall, the 3 lanes, and the halfway line. Drawn once. */
  private drawField() {
    const g = this.add.graphics();
    for (const [width, color] of [[ROAD_W + 10, 0x0d0a1a], [ROAD_W, C.panelLight]]) {
      for (let lane = 0; lane < 3; lane++) {
        const pts = lanePath(lane);
        g.lineStyle(width, color, 1);
        g.strokePoints(pts);
        g.fillStyle(color, 1);
        pts.forEach((pt) => g.fillCircle(pt.x, pt.y, width / 2));
      }
    }
    g.fillStyle(0x0d0a1a, 0.8);
    g.fillRect(0, py(FIELD_LEN / 2) - 4, W, 8);
  }

  private draw() {
    const s = this.state;
    const g = this.g;
    g.clear();

    // Deploy zone while a card is selected
    this.zoneG.clear();
    if (this.selected !== null) {
      const zoneTop = py(DEPLOY_MAX);
      this.zoneG.fillStyle(C.accent, 0.12);
      this.zoneG.fillRect(0, zoneTop, W, BOTTOM_Y - zoneTop);
      this.zoneG.lineStyle(4, C.accent, 0.8);
      this.zoneG.lineBetween(0, zoneTop, W, zoneTop);
      this.zoneG.fillStyle(0x000000, 0.35);
      this.zoneG.fillRect(0, TOP_Y, W, zoneTop - TOP_Y);
    }

    // Stalls with HP bars
    this.drawStall(110, C.rival, s.stallHp[1]);
    this.drawStall(900, C.player, s.stallHp[0]);
    this.hpText[1].setText(`Rival stall ${s.stallHp[1]}`);
    this.hpText[0].setText(`Your stall ${s.stallHp[0]}`);

    // Units
    const alive = new Set<number>();
    for (const u of s.units) {
      alive.add(u.id);
      const hero = HEROES[u.heroId];
      const x = px(u.x);
      const y = py(u.y);
      g.fillStyle(hero.color, 1);
      g.fillCircle(x, y, 26);
      g.lineStyle(5, u.side === 0 ? C.player : C.rival, 1);
      g.strokeCircle(x, y, 26);
      g.fillStyle(0x000000, 0.6);
      g.fillRect(x - 26, y - 40, 52, 7);
      g.fillStyle(u.side === 0 ? 0x66bb6a : 0xef5350, 1);
      g.fillRect(x - 26, y - 40, 52 * Math.max(0, u.hp / hero.hp), 7);
      let t = this.unitText.get(u.id);
      if (!t) {
        t = label(this, x, y, hero.name[0], 24, '#1a1326').setDepth(1);
        this.unitText.set(u.id, t);
      }
      t.setPosition(x, y);
    }
    for (const [id, t] of this.unitText) {
      if (!alive.has(id)) {
        t.destroy();
        this.unitText.delete(id);
      }
    }

    // Chili bar: whole segments plus the next one filling up
    const chili = s.chili[0];
    const segW = 56;
    const barX = 130;
    for (let i = 0; i < CHILI_MAX; i++) {
      g.fillStyle(0x000000, 0.5);
      g.fillRect(barX + i * segW, 990, segW - 4, 36);
      if (i < chili) {
        g.fillStyle(C.chili, 1);
        g.fillRect(barX + i * segW, 990, segW - 4, 36);
      } else if (i === chili) {
        g.fillStyle(C.chili, 0.4);
        g.fillRect(barX + i * segW, 990, ((segW - 4) * (s.tick % CHILI_EVERY)) / CHILI_EVERY, 36);
      }
    }
    this.chiliText.setText(`🌶${chili}`);

    const secs = Math.max(0, Math.ceil((MATCH_TICKS - s.tick) / TICKS_PER_SECOND));
    this.timerText.setText(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);

    // Hand: rebuild only when something visible changed
    const key = `${s.hands[0].join(',')}|${this.selected}|${chili}`;
    if (key !== this.handKey) {
      this.handKey = key;
      this.cards.forEach((c) => c.destroy());
      this.cards = s.hands[0].map((heroId, i) =>
        heroCard(this, 90 + i * 150, this.selected === i ? 1140 : 1160, heroId, {
          w: 140,
          h: 200,
          selected: this.selected === i,
          dim: HEROES[heroId].cost > chili,
          onClick: () => {
            this.selected = this.selected === i ? null : i;
          },
        }),
      );
      const next = s.queues[0][0];
      this.cards.push(this.add.container(0, 0, [label(this, 665, 1160, `next\n${HEROES[next].name.split(' ')[0]}`, 20, MUTED, 90)]));
    }
  }

  private drawStall(y: number, color: number, hp: number) {
    const g = this.g;
    g.fillStyle(color, 1);
    g.fillRect(40, y, W - 80, 70);
    g.fillStyle(0x000000, 0.5);
    g.fillRect(60, y + 48, W - 120, 12);
    g.fillStyle(0x66bb6a, 1);
    g.fillRect(60, y + 48, ((W - 120) * hp) / STALL_HP, 12);
  }
}
