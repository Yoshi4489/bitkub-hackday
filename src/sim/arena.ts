// The battlefield: 3 lanes, symmetric obstacles, and the simple route around them.
// Pure data and helpers, part of the deterministic sim (no Phaser, no wallet).
//
//   pos 100  ---- rival Clocktower ----
//   pos  73  [boiler]   .    [boiler]       <- flank obstacles
//   pos  53  .       [gear]       .         <- centre obstacle
//   pos  27  [boiler]   .    [boiler]       <- mirrored for the other side
//   pos   0  ---- your Clocktower ----
//
// A unit that walks into an obstacle steps sideways into an adjacent lane that is free
// at that spot, then keeps walking (and stays in the new lane). Obstacles are staggered so
// at least one neighbour lane is always free, so nothing gets stuck. Both players and the
// scripted AI use exactly the same rule because it lives in sim.ts movement.
import type { Lane } from './types';

export type ObstacleKind = 'boiler' | 'gear';

export interface Obstacle {
  id: number;
  lane: Lane;
  from: number; // lane position where it starts (0 = your tower, 100 = rival tower)
  to: number;
  kind: ObstacleKind;
}

export const OBSTACLES: readonly Obstacle[] = [
  { id: 0, lane: 0, from: 27, to: 33, kind: 'boiler' },
  { id: 1, lane: 2, from: 27, to: 33, kind: 'boiler' },
  { id: 2, lane: 1, from: 47, to: 53, kind: 'gear' },
  { id: 3, lane: 0, from: 67, to: 73, kind: 'boiler' },
  { id: 4, lane: 2, from: 67, to: 73, kind: 'boiler' },
];

/** Units keep this far from an obstacle edge. */
export const OBSTACLE_MARGIN = 1.5;
/** Ticks a unit spends stepping sideways around an obstacle (0.4 s). It cannot act meanwhile. */
export const SIDESTEP_TICKS = 8;

const FREE_ZONE = OBSTACLE_MARGIN + 2; // a lane is "free" at pos if no obstacle is this close

/** True if a unit could stand at `pos` in `lane` without touching an obstacle. */
export function laneFree(lane: Lane, pos: number): boolean {
  for (const o of OBSTACLES) if (o.lane === lane && pos >= o.from - FREE_ZONE && pos <= o.to + FREE_ZONE) return false;
  return true;
}

/** How far a unit can still walk in `dir` (+1 toward 100, -1 toward 0) before an obstacle. Infinity if clear. */
export function gapToObstacle(lane: Lane, pos: number, dir: 1 | -1): number {
  let gap = Infinity;
  for (const o of OBSTACLES) {
    if (o.lane !== lane) continue;
    if (dir === 1 && pos <= o.to) gap = Math.min(gap, Math.max(0, o.from - OBSTACLE_MARGIN - pos));
    if (dir === -1 && pos >= o.from) gap = Math.min(gap, Math.max(0, pos - (o.to + OBSTACLE_MARGIN)));
  }
  return gap;
}

/** Lane to step into when blocked, or null if neither neighbour is free (wait). uid parity picks the order in the centre lane. */
export function sidestepLane(lane: Lane, pos: number, uid: number): Lane | null {
  const options: Lane[] = lane === 0 ? [1] : lane === 2 ? [1] : uid % 2 === 0 ? [0, 2] : [2, 0];
  for (const l of options) if (laneFree(l, pos)) return l;
  return null;
}
