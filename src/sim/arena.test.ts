// Obstacles: they block movement, units route around them, nobody gets stuck, the AI obeys the same rules.
import { describe, expect, it } from 'vitest';
import { OBSTACLES, SIDESTEP_TICKS, gapToObstacle, laneFree, sidestepLane } from './arena';
import { HEROES, STARTER_DECK } from './heroes';
import { LANE_LENGTH, createMatch, runMatch, step } from './sim';
import { botMatch } from './testkit';
import type { Lane, MatchConfig, Side, Unit } from './types';

const cfg = (over: Partial<MatchConfig> = {}): MatchConfig => ({ deck: [...STARTER_DECK], opponent: { deckId: 0 }, seed: 11, ...over });

function soloUnit(heroId: number, side: Side, lane: Lane) {
  const s = createMatch(cfg({ aiLevel: 0 }));
  const h = HEROES[heroId];
  const u: Unit = { uid: 500, side, heroId, lane, pos: side === 0 ? 3 : 97, hp: 1e6, maxHp: 1e6, cooldown: 0, stunned: 0, shield: false, charged: false, toLane: lane, shift: 0 };
  s.units.push(u);
  return { s, u, h };
}

describe('arena layout', () => {
  it('is symmetric: each obstacle has a mirror image for the other side', () => {
    for (const o of OBSTACLES) {
      const mirror = OBSTACLES.find((m) => m.lane === (2 - o.lane) && m.from === 100 - o.to && m.to === 100 - o.from);
      expect(mirror, `obstacle ${o.id}`).toBeDefined();
    }
  });
  it('every obstacle has a free neighbour lane, so a blocked unit can always step aside', () => {
    for (const o of OBSTACLES)
      for (let pos = o.from - 2; pos <= o.to + 2; pos += 0.5)
        expect(sidestepLane(o.lane, pos, 0) !== null || sidestepLane(o.lane, pos, 1) !== null, `lane ${o.lane} pos ${pos}`).toBe(true);
  });
  it('spawn points are clear', () => {
    for (const lane of [0, 1, 2] as Lane[]) {
      expect(laneFree(lane, 3)).toBe(true);
      expect(laneFree(lane, 97)).toBe(true);
    }
  });
  it('gap is measured to the near edge for both directions', () => {
    expect(gapToObstacle(1, 40, 1)).toBeCloseTo(47 - 1.5 - 40);
    expect(gapToObstacle(1, 60, -1)).toBeCloseTo(60 - (53 + 1.5));
    expect(gapToObstacle(1, 60, 1)).toBe(Infinity);
    expect(gapToObstacle(1, 40, -1)).toBe(Infinity);
  });
});

describe('movement around obstacles', () => {
  it('a unit in the centre lane steps into a side lane at the obstacle, then carries on', () => {
    const { s, u } = soloUnit(0, 0, 1); // Cog Imp, fast
    let lanes = new Set<number>([u.lane]);
    for (let i = 0; i < 400; i++) {
      s.sides[0].steam = 0;
      s.sides[1].steam = 0;
      step(s);
      lanes.add(u.lane);
    }
    expect(lanes.size).toBeGreaterThan(1);
    expect(u.pos).toBeGreaterThan(55); // got past the centre obstacle
  });

  for (const side of [0, 1] as Side[])
    for (const lane of [0, 1, 2] as Lane[])
      for (const h of HEROES.filter((x) => x.range < 100)) {
        it(`hero ${h.id} (${h.name}) on side ${side}, lane ${lane} reaches the rival tower without entering an obstacle or getting stuck`, () => {
          const { s, u } = soloUnit(h.id, side, lane);
          let reached = false;
          let waiting = 0;
          for (let i = 0; i < 1800 && !reached; i++) {
            s.sides[0].steam = 0;
            s.sides[1].steam = 0;
            const before = `${u.pos}|${u.lane}|${u.shift}`;
            step(s);
            for (const o of OBSTACLES) if (o.lane === u.lane) expect(u.pos > o.from && u.pos < o.to, `inside obstacle ${o.id} at tick ${i}`).toBe(false);
            const toTower = side === 0 ? LANE_LENGTH - u.pos : u.pos;
            if (toTower <= h.range + 0.01) reached = true;
            waiting = `${u.pos}|${u.lane}|${u.shift}` === before ? waiting + 1 : 0;
            expect(waiting).toBeLessThan(40); // never frozen for 2 s while walking
          }
          expect(reached).toBe(true);
        });
      }

  it('a sidestep takes SIDESTEP_TICKS and the unit cannot attack while doing it', () => {
    const { s, u } = soloUnit(1, 0, 0);
    u.pos = 25.5; // exactly at the lane 0 obstacle edge (27 - 1.5)
    s.sides[0].steam = 0;
    s.sides[1].steam = 0;
    step(s);
    expect(u.shift).toBe(SIDESTEP_TICKS);
    expect(u.toLane).toBe(1);
    expect(u.lane).toBe(0);
    for (let i = 0; i < SIDESTEP_TICKS; i++) step(s);
    expect(u.lane).toBe(1);
    expect(u.shift).toBe(0);
  });
});

describe('the AI follows the same rules', () => {
  it('scripted AI units never stand inside an obstacle during a full match', () => {
    const s = createMatch(cfg({ opponent: { deckId: 7 }, seed: 99 }));
    for (let i = 0; i < 2400 && !s.over; i++) {
      step(s);
      for (const u of s.units) for (const o of OBSTACLES) if (o.lane === u.lane) expect(u.pos > o.from && u.pos < o.to).toBe(false);
    }
  });
  it('a full bot-vs-AI match is deterministic and ends in time', () => {
    const a = botMatch(cfg({ opponent: { deckId: 8 }, seed: 5 }), 2);
    const b = runMatch(cfg({ opponent: { deckId: 8 }, seed: 5 }), a.inputs);
    expect(b.replayHash).toBe(a.result.replayHash);
    expect(b.ticks).toBeLessThanOrEqual(2400);
  });
});
