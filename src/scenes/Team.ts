// Team: the 8-slot battle deck, the PVP defense deck, and the hero collection.
// Tap a slot, then tap a hero in the collection to put it there.
import Phaser from 'phaser';
import { HEROES } from '../sim';
import { C, MUTED, W, button, header, heroCard, label, showPlayerChanges, tabBar, toast, withWallet } from '../ui/ui';
import { player, refreshPlayer, saveDefense } from '../store/player';
import { ownedHeroes, session } from '../store/session';

export class Team extends Phaser.Scene {
  private editing: 'battle' | 'defense' = 'battle';
  private slot = 0;
  private defense: number[] = [];
  private info = 'Tap a slot, then a hero';
  private dirty = false;
  private wallet = player.address;

  constructor() {
    super('Team');
  }

  create(data?: { reward?: number }) {
    this.editing = 'battle';
    this.slot = 0;
    this.wallet = player.address;
    this.dirty = false;
    this.refreshDefense();
    const reward = data?.reward === undefined ? undefined : HEROES[data.reward];
    this.info = reward ? `Tap a slot, then ${reward.name} to add it` : 'Tap a slot, then a hero';
    this.render();
    showPlayerChanges(this, () => {
      if (this.wallet !== player.address) {
        this.wallet = player.address;
        this.dirty = false;
        this.info = 'Tap a slot, then a hero';
      }
      this.refreshDefense();
      this.render();
    });
    if (player.address) void refreshPlayer();
  }

  private refreshDefense() {
    if (!this.dirty) this.defense = player.account?.hasDefenseDeck ? [...player.account.defenseDeck] : [...session.deck];
  }

  private get deck() {
    return this.editing === 'battle' ? session.deck : this.defense;
  }

  private render() {
    this.children.removeAll(true);
    header(this, 'Team');

    const tab = (x: number, text: string, mode: 'battle' | 'defense') =>
      button(this, x, 160, text, () => { this.editing = mode; this.slot = 0; this.render(); }, {
        w: 210, h: 70, size: 26, color: this.editing === mode ? C.accent : C.panelLight,
      });
    tab(125, 'Battle deck', 'battle');
    tab(345, 'Defense deck', 'defense');
    button(this, 580, 160, 'Save defense', () => this.saveDefense(), {
      w: 230, h: 70, size: 24, color: C.good,
      enabled: this.editing === 'defense' && Boolean(player.account?.hasAccount) &&
        !player.busy && this.defense.every((id) => ownedHeroes().includes(id)),
    });

    // 8 slots in two rows
    this.deck.forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 300 + Math.floor(i / 4) * 190, heroId, {
        w: 140, h: 170, selected: i === this.slot,
        onClick: () => { this.slot = i; this.render(); },
      });
    });
    const avg = this.deck.reduce((sum, h) => sum + HEROES[h].cost, 0) / this.deck.length;
    label(this, W / 2, 590, `${this.editing === 'battle' ? 'Battle' : 'Defense'} deck  ·  avg steam ${avg.toFixed(1)}`, 24, MUTED);
    label(this, W / 2, 650, player.error || this.info, 23);

    // Collection
    ownedHeroes().forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 750 + Math.floor(i / 4) * 135, heroId, {
        w: 140, h: 125,
        onClick: () => this.place(heroId),
      });
    });
    if (player.address) button(this, W / 2, 1123, player.loading ? 'Refreshing heroes…' : 'Refresh heroes',
      () => { void refreshPlayer(); }, { w: 330, h: 57, size: 23, enabled: !player.loading && !player.busy, color: C.panelLight });

    tabBar(this, 'Team');
  }

  private place(heroId: number) {
    this.deck[this.slot] = heroId;
    if (this.editing === 'defense') this.dirty = true;
    const h = HEROES[heroId];
    this.info = `${h.name} · ${h.cost} steam · ${h.hp} HP · ${h.traitText}`;
    this.slot = (this.slot + 1) % 8;
    this.render();
  }

  private async saveDefense() {
    if (!player.account?.hasAccount) return toast(this, 'Create an account first.');
    const ok = await withWallet(this, () => saveDefense(this.defense));
    if (!this.scene.isActive()) return;
    if (ok) {
      this.dirty = false;
      this.info = 'Defense deck saved on KUB';
    }
    this.render();
  }
}
