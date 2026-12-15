// Scripted opponent decks (3 per arena) and bot decks that fill the PVP list.
export interface ScriptedDeck {
  id: number;
  name: string;
  arena: number; // 0 Gear Alley, 1 Canal Foundry, 2 Brass Quarter, 3 Grand Clockworks
  heroes: number[]; // 8 hero ids
  aiLevel: number; // 0 easy, 1 normal, 2 hard
}

export const ARENAS = [
  { id: 0, name: 'Gear Alley', minTrophies: 0 },
  { id: 1, name: 'Canal Foundry', minTrophies: 300 },
  { id: 2, name: 'Brass Quarter', minTrophies: 700 },
  { id: 3, name: 'Grand Clockworks', minTrophies: 1200 },
] as const;

export function arenaFor(trophies: number): number {
  let a = 0;
  for (const ar of ARENAS) if (trophies >= ar.minTrophies) a = ar.id;
  return a;
}

export const SCRIPTED_DECKS: readonly ScriptedDeck[] = [
  { id: 0, name: 'Spare Parts', arena: 0, heroes: [0, 0, 1, 2, 2, 3, 7, 0], aiLevel: 0 },
  { id: 1, name: 'Boiler Wall', arena: 0, heroes: [1, 0, 2, 3, 0, 0, 2, 7], aiLevel: 0 },
  { id: 2, name: 'Amber Pack', arena: 0, heroes: [7, 7, 0, 0, 2, 3, 4, 1], aiLevel: 1 },
  { id: 3, name: 'Steam Rush', arena: 1, heroes: [5, 0, 2, 3, 4, 7, 1, 0], aiLevel: 1 },
  { id: 4, name: 'Plate Line', arena: 1, heroes: [4, 4, 1, 2, 3, 5, 7, 0], aiLevel: 1 },
  { id: 5, name: 'Piston Push', arena: 1, heroes: [6, 1, 2, 3, 0, 7, 4, 2], aiLevel: 1 },
  { id: 6, name: 'Vesper Raid', arena: 2, heroes: [8, 8, 0, 7, 2, 5, 3, 1], aiLevel: 1 },
  { id: 7, name: 'Foundry Guard', arena: 2, heroes: [9, 1, 3, 2, 4, 6, 0, 7], aiLevel: 2 },
  { id: 8, name: 'Splash Works', arena: 2, heroes: [5, 5, 2, 3, 6, 1, 0, 8], aiLevel: 2 },
  { id: 9, name: 'Royal Workshop', arena: 3, heroes: [10, 2, 2, 3, 6, 4, 0, 7], aiLevel: 2 },
  { id: 10, name: 'Grand Procession', arena: 3, heroes: [11, 1, 3, 2, 0, 7, 5, 4], aiLevel: 2 },
  { id: 11, name: 'Clockworks Gala', arena: 3, heroes: [10, 11, 9, 8, 6, 3, 2, 0], aiLevel: 2 },
];

export function scriptedDeck(id: number): ScriptedDeck {
  const d = SCRIPTED_DECKS[id];
  if (!d) throw new Error(`Unknown scripted deck ${id}`);
  return d;
}

/** Pick a scripted deck for an arena, deterministic from a number (e.g. a seed). */
export function deckForArena(arena: number, pick: number): ScriptedDeck {
  const pool = SCRIPTED_DECKS.filter((d) => d.arena === arena);
  return pool[Math.abs(pick) % pool.length];
}

/** Bot decks shown in the PVP opponent list when fewer than 5 real players exist. */
export const BOT_DEFENSES: readonly { name: string; trophies: number; deck: number[] }[] = [
  { name: 'Tinker Som (bot)', trophies: 120, deck: [0, 1, 2, 3, 4, 7, 0, 2] },
  { name: 'Mechanic Lek (bot)', trophies: 340, deck: [1, 1, 3, 4, 5, 2, 7, 0] },
  { name: 'Night Shift (bot)', trophies: 760, deck: [8, 6, 2, 3, 0, 7, 5, 1] },
  { name: 'Lamplighter (bot)', trophies: 1250, deck: [10, 9, 6, 3, 2, 0, 4, 7] },
  { name: 'Clockmaster (bot)', trophies: 1500, deck: [11, 10, 8, 3, 2, 0, 7, 1] },
];
