// Team: the 8-slot battle deck, the PVP defense deck, and the hero collection.
// Tap a slot, then tap a hero in the collection to put it there.
import Phaser from 'phaser';
import { HEROES } from '../sim';
import { W, heroCard, showPlayerChanges, toast, withWallet } from '../ui/ui';
import { BG, CREAM, SOFT, background, box, btn, tabs, titleBar, txt } from '../ui/blackGold';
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
    background(this);
    titleBar(this, 'TEAM');

    const tab = (x: number, text: string, mode: 'battle' | 'defense') =>
      btn(this, x, 160, 210, 66, text, () => { this.editing = mode; this.slot = 0; this.render(); }, {
        size: 25, dark: this.editing !== mode,
      });
    tab(125, 'Battle deck', 'battle');
    tab(345, 'Defense deck', 'defense');
    btn(this, 580, 160, 230, 66, 'Save defense', () => this.saveDefense(), {
      size: 24,
      enabled: this.editing === 'defense' && Boolean(player.account?.hasAccount) &&
        !player.busy && this.defense.every((id) => ownedHeroes().includes(id)),
    });

    // 8 slots in two rows, on a yellow-framed tray
    box(this, W / 2, 400, W - 30, 380, BG.plate, 22, BG.yellow, 3, 0.9);
    this.deck.forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 300 + Math.floor(i / 4) * 190, heroId, {
        w: 140, h: 170, selected: i === this.slot,
        onClick: () => { this.slot = i; this.render(); },
      });
    });
    const avg = this.deck.reduce((sum, h) => sum + HEROES[h].cost, 0) / this.deck.length;
    txt(this, W / 2, 620, `${this.editing === 'battle' ? 'Battle' : 'Defense'} deck  ·  avg steam ${avg.toFixed(1)}`, 24, '#ffc400', { head: true });
    txt(this, W / 2, 662, player.error || this.info, 22, CREAM, { wrap: W - 60 });

    // Collection
    ownedHeroes().forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 765 + Math.floor(i / 4) * 135, heroId, {
        w: 140, h: 125,
        onClick: () => this.place(heroId),
      });
    });
    if (player.address) btn(this, W / 2, 1126, 330, 52, player.loading ? 'Refreshing heroes…' : 'Refresh heroes',
      () => { void refreshPlayer(); }, { size: 22, dark: true, enabled: !player.loading && !player.busy });

    tabs(this, 'Team');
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
