// Result: win or loss, stall HP, trophy change, and saving ranked results in one transaction.
import Phaser from 'phaser';
import { C, MUTED, W, button, label, toast, withWallet } from '../ui/ui';
import { chain } from '../store/chain-stub';
import { session, trophyDelta } from '../store/session';
import { chestInfo, chestsForWin, winsToNextChest } from '../store/chests';

type ResultData = { won: boolean; stallHp: [number, number]; replayHash: `0x${string}` };

export class Result extends Phaser.Scene {
  private data_!: ResultData;
  private chestNote = '';

  constructor() {
    super('Result');
  }

  create(data: ResultData) {
    this.data_ = data;
    if (session.mode !== 'practice') {
      session.pending.push({
        won: data.won,
        replayHash: data.replayHash,
        opponent: session.opponent?.address ?? '0x0000000000000000000000000000000000000000',
        pvp: session.mode === 'ranked-pvp',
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
    const { won, stallHp, replayHash } = this.data_;
    this.add.rectangle(W / 2, 330, W - 60, 420, C.panel).setStrokeStyle(4, won ? C.good : C.chili);
    label(this, W / 2, 200, won ? 'Victory!' : 'Defeat', 72, won ? '#a5d6a7' : '#ef9a9a');
    label(this, W / 2, 300, `Your stall ${stallHp[0]}  ·  Rival stall ${stallHp[1]}`, 28);

    if (session.mode === 'practice') {
      label(this, W / 2, 380, 'Practice match: nothing is saved.', 26, MUTED);
    } else {
      const d = trophyDelta(session.mode, won);
      label(this, W / 2, 365, `${d >= 0 ? '+' : ''}${d} trophies`, 32, '#ffcc80');
      if (this.chestNote) label(this, W / 2, 415, this.chestNote, 26, won ? '#a5d6a7' : MUTED);
      label(this, W / 2, 470, `Replay ${replayHash.slice(0, 18)}…`, 20, MUTED);
    }

    let y = 640;
    if (session.pending.length) {
      const n = session.pending.length;
      button(this, W / 2, y, `Save ${n} result${n > 1 ? 's' : ''} to KUB`, () => this.save(), { w: 560 });
      label(this, W / 2, y + 70, 'One transaction saves every unsaved match.', 22, MUTED);
      y += 170;
    } else if (savedTx) {
      label(this, W / 2, y, `Saved on KUB ✓\n${savedTx.slice(0, 22)}…`, 26, '#a5d6a7');
      y += 140;
    }
    button(this, W / 2, y, 'Play again', () => this.scene.start(session.mode === 'ranked-pvp' ? 'Opponents' : 'Battle'), {
      w: 560,
      color: C.good,
    });
    button(this, W / 2, y + 110, 'Lobby', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight });
  }

  private async save() {
    const tx = await withWallet(this, () => chain.submitMatches(session.pending));
    if (!tx) return;
    session.pending = [];
    this.render(tx);
    toast(this, 'Results saved on KUB');
  }
}
