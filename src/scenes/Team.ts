// Team: up to 5 saved battle decks (create, rename, edit, delete, pick the one to play) and the hero
// collection. A deck holds 4 to 8 different heroes: tap a hero below to add or remove it, or tap it in the deck.
// A hero can be in several decks but only once in each. Decks save automatically (localStorage, per wallet).
import Phaser from 'phaser';
import { DECK_SIZE, HAND_SIZE, HEROES, STARTER_DECK } from '../sim';
import { W, heroCard, showPlayerChanges, toast } from '../ui/ui';
import { BG, CREAM, SOFT, background, box, btn, tabs, titleBar, txt } from '../ui/brass';
import { player, refreshPlayer } from '../store/player';
import { ownedHeroes } from '../store/session';
import { MAX_DECKS, TEMPLATES, applyActiveDeck, cleanName, deckProblem, loadBook, saveBook, type DeckBook, type SavedDeck } from '../store/decks';

const HINT = 'Tap a hero below to add or remove it';

export class Team extends Phaser.Scene {
  private pick = 0; // which of the 5 saved decks is open
  private book!: DeckBook;
  private info = HINT;
  private wallet = player.address;

  constructor() {
    super('Team');
  }

  create(data?: { reward?: number }) {
    this.wallet = player.address;
    this.loadDecks();
    const reward = data?.reward === undefined ? undefined : HEROES[data.reward];
    this.info = reward ? `Tap ${reward.name} below to add it to a deck` : HINT;
    this.render();
    showPlayerChanges(this, () => {
      if (this.wallet !== player.address) {
        this.wallet = player.address;
        this.info = HINT;
        this.loadDecks();
      }
      this.render();
    });
    if (player.address) void refreshPlayer();
  }

  private loadDecks() {
    this.book = loadBook();
    this.pick = Math.max(0, this.book.active);
    applyActiveDeck(this.book);
  }

  private get open(): SavedDeck | null {
    return this.book.decks[this.pick];
  }

  private commit() {
    saveBook(this.book);
    applyActiveDeck(this.book);
  }

  private render() {
    this.children.removeAll(true);
    background(this);
    titleBar(this, 'TEAM');
    this.deckBar();

    const d = this.open;
    if (d) {
      box(this, W / 2, 390, W - 30, 316, BG.plate, 22, BG.brass, 3, 0.9);
      for (let i = 0; i < DECK_SIZE; i++) {
        const x = 120 + (i % 4) * 160, y = 312 + Math.floor(i / 4) * 154;
        const heroId = d.heroes[i];
        if (heroId === undefined) box(this, x, y, 140, 148, BG.black, 14, BG.sepia, 2, 0.6);
        else heroCard(this, x, y, heroId, { w: 140, h: 148, onClick: () => this.toggle(heroId) });
      }
      const avg = d.heroes.reduce((sum, h) => sum + HEROES[h].cost, 0) / d.heroes.length;
      txt(this, W / 2, 590, `${d.name}  ·  ${d.heroes.length}/${DECK_SIZE} heroes  ·  avg steam ${avg.toFixed(1)}`, 24, '#EDBE73', { head: true });
      const problem = deckProblem(d.heroes);
      txt(this, W / 2, 628, player.error || problem || this.info, 22, problem || player.error ? '#ff9d8a' : CREAM, { wrap: W - 60 });
      this.actions(d);
    } else {
      this.emptySlot();
    }

    // Collection: a blue frame marks heroes that are in the open deck.
    ownedHeroes().forEach((heroId, i) => {
      heroCard(this, 120 + (i % 4) * 160, 785 + Math.floor(i / 4) * 125, heroId, {
        w: 140, h: 112, selected: Boolean(d?.heroes.includes(heroId)),
        onClick: () => this.toggle(heroId),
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
      btn(this, 76 + i * 142, 165, 134, 62, text, () => { this.pick = i; this.info = HINT; this.render(); }, {
        size: 20, dark: i !== this.pick,
      });
    }
  }

  /** Nothing saved in this slot yet: start from a blank copy of the starter heroes or a template. */
  private emptySlot() {
    txt(this, W / 2, 330, `Deck ${this.pick + 1} is empty`, 30, CREAM, { head: true });
    txt(this, W / 2, 370, 'Start from a template, then add or remove heroes', 22, SOFT);
    const make = (y: number, text: string, d: SavedDeck) =>
      btn(this, W / 2, y, 520, 70, text, () => this.createDeck(d), { size: 26, dark: true });
    make(440, 'Rush: cheap and fast', TEMPLATES[0]);
    make(525, 'Fortress: tanky and steady', TEMPLATES[1]);
    make(610, 'Blank (6 starter heroes)', { name: `Deck ${this.pick + 1}`, heroes: [...new Set(STARTER_DECK)] });
  }

  private createDeck(from: SavedDeck) {
    const heroes = from.heroes.filter((h) => ownedHeroes().includes(h));
    this.book.decks[this.pick] = { name: from.name, heroes: heroes.length >= HAND_SIZE ? heroes : [...new Set(STARTER_DECK)] };
    if (this.book.active < 0) this.book.active = this.pick; // the first deck you make is the one you play
    this.commit();
    this.render();
  }

  private actions(d: SavedDeck) {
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

  /** Add the hero to the open deck, or take it out. One copy per deck, 4 to 8 heroes. */
  private toggle(heroId: number) {
    const d = this.open;
    if (!d) return toast(this, 'Pick a template for this slot first');
    const at = d.heroes.indexOf(heroId);
    if (at >= 0) {
      if (d.heroes.length <= HAND_SIZE) return toast(this, `A deck needs at least ${HAND_SIZE} heroes`);
      d.heroes.splice(at, 1);
    } else {
      if (d.heroes.length >= DECK_SIZE) return toast(this, `A deck holds at most ${DECK_SIZE} heroes. Tap one in the deck to remove it`);
      d.heroes.push(heroId);
      const h = HEROES[heroId];
      this.info = `${h.name} · ${h.cost} steam · ${h.hp} HP · ${h.traitText}`;
    }
    this.commit();
    this.render();
  }
}
