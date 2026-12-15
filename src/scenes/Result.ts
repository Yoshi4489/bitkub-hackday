import Phaser from 'phaser';
import type { Outcome } from '../game/modes';
import type { Address } from '../game/chainApi';
import { C, MUTED, TEXT, W, button, fadeIn, fadeTo, label, showPlayerChanges, withWallet } from '../ui/ui';
import { drawGear } from '../ui/fx';
import { connectPlayer, player, saveRankedResults, walletQueue } from '../store/player';
import { session } from '../store/session';

export type ResultData = {
  outcome: Outcome;
  wallet?: Address;
  stats: { deployed: number; kills: number; lost: number; damageDealt: number; towerDamage: number };
  arenaName: string;
  opponentName: string;
};

export class Result extends Phaser.Scene {
  private resultData!: ResultData;
  private savedTx = '';
  constructor() { super('Result'); }

  create(data: ResultData) {
    this.resultData = data;
    this.savedTx = '';
    fadeIn(this);
    this.render();
    showPlayerChanges(this, () => this.render());
  }

  private render() {
    this.tweens.killAll();
    this.children.removeAll(true);
    const { outcome, wallet, stats, arenaName, opponentName } = this.resultData;
    const { result, trophyDelta } = outcome;
    const { won, towerHp, replayHash } = result;
    const pending = wallet ? walletQueue(wallet).pending.length : 0;
    const canSave = Boolean(wallet && wallet === player.address && player.account?.hasAccount && !player.busy);
    const gear = this.add.graphics({ x: W / 2, y: 164 });
    drawGear(gear, 132, 14, C.sepia, C.brass, 0.35);
    this.tweens.add({ targets: gear, angle: 360, duration: 30000, repeat: -1 });
    label(this, W / 2, 161, won ? 'Victory!' : 'Defeat', 88, won ? '#ffd37a' : '#ff9d8a').setStroke('#16161a', 8);
    label(this, W / 2, 252, result.reason === 'tower' ? (won ? 'Rival Clocktower destroyed' : 'Your Clocktower fell') : 'Match time expired', 27);
    label(this, W / 2, 293, `${arenaName}  ·  vs ${opponentName}`, 22, MUTED);
    this.add.rectangle(W / 2, 484, W - 60, 306, C.panel).setStrokeStyle(4, won ? C.brass : C.rival);
    const seconds = Math.floor(result.seconds);
    const rows: [string, string][] = [
      ['Match time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`],
      ['Your Clocktower', `${towerHp[0]} HP`],
      ['Rival Clocktower', `${towerHp[1]} HP`],
      ['Heroes deployed', String(stats.deployed)],
      ['Rival heroes defeated', String(stats.kills)],
      ['Heroes lost', String(stats.lost)],
      ['Damage to rival heroes', String(stats.damageDealt)],
      ['Damage to rival tower', String(stats.towerDamage)],
    ];
    rows.forEach(([key, value], i) => {
      const x = 62 + (i % 2) * 327;
      const y = 371 + Math.floor(i / 2) * 65;
      label(this, x, y, key, 21, MUTED).setOrigin(0, 0.5);
      label(this, x, y + 28, value, 27, TEXT).setOrigin(0, 0.5);
    });
    if (outcome.mode === 'practice') {
      label(this, W / 2, 710, 'Practice has no on-chain rewards.', 26, MUTED);
    } else {
      label(this, W / 2, 682, `${trophyDelta > 0 ? '+' : ''}${trophyDelta} trophies before limits`, 29, '#edbe73');
      if (won && pending) label(this, W / 2, 724, 'Save the win to earn a chest if you have room.', 25, '#a5d6a7');
      label(this, W / 2, 766, `Replay ${replayHash.slice(0, 18)}…`, 20, MUTED);
    }
    if (pending) {
      button(this, W / 2, 842, `Save ${pending} ranked result${pending === 1 ? '' : 's'}`, () => this.save(), {
        w: 560, h: 73, enabled: canSave,
      });
      if (!canSave && !player.busy) {
        if (!player.address) button(this, W / 2, 930, 'Reconnect wallet', async () => {
          await withWallet(this, connectPlayer, 'Connecting wallet…');
          if (this.scene.isActive()) this.render();
        }, { w: 505, h: 65, color: C.panelLight });
        else label(this, W / 2, 910, 'Reconnect the wallet that played this match.', 23, MUTED);
      } else {
        label(this, W / 2, 904, 'Rewards appear after confirmation.', 23, MUTED);
      }
    } else if (this.savedTx) {
      label(this, W / 2, 841, `Saved on KUB\n${this.savedTx.slice(0, 22)}…`, 26, '#a5d6a7');
      const count = player.account?.chests;
      if (count !== undefined) label(this, W / 2, 910, `${count} of ${player.maxChests} chests available`, 24, MUTED);
    } else if (wallet) {
      label(this, W / 2, 842, 'No ranked results waiting to be saved.', 24, MUTED);
    }
    if (wallet) button(this, W / 2, 1030, 'View chests', () => fadeTo(this, 'Shop'), { w: 560, h: 72, color: C.good, enabled: !player.busy });
    button(this, 220, 1140, 'Play again', () => fadeTo(this, session.mode === 'pvp' ? 'Opponents' : 'Battle'), {
      w: 260, h: 76, color: C.accent, enabled: !player.busy && (outcome.mode === 'practice' || canSave),
    });
    button(this, 500, 1140, 'Lobby', () => fadeTo(this, 'Lobby'), { w: 260, h: 76, color: C.panelLight, enabled: !player.busy });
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
