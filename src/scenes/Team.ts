// Team: up to 5 saved battle decks (create, rename, edit, delete, pick the one to play), the PVP
// defense deck, and the hero collection. Tap a slot, then tap a hero in the collection to put it there.
// Battle decks save automatically on every change (localStorage, per wallet); the defense deck saves on KUB.
import Phaser from 'phaser';
import { HEROES, STARTER_DECK } from '../sim';
import { W, heroCard, showPlayerChanges, toast, withWallet } from '../ui/ui';
import { BG, CREAM, SOFT, background, box, btn, tabs, titleBar, txt } from '../ui/brass';
import { player, refreshPlayer, saveDefense } from '../store/player';
import { ownedHeroes, session } from '../store/session';
import { MAX_DECKS, TEMPLATES, applyActiveDeck, cleanName, deckProblem, loadBook, saveBook, type DeckBook, type SavedDeck } from '../store/decks';

export class Team extends Phaser.Scene {
  private editing: 'battle' | 'defense' = 'battle';
  private slot = 0; // hero slot being edited (0..7)
  private pick = 0; // which of the 5 saved decks is open
  private book!: DeckBook;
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
    this.loadDecks();
    this.refreshDefense();
    const reward = data?.reward === undefined ? undefined : HEROES[data.reward];
    this.info = reward ? `Tap a slot, then ${reward.name} to add it` : 'Tap a slot, then a hero';
    this.render();
    showPlayerChanges(this, () => {
      if (this.wallet !== player.address) {
        this.wallet = player.address;
        this.dirty = false;
        this.info = 'Tap a slot, then a hero';
        this.loadDecks();
      }
      this.refreshDefense();
      this.render();
    });
    if (player.address) void refreshPlayer();
  }

  private loadDecks() {
    this.book = loadBook();
    this.pick = Math.max(0, this.book.active);
    applyActiveDeck(this.book);
  }

  private refreshDefense() {
    if (!this.dirty) this.defense = player.account?.hasDefenseDeck ? [...player.account.defenseDeck] : [...STARTER_DECK];
  }

  private get open(): SavedDeck | null {
    return this.book.decks[this.pick];
  }
  private get heroes(): number[] | null {
    return this.editing === 'battle' ? this.open?.heroes ?? null : this.defense;
  }

  private commit() {
    saveBook(this.book);
    applyActiveDeck(this.book);
  }

  private render() {
    this.children.removeAll(true);
    background(this);
    titleBar(this, 'TEAM');

    const tab = (x: number, text: string, mode: 'battle' | 'defense') =>
      btn(this, x, 160, 210, 66, text, () => { this.editing = mode; this.slot = 0; this.render(); }, {
        size: 25, dark: this.editing !== mode,
      });
    tab(125, 'Battle decks', 'battle');
    tab(345, 'Defense deck', 'defense');
    btn(this, 580, 160, 230, 66, 'Save defense', () => this.saveDefense(), {
      size: 24,
      enabled: this.editing === 'defense' && Boolean(player.account?.hasAccount) &&
        !player.busy && this.defense.every((id) => ownedHeroes().includes(id)),
    });

    if (this.editing === 'battle') this.deckBar();

    const heroes = this.heroes;
    if (heroes) {
      box(this, W / 2, 427, W - 30, 316, BG.plate, 22, BG.brass, 3, 0.9);
      heroes.forEach((heroId, i) => {
        heroCard(this, 120 + (i % 4) * 160, 347 + Math.floor(i / 4) * 154, heroId, {
          w: 140, h: 148, selected: i === this.slot,
          onClick: () => { this.slot = i; this.render(); },
        });
      });
      const avg = heroes.reduce((sum, h) => sum + HEROES[h].cost, 0) / heroes.length;
      const name = this.editing === 'battle' ? this.open!.name : 'Defense deck';
      txt(this, W / 2, 600, `${name}  ·  avg steam ${avg.toFixed(1)}`, 24, '#EDBE73', { head: true });
      const problem = deckProblem(heroes);
      txt(this, W / 2, 636, player.error || problem || this.info, 22, problem || player.error ? '#ff9d8a' : CREAM, { wrap: W - 60 });
    } else {
      this.emptySlot();
    }
    if (this.editing === 'battle' && this.open) this.actions();

    // Collection
    ownedHeroes().forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 785 + Math.floor(i / 4) * 125, heroId, {
        w: 140, h: 112,
        onClick: () => this.place(heroId),
      });
    });
    if (player.address) btn(this, W / 2, 1123, 330, 57, player.loading ? 'Refreshing heroes…' : 'Refresh heroes',
      () => { void refreshPlayer(); }, { size: 23, enabled: !player.loading && !player.busy, dark: true });

    tabs(this, 'Team');
  }

  /** Five deck slots. ★ marks the deck used for matches. */
  private deckBar() {
    for (let i = 0; i < MAX_DECKS; i++) {
      const d = this.book.decks[i];
      const text = d ? `${i === this.book.active ? '★ ' : ''}${d.name}` : '+ New';
      btn(this, 76 + i * 142, 232, 134, 62, text, () => { this.pick = i; this.slot = 0; this.info = 'Tap a slot, then a hero'; this.render(); }, {
        size: 20, dark: i !== this.pick,
      });
    }
  }

  /** Nothing saved in this slot yet: start from a blank copy of the starter deck or a template. */
  private emptySlot() {
    txt(this, W / 2, 380, `Deck ${this.pick + 1} is empty`, 30, CREAM, { head: true });
    txt(this, W / 2, 420, 'Start from a template, then change any hero', 22, SOFT);
    const make = (y: number, text: string, d: SavedDeck) =>
      btn(this, W / 2, y, 520, 70, text, () => this.createDeck(d), { size: 26, dark: true });
    make(490, 'Rush: cheap and fast', TEMPLATES[0]);
    make(575, 'Fortress: tanky and steady', TEMPLATES[1]);
    make(660, 'Blank (starter heroes)', { name: `Deck ${this.pick + 1}`, heroes: [...STARTER_DECK] });
  }

  private createDeck(from: SavedDeck) {
    this.book.decks[this.pick] = { name: from.name, heroes: [...from.heroes] };
    if (this.book.active < 0) this.book.active = this.pick; // the first deck you make is the one you play
    this.commit();
    this.render();
  }

  private actions() {
    const d = this.open!;
    const inUse = this.book.active === this.pick;
    btn(this, 110, 695, 170, 60, 'Rename', () => this.rename(), { size: 24, dark: true });
    btn(this, 300, 695, 170, 60, 'Delete', () => this.remove(), { size: 24, dark: true });
    btn(this, 560, 695, 250, 60, inUse ? 'In use ✓' : 'Use this deck', () => this.use(d), { size: 24, enabled: !inUse });
  }

  private rename() {
    const d = this.open!;
    const next = window.prompt('Deck name (max 16 characters)', d.name);
    if (next === null) return;
    d.name = cleanName(next, d.name);
    this.commit();
    this.render();
  }

  private remove() {
    if (!window.confirm(`Delete "${this.open!.name}"? This cannot be undone.`)) return;
    this.book.decks[this.pick] = null;
    if (this.book.active === this.pick) this.book.active = this.book.decks.findIndex((d) => d && deckProblem(d.heroes) === null);
    this.commit();
    this.render();
  }

  private use(d: SavedDeck) {
    const problem = deckProblem(d.heroes);
    if (problem) return toast(this, problem);
    this.book.active = this.pick;
    this.commit();
    toast(this, `Playing with ${d.name}`);
    this.render();
  }

  private place(heroId: number) {
    const heroes = this.heroes;
    if (!heroes) return toast(this, 'Pick a template for this slot first');
    heroes[this.slot] = heroId;
    if (this.editing === 'defense') this.dirty = true;
    else this.commit();
    const h = HEROES[heroId];
    this.info = `${h.name} · ${h.cost} steam · ${h.hp} HP · ${h.traitText}`;
    this.slot = (this.slot + 1) % 8;
    this.render();
  }

  private async saveDefense() {
    if (!player.account?.hasAccount) return toast(this, 'Create an account first.');
    const problem = deckProblem(this.defense);
    if (problem) return toast(this, problem);
    const ok = await withWallet(this, () => saveDefense(this.defense));
    if (!this.scene.isActive()) return;
    if (ok) {
      this.dirty = false;
      this.info = 'Defense deck saved on KUB';
    }
    this.render();
  }
}
