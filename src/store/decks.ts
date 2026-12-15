// Saved battle decks: up to 5 named decks of 4 to 8 different heroes, kept in localStorage per wallet.
// A hero can be in several decks but only once inside one deck, and you must own every hero.
// No Phaser here. There is no defense deck in the UI any more (the contract still stores old ones).
import { DECK_SIZE, HAND_SIZE, STARTER_DECK, validateDeck } from '../sim';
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
  { name: 'Rush', heroes: [0, 7, 2, 3, 4] }, // cheap and fast
  { name: 'Fortress', heroes: [1, 4, 3, 7, 0, 2] }, // tanky and steady
];

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const keyFor = (account: string | null) => `bhd.decks.${(account ?? 'guest').toLowerCase()}`;

const empty = (): DeckBook => ({ decks: Array(MAX_DECKS).fill(null), active: -1 });

/** Why this deck can't be used, or null. `owned` defaults to the current wallet's heroes. */
export function deckProblem(heroes: readonly number[], owned: readonly number[] = ownedHeroes()): string | null {
  const bad = validateDeck(heroes);
  if (bad) return bad;
  if (new Set(heroes).size !== heroes.length) return 'A hero can only be in a deck once';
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
      // Stored data is untrusted: keep only well-formed decks of 4 to 8 integers.
      return d && typeof d.name === 'string' && Array.isArray(d.heroes) && d.heroes.length >= HAND_SIZE && d.heroes.length <= DECK_SIZE && d.heroes.every(Number.isInteger)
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
    session.deck.splice(0, session.deck.length, ...d.heroes); // session.deck is a per-wallet array, so change it in place
    return d;
  }
  session.deck.splice(0, session.deck.length, ...STARTER_DECK);
  return null;
}
