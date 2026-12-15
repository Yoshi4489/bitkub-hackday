// Hero info for the UI, read from the real sim (src/sim/heroes.ts) so names and stats never drift.
import { HEROES as SIM_HEROES } from '../sim';

export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';
export type Hero = {
  name: string;
  rarity: Rarity;
  cost: number;
  hp: number;
  atk: number;
  range: number;
  speed: number;
  trait: string;
  color: number; // fallback disc colour when a sprite is missing
};

const COLORS = [0xe0623a, 0xb98a5a, 0xc7a14a, 0x8fbf8a, 0x9a7b5c, 0x8fb7c4, 0x8c6f6a, 0xff9125, 0x7c6fa8, 0x4fa59a, 0xd9a0c0, 0x8a96a3];

export const HEROES: Hero[] = SIM_HEROES.map((h) => ({
  name: h.name,
  rarity: (h.rarity[0].toUpperCase() + h.rarity.slice(1)) as Rarity,
  cost: h.cost,
  hp: h.hp,
  atk: h.atk,
  range: h.range,
  speed: h.speed,
  trait: h.traitText,
  color: COLORS[h.id],
}));
