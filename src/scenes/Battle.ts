import Phaser from 'phaser';
import { checkRankedDeck, finishMatch, startPractice, startPvp, startRankedPve, type Session } from '../game/modes';
import { ARENAS, HEROES, MAX_STEAM, TOWER_HP, arenaFor, getState, playCard, update, type Lane } from '../sim';
import { OBSTACLES, SIDESTEP_TICKS } from '../sim/arena';
import { player, playerChain, walletQueue } from '../store/player';
import { session } from '../store/session';
import { C, MUTED, W, button, heroCard, label, toast } from '../ui/ui';

const TOP = 200;
const BOTTOM = 875;
const laneX = (lane: Lane) => 125 + lane * 235;
const lanes: Lane[] = [0, 1, 2];

export class Battle extends Phaser.Scene {
  private match: Session | null = null;
  private entry = 0;
  private selected: number | null = null;
  private handKey = '';
  private cards: Phaser.GameObjects.Container[] = [];
  private units = new Map<number, Phaser.GameObjects.Image>();
  private graphics!: Phaser.GameObjects.Graphics;
  private timer!: Phaser.GameObjects.Text;
  private towers!: Phaser.GameObjects.Text;
  private steam!: Phaser.GameObjects.Text;
  private finished = false;

  constructor() { super('Battle'); }

  async create() {
    const entry = ++this.entry;
    this.match = null;
    this.selected = null;
    this.handKey = '';
    this.cards = [];
    this.units.clear();
    this.finished = false;
    const mode = session.mode;
    const deck = [...session.deck];
    const wallet = player.address;
    const arena = wallet ? arenaFor(player.account?.trophies ?? 0) : 0;
    const loading = label(this, W / 2, 640, 'Preparing match…', 32);
    button(this, 60, 45, 'Back', () => this.scene.start('Lobby'), { w: 94, h: 63, size: 24, color: C.panelLight });
    const active = () => this.scene.isActive() && entry === this.entry;
    let game: Session;
    try {
      if (mode === 'practice') {
        game = startPractice(deck, arena);
      } else {
        if (!wallet || !player.account?.hasAccount) throw new Error('Connect a ranked account to play.');
        const problem = await checkRankedDeck(playerChain(), deck);
        if (!active()) return;
        if (problem) throw new Error(problem);
        if (player.address !== wallet) throw new Error('Wallet changed. Start the match again.');
        if (mode === 'pvp' && !session.opponent) throw new Error('Choose a rival first.');
        game = mode === 'pvp' && session.opponent
          ? startPvp(deck, session.opponent, undefined, wallet)
          : startRankedPve(deck, player.account.trophies, undefined, wallet);
      }
    } catch (error) {
      if (active()) loading.setText((error as Error).message || 'Could not prepare the match.');
      return;
    }
    if (!active()) return;
    loading.destroy();

    const image = this.add.image(W / 2, (TOP + BOTTOM) / 2, `arena_${arena}`);
    image.setDisplaySize(W - 36, BOTTOM - TOP + 120).setAlpha(0.75);
    for (const lane of lanes) {
      const x = laneX(lane);
      const field = this.add.rectangle(x, (TOP + BOTTOM) / 2, 207, BOTTOM - TOP, 0x16161a, 0.22)
        .setStrokeStyle(2, 0xedbe73, 0.45).setInteractive({ useHandCursor: true });
      field.on('pointerup', (pointer: Phaser.Input.Pointer) => this.deploy(lane, pointer.worldY));
      label(this, x, 554, ['Left', 'Center', 'Right'][lane], 21).setAlpha(0.72);
    }
    for (const obstacle of OBSTACLES) {
      const x = laneX(obstacle.lane);
      const y = BOTTOM - ((obstacle.from + obstacle.to) / 200) * (BOTTOM - TOP);
      this.add.rectangle(x, y, 92, 42, 0x343338).setStrokeStyle(4, 0xbb8546);
      label(this, x, y, obstacle.kind === 'gear' ? 'Gear' : 'Boiler', 20, '#edbe73');
    }
    this.add.image(W / 2, TOP - 42, 'clocktower').setDisplaySize(108, 108);
    this.add.image(W / 2, BOTTOM + 21, 'clocktower').setDisplaySize(108, 108);
    this.graphics = this.add.graphics().setDepth(3);
    this.timer = label(this, W / 2, 45, '2:00', 40);
    label(this, W / 2, 92, `${ARENAS[arena].name} · ${game.opponentName}`, 24, MUTED);
    this.towers = label(this, W / 2, 983, '', 25);
    this.steam = label(this, 116, 1040, '', 26, '#edbe73');
    label(this, 455, 1040, 'Tap a card, then a lane on your half', 23, MUTED);
    this.match = game;
  }

  private deploy(lane: Lane, y: number) {
    if (!this.match || this.finished) return;
    if (this.selected === null) return toast(this, 'Pick a card first', 930);
    if (y < (TOP + BOTTOM) / 2) return toast(this, 'Deploy on your half of the field', 930);
    const id = getState(this.match.match).player.hand[this.selected];
    if (id === undefined) return;
    const result = playCard(this.match.match, id, lane);
    if (!result.ok) return toast(this, result.reason.replace(/chili/gi, 'steam'), 930);
    this.selected = null;
  }

  update(_time: number, delta: number) {
    const game = this.match;
    if (!game || this.finished) return;
    update(game.match, delta);
    this.draw(game);
    if (getState(game.match).over) {
      this.finished = true;
      const outcome = finishMatch(game, game.player ? walletQueue(game.player) : undefined);
      if (outcome) this.time.delayedCall(500, () => this.scene.start('Result', { outcome, wallet: game.player }));
    }
  }

  private draw(game: Session) {
    const view = getState(game.match);
    const g = this.graphics;
    g.clear();
    const alive = new Set<number>();
    for (const unit of view.units) {
      alive.add(unit.uid);
      const lanePosition = Phaser.Math.Linear(laneX(unit.lane), laneX(unit.toLane), 1 - unit.shift / SIDESTEP_TICKS);
      const x = lanePosition + (unit.side === 0 ? -24 : 24);
      const y = BOTTOM - viewUnitProgress(unit.progress) * (BOTTOM - TOP);
      let image = this.units.get(unit.uid);
      if (!image) {
        image = this.add.image(x, y, `hero_${unit.heroId}`).setDepth(2).setFlipX(unit.side === 1);
        image.setScale(77 / Math.max(image.width, image.height));
        this.units.set(unit.uid, image);
      }
      image.setPosition(x, y);
      g.fillStyle(0x16161a, 0.9).fillRect(x - 28, y - 42, 56, 6);
      g.fillStyle(unit.side === 0 ? 0x80db80 : 0xff806d).fillRect(x - 28, y - 42, 56 * unit.hp / unit.maxHp, 6);
    }
    for (const [uid, image] of this.units) {
      if (!alive.has(uid)) {
        image.destroy();
        this.units.delete(uid);
      }
    }
    g.lineStyle(3, 0xedbe73, 0.8).lineBetween(24, (TOP + BOTTOM) / 2, W - 24, (TOP + BOTTOM) / 2);
    const seconds = Math.ceil(view.timeLeft);
    this.timer.setText(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    this.towers.setText(`Your Clocktower ${view.player.towerHp}/${TOWER_HP}  ·  Rival ${view.enemy.towerHp}/${TOWER_HP}`);
    this.steam.setText(`Steam ${view.player.steam}/${MAX_STEAM}`);
    const key = `${view.player.hand.join(',')}|${this.selected}|${view.player.steam}`;
    if (key === this.handKey) return;
    this.handKey = key;
    this.cards.forEach((card) => card.destroy());
    this.cards = view.player.hand.map((id, i) => heroCard(this, 105 + i * 170, 1160, id, {
      w: 148, h: 172, selected: this.selected === i, dim: HEROES[id].cost > view.player.steam,
      onClick: () => { this.selected = this.selected === i ? null : i; },
    }));
  }
}

const viewUnitProgress = (progress: number) => Math.max(0, Math.min(1, progress));
