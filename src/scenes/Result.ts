import Phaser from 'phaser';
import type { Outcome } from '../game/modes';
import type { Address } from '../game/chainApi';
import { C, MUTED, W, button, label, showPlayerChanges, withWallet } from '../ui/ui';
import { connectPlayer, player, saveRankedResults, walletQueue } from '../store/player';
import { session } from '../store/session';

type ResultData = { outcome: Outcome; wallet?: Address };

export class Result extends Phaser.Scene {
  private resultData!: ResultData;
  private savedTx = '';
  constructor() { super('Result'); }

  create(data: ResultData) {
    this.resultData = data;
    this.savedTx = '';
    this.render();
    showPlayerChanges(this, () => this.render());
  }

  private render() {
    this.children.removeAll(true);
    const { outcome, wallet } = this.resultData;
    const { result, trophyDelta } = outcome;
    const { won, towerHp, replayHash } = result;
    const pending = wallet ? walletQueue(wallet).pending.length : 0;
    const canSave = Boolean(wallet && wallet === player.address && player.account?.hasAccount && !player.busy);
    this.add.rectangle(W / 2, 329, W - 60, 420, C.panel).setStrokeStyle(4, won ? C.good : C.chili);
    label(this, W / 2, 196, won ? 'Victory!' : 'Defeat', 72, won ? '#a5d6a7' : '#ef9a9a');
    label(this, W / 2, 300, `Your Clocktower ${towerHp[0]}  ·  Rival ${towerHp[1]}`, 27);
    if (outcome.mode === 'practice') {
      label(this, W / 2, 390, 'Practice has no on-chain rewards.', 26, MUTED);
    } else {
      label(this, W / 2, 370, `${trophyDelta > 0 ? '+' : ''}${trophyDelta} trophies before limits`, 29, '#edbe73');
      if (won && pending) label(this, W / 2, 420, 'Save the win to earn a chest if you have room.', 25, '#a5d6a7');
      label(this, W / 2, 478, `Replay ${replayHash.slice(0, 18)}…`, 20, MUTED);
    }
    if (pending) {
      button(this, W / 2, 625, `Save ${pending} ranked result${pending === 1 ? '' : 's'}`, () => this.save(), {
        w: 560, enabled: canSave,
      });
      if (!canSave && !player.busy) {
        if (!player.address) button(this, W / 2, 727, 'Reconnect wallet', async () => {
          await withWallet(this, connectPlayer, 'Connecting wallet…');
          if (this.scene.isActive()) this.render();
        }, { w: 505, h: 65, color: C.panelLight });
        else label(this, W / 2, 710, 'Reconnect the wallet that played this match.', 23, MUTED);
      } else {
        label(this, W / 2, 710, 'Rewards appear after confirmation.', 23, MUTED);
      }
    } else if (this.savedTx) {
      label(this, W / 2, 620, `Saved on KUB\n${this.savedTx.slice(0, 22)}…`, 26, '#a5d6a7');
      const count = player.account?.chests;
      if (count !== undefined) label(this, W / 2, 710, `${count} of ${player.maxChests} chests available`, 24, MUTED);
    } else if (wallet) {
      label(this, W / 2, 625, 'No ranked results waiting to be saved.', 24, MUTED);
    }
    if (wallet) button(this, W / 2, 814, 'View chests', () => this.scene.start('Shop'), { w: 560, color: C.good, enabled: !player.busy });
    button(this, W / 2, 922, 'Play again', () => this.scene.start(session.mode === 'pvp' ? 'Opponents' : 'Battle'), {
      w: 560, color: C.accent, enabled: !player.busy && (outcome.mode === 'practice' || canSave),
    });
    button(this, W / 2, 1030, 'Lobby', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight, enabled: !player.busy });
  }

  private async save() {
    const wallet = this.resultData.wallet;
    if (!wallet) return;
    const hash = await withWallet(this, () => saveRankedResults(wallet), 'Waiting for the ranked result to confirm…');
    if (!this.scene.isActive()) return;
    if (hash) this.savedTx = hash;
    this.render();
  }
}
