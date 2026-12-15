// Result: win or loss, match statistics, rewards (trophies and chests), and saving ranked results in one transaction.
import Phaser from 'phaser';
import { C, MUTED, TEXT, W, button, fadeIn, fadeTo, label, toast, withWallet } from '../ui/ui';
import { drawGear } from '../ui/fx';
import { chain } from '../store/chain-stub';
import { session, trophyDelta } from '../store/session';
import { chestInfo, chestsForWin, winsToNextChest } from '../store/chests';

type ResultData = {
  won: boolean;
  reason: 'tower' | 'time';
  towerHp: [number, number];
  seconds: number;
  replayHash: `0x${string}`;
  replay: string;
  stats: { deployed: number; kills: number; lost: number; damageDealt: number; towerDamage: number };
  arenaName: string;
  opponentName: string;
  rivalAddress: string | null;
};

export class Result extends Phaser.Scene {
  private data_!: ResultData;
  private chestNote = '';

  constructor() {
    super('Result');
  }

  create(data: ResultData) {
    this.data_ = data;
    fadeIn(this);
    if (session.mode !== 'practice') {
      session.pending.push({
        won: data.won,
        replayHash: data.replayHash,
        opponent: data.rivalAddress ?? '0x0000000000000000000000000000000000000000',
        pvp: session.mode === 'ranked-pvp',
        replay: data.replay, // the contract publishes it so anyone can re-run the match
      });
    }
    this.chestNote = this.previewChests();
    this.render();
  }

  /** What this match will earn once saved, using the same rule as the contract. */
  private previewChests(): string {
    let wins = chain.wins;
    let trophies = chain.trophies;
    let best = chain.bestTrophies;
    let earned: string[] = [];
    for (const r of session.pending) {
      trophies = Math.max(0, trophies + (r.won ? (r.pvp ? 40 : 30) : -20));
      earned = r.won ? chestsForWin(++wins, best, trophies).map((t) => chestInfo(t).name) : [];
      best = Math.max(best, trophies);
    }
    if (earned.length) return `🎁 ${earned.join(' + ')} when you save`;
    const n = winsToNextChest(wins);
    return `Next chest in ${n} ranked win${n > 1 ? 's' : ''}`;
  }

  private render(savedTx?: string) {
    this.children.removeAll(true);
    const { won, reason, towerHp, seconds, replayHash, stats, arenaName, opponentName } = this.data_;
    const accent = won ? 0xedbe73 : C.rival;

    // Banner: a gear behind the title, brass frame, ivory numbers
    const gear = this.add.graphics({ x: W / 2, y: 190 });
    drawGear(gear, 150, 14, C.sepia, C.brass, 0.35);
    this.tweens.add({ targets: gear, angle: 360, duration: 30000, repeat: -1 });
    const title = label(this, W / 2, 190, won ? 'VICTORY' : 'DEFEAT', 100, won ? '#ffd37a' : '#ff9d8a').setStroke('#16161a', 8).setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 450, ease: 'Back.easeOut' });
    label(this, W / 2, 280, reason === 'tower' ? (won ? 'Rival Clocktower destroyed' : 'Your Clocktower fell') : 'Time is up: the stronger tower wins', 26, TEXT);
    label(this, W / 2, 318, `${arenaName}  ·  vs ${opponentName}`, 22, MUTED);

    // Statistics
    this.add.rectangle(W / 2, 520, W - 60, 300, C.panel).setStrokeStyle(4, accent);
    const mm = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
    const rows: [string, string][] = [
      ['Match time', mm],
      ['Your tower', `${towerHp[0]} HP`],
      ['Rival tower', `${towerHp[1]} HP`],
      ['Heroes deployed', String(stats.deployed)],
      ['Rival heroes defeated', String(stats.kills)],
      ['Heroes lost', String(stats.lost)],
      ['Damage to rival heroes', String(stats.damageDealt)],
      ['Damage to rival tower', String(stats.towerDamage)],
    ];
    rows.forEach(([k, v], i) => {
      const col = i % 2;
      const y = 410 + Math.floor(i / 2) * 62;
      label(this, 60 + col * 320, y, k, 20, MUTED).setOrigin(0, 0.5);
      label(this, 60 + col * 320, y + 26, v, 30, TEXT).setOrigin(0, 0.5);
    });

    // Rewards
    this.add.rectangle(W / 2, 745, W - 60, 150, C.panel).setStrokeStyle(2, C.panelLight);
    if (session.mode === 'practice') {
      label(this, W / 2, 745, 'Practice match: no trophies or chests.\nPlay ranked to earn rewards.', 26, MUTED);
    } else {
      const d = trophyDelta(session.mode, won);
      label(this, W / 2, 705, `${d >= 0 ? '+' : ''}${d} trophies`, 40, d >= 0 ? '#ffd37a' : '#ff9d8a');
      if (this.chestNote) label(this, W / 2, 755, this.chestNote, 24, won ? '#a5d6a7' : MUTED);
      label(this, W / 2, 797, `Replay ${replayHash.slice(0, 18)}…`, 18, MUTED);
    }

    let y = 880;
    if (session.pending.length) {
      const n = session.pending.length;
      button(this, W / 2, y, `Save ${n} result${n > 1 ? 's' : ''} to KUB`, () => this.save(), { w: 560 });
      label(this, W / 2, y + 70, 'One transaction saves every unsaved match.', 22, MUTED);
      y += 150;
    } else if (savedTx) {
      label(this, W / 2, y, `Saved on KUB ✓\n${savedTx.slice(0, 22)}…`, 26, '#a5d6a7');
      y += 110;
    }
    button(this, W / 2, y, 'Play again', () => fadeTo(this, session.mode === 'ranked-pvp' ? 'Opponents' : 'Battle'), {
      w: 560,
      color: C.good,
    });
    button(this, W / 2, y + 100, 'Lobby', () => fadeTo(this, 'Lobby'), { w: 560, color: C.panelLight });
  }

  private async save() {
    const tx = await withWallet(this, () => chain.submitMatches(session.pending));
    if (!tx) return;
    session.pending = [];
    this.render(tx);
    toast(this, 'Results saved on KUB');
  }
}
