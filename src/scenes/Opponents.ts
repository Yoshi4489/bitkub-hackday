import Phaser from 'phaser';
import { loadPvpOpponents, type PvpOpponent } from '../game/modes';
import { player, playerChain } from '../store/player';
import { C, MUTED, W, button, header, label, showPlayerChanges } from '../ui/ui';
import { session } from '../store/session';

export class Opponents extends Phaser.Scene {
  private entry = 0;
  private rivals: PvpOpponent[] = [];
  private message = '';
  private retry = false;
  constructor() { super('Opponents'); }

  create() {
    ++this.entry;
    this.rivals = [];
    this.retry = false;
    showPlayerChanges(this, () => this.render());
    void this.loadRivals();
  }

  private async loadRivals() {
    const entry = this.entry;
    const address = player.address;
    this.message = 'Loading rivals…';
    this.retry = false;
    this.render();
    try {
      if (!address || !player.account?.hasAccount) throw new Error();
      const rivals = await loadPvpOpponents(playerChain(), address, player.account.trophies);
      if (entry !== this.entry || player.address !== address) return;
      this.rivals = rivals;
      this.message = rivals.length ? '' : 'No available rivals.';
    } catch {
      if (entry !== this.entry) return;
      this.message = 'Could not load rivals.';
      this.retry = true;
    }
    if (this.scene.isActive()) this.render();
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Pick a rival', 'Challenge their saved defense deck');
    if (!player.address) label(this, W / 2, 270, 'Reconnect your wallet from the Lobby.', 28, MUTED);
    else {
      if (this.message) label(this, W / 2, 270, this.message, 28, MUTED);
      if (this.retry) button(this, W / 2, 380, 'Retry', () => this.loadRivals());
      if (!player.account?.hasDefenseDeck) {
        label(this, W / 2, 163, 'Save a defense deck in Team so others can challenge you.', 22, '#edbe73');
      }
      this.rivals.slice(0, 6).forEach((rival, i) => {
        button(this, W / 2, 260 + i * 130,
          `${rival.name}${rival.bot ? ' (AI)' : ''}  ·  ${rival.trophies} trophies`,
          () => {
            session.mode = 'pvp';
            session.opponent = rival;
            this.scene.start('Battle');
          }, { w: 650, h: 100, size: 27, color: C.panelLight });
      });
    }
    button(this, W / 2, 1180, 'Back', () => this.scene.start('Lobby'), { w: 560, color: C.panelLight });
  }
}
