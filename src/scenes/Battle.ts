// The match: one road from each stall that splits into 3 lanes, the chili bar and a 4-card hand.
// Tap a card to send that hero. It takes a rolled lane at the fork (decision 18).
// The sim runs at a fixed 20 ticks per second.
import Phaser from 'phaser';
import {
  CHILI_EVERY, CHILI_MAX, FORK, HEROES, LANE_LENGTH, MATCH_TICKS, STALL_HP, TICKS_PER_SECOND,
  createMatch, placeholderHash, playCard, step, type MatchState,
} from './sim-placeholder';
import { C, MUTED, W, button, heroCard, label, toast } from '../ui/ui';
import { PRACTICE_DECK, session } from '../store/session';

const LANE_X = [140, 360, 580];
const ROAD_W = 84;
const BEND = 12; // lane units over which the road bends from the centre to a lane
const TOP_Y = 200; // lane position 100 (rival stall)
const BOTTOM_Y = 880; // lane position 0 (player stall)
const STEP_MS = 1000 / TICKS_PER_SECOND;
const posToY = (p: number) => BOTTOM_Y - (p / LANE_LENGTH) * (BOTTOM_Y - TOP_Y);
/** x on screen: the centre on the road near either stall, the lane's x in the middle, a bend between. */
function posToX(lane: number, pos: number) {
  const d = Math.min(pos, LANE_LENGTH - pos);
  if (d <= FORK) return W / 2;
  if (d >= FORK + BEND) return LANE_X[lane];
  return W / 2 + ((LANE_X[lane] - W / 2) * (d - FORK)) / BEND;
}

export class Battle extends Phaser.Scene {
  private state!: MatchState;
  private g!: Phaser.GameObjects.Graphics;
  private acc = 0;
  private handKey = '';
  private cards: Phaser.GameObjects.Container[] = [];
  private unitText = new Map<number, Phaser.GameObjects.Text>();
  private timerText!: Phaser.GameObjects.Text;
  private chiliText!: Phaser.GameObjects.Text;
  private hpText!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private ended = false;

  constructor() {
    super('Battle');
  }

  create() {
    // Scene objects are reused between matches, so reset every field here.
    this.acc = 0;
    this.handKey = '';
    this.cards = [];
    this.unitText = new Map();
    this.ended = false;

    const pvp = session.mode === 'ranked-pvp' && session.opponent;
    const seed = Math.floor(Math.random() * 0x7fffffff); // goes into the replay, so the match can be re-run
    this.state = createMatch(session.deck, pvp ? session.opponent!.deck : PRACTICE_DECK, seed);

    this.drawRoads();
    this.g = this.add.graphics();

    button(this, 60, 45, '✕', () => this.scene.start('Lobby'), { w: 80, h: 64, color: C.panelLight, size: 30 });
    this.timerText = label(this, W / 2, 45, '2:00', 40);
    const modeName = { practice: 'Practice', 'ranked-pve': 'Ranked', 'ranked-pvp': 'Ranked PVP' }[session.mode];
    label(this, W - 90, 45, modeName, 24, MUTED);
    this.hpText = [label(this, W / 2, 930, '', 26).setDepth(2), label(this, W / 2, 145, '', 26).setDepth(2)];
    this.chiliText = label(this, 60, 1008, '', 28).setOrigin(0, 0.5).setDepth(2);
    label(this, W / 2, 545, 'Tap a card to send a hero.\nAt the fork it picks a random lane.', 24, MUTED).setAlpha(0.6);
  }

  private tryPlay(slot: number) {
    if (!playCard(this.state, 0, slot)) toast(this, 'Not enough chili');
  }

  /** The road: one path out of each stall, splitting into 3 lanes. Drawn once. */
  private drawRoads() {
    const g = this.add.graphics();
    for (const width of [ROAD_W + 10, ROAD_W]) {
      const color = width > ROAD_W ? 0x0d0a1a : C.panelLight;
      for (let lane = 0; lane < 3; lane++) {
        const pts = [0, FORK, FORK + BEND, LANE_LENGTH - FORK - BEND, LANE_LENGTH - FORK, LANE_LENGTH].map(
          (p) => new Phaser.Math.Vector2(posToX(lane, p), posToY(p)),
        );
        g.lineStyle(width, color, 1);
        g.strokePoints(pts);
        g.fillStyle(color, 1);
        pts.forEach((pt) => g.fillCircle(pt.x, pt.y, width / 2));
      }
    }
    // Fork markers
    for (const p of [FORK, LANE_LENGTH - FORK]) {
      g.fillStyle(C.accent, 0.9);
      g.fillCircle(W / 2, posToY(p), 10);
    }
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
    const replayHash = placeholderHash({ seed: s.seed, deck: session.deck, opponent: opponent?.address ?? 'pve', inputs: s.inputs });
    this.scene.start('Result', { won, stallHp: [...s.stallHp], replayHash });
  }

  private draw() {
    const s = this.state;
    const g = this.g;
    g.clear();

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
      const x = posToX(u.lane, u.pos) + ((u.id % 3) - 1) * 16;
      const y = posToY(u.pos);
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
    const key = `${s.hands[0].join(',')}|${chili}`;
    if (key !== this.handKey) {
      this.handKey = key;
      this.cards.forEach((c) => c.destroy());
      this.cards = s.hands[0].map((heroId, i) =>
        heroCard(this, 90 + i * 150, 1160, heroId, {
          w: 140,
          h: 200,
          dim: HEROES[heroId].cost > chili,
          onClick: () => this.tryPlay(i),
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
