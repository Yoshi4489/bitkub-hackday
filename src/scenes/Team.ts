// Team: the 8-slot battle deck, the PVP defense deck, and the hero collection.
// Tap a slot, then tap a hero in the collection to put it there.
import Phaser from 'phaser';
import { HEROES } from './sim-placeholder';
import { C, MUTED, W, button, header, heroCard, label, tabBar, toast, withWallet } from '../ui/ui';
import { chain } from '../store/chain-stub';
import { ownedHeroes, session } from '../store/session';

export class Team extends Phaser.Scene {
  private editing: 'battle' | 'defense' = 'battle';
  private slot = 0;
  private defense: number[] = [];
  private info = 'Tap a slot, then a hero';

  constructor() {
    super('Team');
  }

  create() {
    this.editing = 'battle';
    this.slot = 0;
    this.defense = chain.defenseDeck.length === 8 ? [...chain.defenseDeck] : [...session.deck];
    this.info = 'Tap a slot, then a hero';
    this.render();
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
      w: 230, h: 70, size: 24, color: C.good, enabled: this.editing === 'defense',
    });

    // 8 slots in two rows
    this.deck.forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 300 + Math.floor(i / 4) * 190, heroId, {
        w: 140, h: 170, selected: i === this.slot,
        onClick: () => { this.slot = i; this.render(); },
      });
    });
    const avg = this.deck.reduce((sum, h) => sum + HEROES[h].cost, 0) / this.deck.length;
    label(this, W / 2, 600, `${this.editing === 'battle' ? 'Battle' : 'Defense'} deck  ·  avg chili ${avg.toFixed(1)}`, 24, MUTED);
    label(this, W / 2, 640, this.info, 22);

    // Collection
    ownedHeroes().forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 760 + Math.floor(i / 4) * 175, heroId, {
        w: 140, h: 160,
        onClick: () => this.place(heroId),
      });
    });

    tabBar(this, 'Team');
  }

  private place(heroId: number) {
    this.deck[this.slot] = heroId;
    const h = HEROES[heroId];
    this.info = `${h.name} (${h.rarity}): ${h.cost} chili, ${h.hp} HP, ${h.atk} atk. ${h.trait}`;
    this.slot = (this.slot + 1) % 8;
    this.render();
  }

  private async saveDefense() {
    if (!chain.hasAccount) return toast(this, 'Create an account first (Lobby → Ranked)');
    const ok = await withWallet(this, () => chain.setDefenseDeck(this.defense).then(() => true));
    if (ok) toast(this, 'Defense deck saved on KUB');
  }
}
