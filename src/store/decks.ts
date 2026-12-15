// Saved battle decks: up to 5 named decks of 8 heroes, kept in localStorage per wallet.
// Rules are the existing ones (sim validateDeck: exactly 8 known heroes, duplicates allowed) plus
// "you must own every hero". No Phaser here. The on-chain defense deck is separate and unchanged.
import { DECK_SIZE, STARTER_DECK, validateDeck } from '../sim';
import { player } from './player';
import { ownedHeroes, session } from './session';

export const MAX_DECKS = 5;
export const NAME_MAX = 16;

export interface SavedDeck {
  name: string;
  heroes: number[];
}
export interface DeckBook {
  decks: (SavedDeck | null)[]; // always MAX_DECKS long, null = empty slot
  active: number; // index of the deck used for matches, -1 = none saved yet
}

/** Optional starters, built only from the 6 free heroes so anyone can use them. */
export const TEMPLATES: SavedDeck[] = [
  { name: 'Rush', heroes: [0, 0, 7, 7, 2, 2, 3, 4] }, // cheap and fast, avg 2.9 steam
  { name: 'Fortress', heroes: [1, 1, 4, 4, 3, 3, 2, 0] }, // tanky and steady
];

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const keyFor = (account: string | null) => `bhd.decks.${(account ?? 'guest').toLowerCase()}`;

const empty = (): DeckBook => ({ decks: Array(MAX_DECKS).fill(null), active: -1 });

/** Why this deck can't be used, or null. `owned` defaults to the current wallet's heroes. */
export function deckProblem(heroes: readonly number[], owned: readonly number[] = ownedHeroes()): string | null {
  const bad = validateDeck(heroes);
  if (bad) return bad;
  const missing = heroes.find((h) => !owned.includes(h));
  return missing === undefined ? null : `You don't own hero #${missing}`;
}

export function cleanName(name: string, fallback: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || fallback;
}

export function loadBook(store: Store = localStorage, account: string | null = player.address): DeckBook {
  try {
    const raw = JSON.parse(store.getItem(keyFor(account)) ?? 'null');
    if (!raw || !Array.isArray(raw.decks)) return empty();
    const decks = Array.from({ length: MAX_DECKS }, (_, i) => {
      const d = raw.decks[i];
      // Stored data is untrusted: keep only well-formed decks of 8 integers.
      return d && typeof d.name === 'string' && Array.isArray(d.heroes) && d.heroes.length === DECK_SIZE && d.heroes.every(Number.isInteger)
        ? { name: cleanName(d.name, `Deck ${i + 1}`), heroes: d.heroes as number[] }
        : null;
    });
    const active = Number.isInteger(raw.active) && decks[raw.active] ? raw.active : -1;
    return { decks, active };
  } catch {
    return empty();
  }
}

export function saveBook(book: DeckBook, store: Store = localStorage, account: string | null = player.address) {
  store.setItem(keyFor(account), JSON.stringify(book));
}

/** Put the active deck into the session for the next match. Falls back to the starter deck. */
export function applyActiveDeck(book: DeckBook = loadBook()): SavedDeck | null {
  const d = book.active >= 0 ? book.decks[book.active] : null;
  if (d && deckProblem(d.heroes) === null) {
    session.deck.splice(0, DECK_SIZE, ...d.heroes); // session.deck is a per-wallet array, so change it in place
    return d;
  }
  session.deck.splice(0, DECK_SIZE, ...STARTER_DECK);
  return null;
}
