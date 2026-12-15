import { describe, expect, it } from 'vitest';
import { STARTER_HEROES } from '../sim';
import { MAX_DECKS, NAME_MAX, TEMPLATES, cleanName, deckProblem, loadBook, saveBook } from './decks';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('custom decks', () => {
  it('starter templates are valid with only the free heroes', () => {
    for (const t of TEMPLATES) expect(deckProblem(t.heroes, STARTER_HEROES)).toBeNull();
  });
  it('rejects wrong size, repeats, unknown heroes and heroes you do not own', () => {
    expect(deckProblem([0, 1, 2], STARTER_HEROES)).toMatch(/needs 4 to 8/);
    expect(deckProblem([0, 1, 2, 3, 4, 7, 1, 2, 3], STARTER_HEROES)).toMatch(/needs 4 to 8/);
    expect(deckProblem([0, 1, 2, 3, 4, 7, 0], STARTER_HEROES)).toMatch(/only be in a deck once/);
    expect(deckProblem([0, 1, 2, 99], STARTER_HEROES)).toMatch(/Unknown/);
    expect(deckProblem([0, 1, 2, 11], STARTER_HEROES)).toMatch(/own/);
    expect(deckProblem([0, 1, 2, 11], [...STARTER_HEROES, 11])).toBeNull();
  });
  it('allows 4 to 8 different heroes, and the same hero in different decks', () => {
    expect(deckProblem([0, 1, 2, 3], STARTER_HEROES)).toBeNull();
    expect(deckProblem([0, 1, 2, 3, 4, 7], STARTER_HEROES)).toBeNull();
    expect(deckProblem([0, 7, 2, 3], STARTER_HEROES)).toBeNull(); // 0, 2, 3 are also in the deck above
  });
  it('saves and reloads up to five decks per wallet', () => {
    const s = mem();
    const book = loadBook(s, '0xA');
    expect(book.decks).toHaveLength(MAX_DECKS);
    book.decks[4] = { name: 'Mine', heroes: [...TEMPLATES[0].heroes] };
    book.active = 4;
    saveBook(book, s, '0xA');
    expect(loadBook(s, '0xa').decks[4]?.name).toBe('Mine'); // address case does not matter
    expect(loadBook(s, '0xa').active).toBe(4);
    expect(loadBook(s, '0xB').decks.every((d) => d === null)).toBe(true); // other wallet is separate
  });
  it('ignores corrupt storage and points active at nothing when its deck is gone', () => {
    const s = mem();
    s.setItem('bhd.decks.guest', '{not json');
    expect(loadBook(s, null).active).toBe(-1);
    s.setItem('bhd.decks.guest', JSON.stringify({ active: 2, decks: [{ name: 'x', heroes: [1, 2] }, null, null] }));
    const b = loadBook(s, null);
    expect(b.decks[0]).toBeNull(); // too small is dropped
    expect(b.active).toBe(-1);
  });
  it('trims names to 16 characters and falls back when blank', () => {
    expect(cleanName('  a   very   long deck name here ', 'x')).toHaveLength(NAME_MAX);
    expect(cleanName('   ', 'Deck 3')).toBe('Deck 3');
  });
});
