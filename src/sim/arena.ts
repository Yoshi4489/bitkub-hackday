// Navigation and deployment share the same bridge bounds as the battle preview.
import type { Lane, Placement, Side, Unit } from './types';

export const LANES: Lane[] = [0, 1];
export const laneForX = (x: number): Lane => x < 50 ? 0 : 1;
export const crossing = (lane: Lane): Placement => ({ x: lane === 0 ? 25 : 75, pos: 50 });
export const opponentTower = (side: Side): Placement => ({ x: 50, pos: side === 0 ? 100 : 0 });
export const distance = (a: Placement, b: Placement) =>
  Math.sqrt((a.x - b.x) ** 2 + (a.pos - b.pos) ** 2);

// Channel spans z ±34, deck spans x ±49 in the model. Leave room for feet.
const LOW = 45, HIGH = 55, HALF_DECK = 5;
const onDeck = (x: number, lane: Lane) => Math.abs(x - crossing(lane).x) <= HALF_DECK;
const channel = (pos: number) => pos > LOW && pos < HIGH;
export const walkable = (p: Placement) => p.x >= 0 && p.x <= 100 && p.pos >= 0 && p.pos <= 100
  && (!channel(p.pos) || onDeck(p.x, laneForX(p.x)));

export function validPlacement(p: Placement, lane: Lane, side: Side) {
  return Number.isFinite(p.x) && Number.isFinite(p.pos) && p.x >= 0 && p.x <= 100
    && p.pos >= (side === 0 ? 0 : 50) && p.pos <= (side === 0 ? 50 : 100)
    && laneForX(p.x) === lane;
}

// Keep a melee pair within the shortest attack range (8). Allies need more space.
function clear(p: Placement, side: Side, units: readonly Unit[], self?: Unit) {
  return units.every(u => u === self || u.hp <= 0 || distance(p,u) >= (u.side === side ? 9 : 7.4));
}

/** A water click moves to the near bank. Occupied points use the nearest free ring. */
export function deployment(p: Placement, lane: Lane, side: Side, units: readonly Unit[]): Placement | null {
  const base = walkable(p) ? p : { x: p.x, pos: side ? HIGH : LOW };
  if (clear(base, side, units)) return base;
  for (let r = 1; r <= 110; r++) {
    const n = 8 * r;
    let best: Placement | null = null;
    for (let i = 0; i < n; i++) {
      // Trace a square in integer offsets so replays don't depend on trig rounding.
      const edge = Math.floor(i / (2*r)), t = i % (2*r) - r;
      const x = base.x + [r, -t, -r, t][edge];
      const pos = base.pos + [t, r, -t, -r][edge];
      const q = {x, pos};
      if (validPlacement(q,lane,side) && walkable(q) && clear(q,side,units)
          && (!best || distance(base,q) < distance(base,best))) best = q;
    }
    if (best) return best;
  }
  return null;
}

/** Route to a bank first, then go straight down the deck before turning. */
export function pursue(p: Placement, lane: Lane, target: Placement, legacy = false): Placement {
  if ((p.pos <= LOW && target.pos <= LOW) || (p.pos >= HIGH && target.pos >= HIGH)) return target;
  const center = crossing(lane).x;
  // Use the full deck width so two allies can approach side by side.
  if (!legacy && onDeck(p.x, lane) && (p.pos < LOW || p.pos > HIGH)) {
    return { x: p.x, pos: p.pos <= LOW ? HIGH : LOW };
  }
  if (p.pos < LOW || p.pos > HIGH || !onDeck(p.x,lane)) {
    return { x: center, pos: p.pos < 50 ? LOW : HIGH };
  }
  if (channel(target.pos) && onDeck(target.x,lane)) return target;
  return { x: p.x, pos: target.pos > p.pos ? HIGH : LOW };
}

export const waypoint = (p: Placement, lane: Lane, side: Side) => pursue(p,lane,opponentTower(side));

/** Straight step, then progressively wider sidesteps. No displacement of a standing unit. */
export function advance(u: Unit, target: Placement, speed: number, units: readonly Unit[], legacy = false) {
  const gap = distance(u,target);
  if (!gap) return;
  const k = Math.min(1,speed/gap);
  const dx = (target.x-u.x)*k, dy = (target.pos-u.pos)*k;
  const tryStep = (x: number, pos: number) => {
    const p = {x, pos};
    if (!walkable(p) || !clear(p,u.side,units,u)) return false;
    u.x = x;
    u.pos = pos;
    return true;
  };
  // Leave room for an ally already lined up to cross. If the shoulder is
  // occupied too, fall through to normal steering instead of pushing anyone.
  if (!legacy && !channel(u.pos) && (target.pos === LOW || target.pos === HIGH)
      && !onDeck(u.x, u.lane)) {
    const yieldToAlly = units.some(a => a.side === u.side && a.hp > 0
      && onDeck(a.x, u.lane) && distance(a, u) < 10);
    if (yieldToAlly && tryStep(u.x - Math.sign(dx) * speed, u.pos)) return;
  }
  if (k === 1 ? tryStep(target.x,target.pos) : tryStep(u.x+dx, u.pos+dy)) return;
  const sign = u.uid % 2 ? 1 : -1;
  for (const turn of [sign,-sign]) {
    if (tryStep(u.x+(dx-turn*dy)*.7071, u.pos+(dy+turn*dx)*.7071)) return;
  }
  for (const turn of [sign,-sign]) {
    if (tryStep(u.x-turn*dy, u.pos+turn*dx)) return;
  }
}
