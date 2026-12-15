// Team: up to 5 saved battle decks (create, rename, edit, delete, pick the one to play), the PVP
// defense deck, and the hero collection. Tap a slot, then tap a hero in the collection to put it there.
// Battle decks save automatically on every change (localStorage); the defense deck saves on KUB.
import Phaser from 'phaser';
import { STARTER_DECK } from '../sim';
import { HEROES } from '../ui/heroes';
import { C, MUTED, W, button, header, heroCard, label, tabBar, toast, withWallet } from '../ui/ui';
import { chain } from '../store/chain-stub';
import { ownedHeroes, session } from '../store/session';
import { MAX_DECKS, TEMPLATES, applyActiveDeck, cleanName, deckProblem, loadBook, saveBook, type DeckBook, type SavedDeck } from '../store/decks';

export class Team extends Phaser.Scene {
  private editing: 'battle' | 'defense' = 'battle';
  private slot = 0; // hero slot being edited (0..7)
  private pick = 0; // which of the 5 saved decks is open
  private book!: DeckBook;
  private defense: number[] = [];
  private info = 'Tap a slot, then a hero';

  constructor() {
    super('Team');
  }

  create() {
    this.editing = 'battle';
    this.slot = 0;
    this.book = loadBook();
    this.pick = Math.max(0, this.book.active);
    this.defense = chain.defenseDeck.length === 8 ? [...chain.defenseDeck] : [...STARTER_DECK];
    this.info = 'Tap a slot, then a hero';
    this.render();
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
    header(this, 'Team');

    const tab = (x: number, text: string, mode: 'battle' | 'defense') =>
      button(this, x, 160, text, () => { this.editing = mode; this.slot = 0; this.render(); }, {
        w: 210, h: 70, size: 26, color: this.editing === mode ? C.accent : C.panelLight,
      });
    tab(125, 'Battle decks', 'battle');
    tab(345, 'Defense deck', 'defense');
    button(this, 580, 160, 'Save defense', () => this.saveDefense(), {
      w: 230, h: 70, size: 24, color: C.good, enabled: this.editing === 'defense',
    });

    if (this.editing === 'battle') this.deckBar();

    const heroes = this.heroes;
    if (heroes) {
      heroes.forEach((heroId, i) => {
        heroCard(this, 120 + (i % 4) * 160, 347 + Math.floor(i / 4) * 154, heroId, {
          w: 140, h: 148, selected: i === this.slot,
          onClick: () => { this.slot = i; this.render(); },
        });
      });
      const avg = heroes.reduce((sum, h) => sum + HEROES[h].cost, 0) / heroes.length;
      const name = this.editing === 'battle' ? this.open!.name : 'Defense deck';
      label(this, W / 2, 600, `${name}  ·  avg steam ${avg.toFixed(1)}`, 24, MUTED);
      const problem = deckProblem(heroes);
      label(this, W / 2, 636, problem ?? this.info, 22, problem ? '#ff9d8a' : '#f2e6c9', W - 60);
    } else {
      this.emptySlot();
    }
    if (this.editing === 'battle' && this.open) this.actions();

    // Collection
    ownedHeroes().forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 812 + Math.floor(i / 4) * 134, heroId, {
        w: 140, h: 126,
        onClick: () => this.place(heroId),
      });
    });

    tabBar(this, 'Team');
  }

  /** Five deck slots. ★ marks the deck used for matches. */
  private deckBar() {
    for (let i = 0; i < MAX_DECKS; i++) {
      const d = this.book.decks[i];
      const text = d ? `${i === this.book.active ? '★ ' : ''}${d.name}` : '+ New';
      button(this, 76 + i * 142, 232, text, () => { this.pick = i; this.slot = 0; this.info = 'Tap a slot, then a hero'; this.render(); }, {
        w: 134, h: 62, size: 20, color: i === this.pick ? C.accent : d ? C.panelLight : C.panel,
      });
    }
  }

  /** Nothing saved in this slot yet: start from a blank copy of the starter deck or a template. */
  private emptySlot() {
    label(this, W / 2, 380, `Deck ${this.pick + 1} is empty`, 30);
    label(this, W / 2, 420, 'Start from a template, then change any hero', 22, MUTED);
    const make = (y: number, text: string, d: SavedDeck) =>
      button(this, W / 2, y, text, () => this.create_(d), { w: 520, h: 70, size: 26, color: C.panelLight });
    make(490, 'Rush: cheap and fast', TEMPLATES[0]);
    make(575, 'Fortress: tanky and steady', TEMPLATES[1]);
    make(660, 'Blank (starter heroes)', { name: `Deck ${this.pick + 1}`, heroes: [...STARTER_DECK] });
  }

  private create_(from: SavedDeck) {
    this.book.decks[this.pick] = { name: from.name, heroes: [...from.heroes] };
    if (this.book.active < 0) this.book.active = this.pick; // the first deck you make is the one you play
    this.commit();
    this.render();
  }

  private actions() {
    const d = this.open!;
    const inUse = this.book.active === this.pick;
    button(this, 110, 700, 'Rename', () => this.rename(), { w: 170, h: 60, size: 24, color: C.panelLight });
    button(this, 300, 700, 'Delete', () => this.remove(), { w: 170, h: 60, size: 24, color: C.rival });
    button(this, 560, 700, inUse ? 'In use ✓' : 'Use this deck', () => this.use(d), { w: 250, h: 60, size: 24, color: C.good, enabled: !inUse });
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
    const h = HEROES[heroId];
    this.info = `${h.name} (${h.rarity}): ${h.cost} steam, ${h.hp} HP, ${h.atk} atk. ${h.trait}`;
    this.slot = (this.slot + 1) % 8;
    if (this.editing === 'battle') this.commit();
    this.render();
  }

  private async saveDefense() {
    if (!chain.hasAccount) return toast(this, 'Create an account first (Lobby → Ranked)');
    const problem = deckProblem(this.defense);
    if (problem) return toast(this, problem);
    const ok = await withWallet(this, () => chain.setDefenseDeck(this.defense).then(() => true));
    if (ok) toast(this, 'Defense deck saved on KUB');
  }
}
