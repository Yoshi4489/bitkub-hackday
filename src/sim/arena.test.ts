import { describe, expect, it } from 'vitest';
import { LANES, crossing, distance, laneForX, opponentTower, waypoint, pursue, walkable } from './arena';
import { HEROES, STARTER_DECK } from './heroes';
import { canPlay, createMatch, playerPlay, runMatch, step } from './sim';
import { canonicalReplay, parseReplay } from './hash';
import { verifyReplay } from './verify';
import { botMatch } from './testkit';
import type { MatchConfig, Side, Unit } from './types';

const cfg = (over: Partial<MatchConfig> = {}): MatchConfig => ({ deck: [...STARTER_DECK], opponent: { deckId: 0 }, seed: 11, ...over });

describe('two unobstructed crossings', () => {
  for (const side of [0, 1] as Side[]) for (const lane of LANES) for (const h of HEROES) {
    it(`hero ${h.id} on side ${side}, lane ${lane} crosses and reaches attack range`, () => {
      const s = createMatch(cfg());
      const u: Unit = { uid: 500, side, heroId:h.id, lane, pos:side ? 88 : 12, x:lane ? 94 : 6,
        hp:1e6, maxHp:1e6, cooldown:0, stunned:0, shield:false, charged:false };
      s.units.push(u);
      let crossed = false;
      for (let i=0; i<1600 && distance(u, opponentTower(side)) > h.range; i++) {
        s.sides[0].steam = s.sides[1].steam = 0;
        const previous = {x:u.x, pos:u.pos};
        step(s);
        if (Math.abs(u.pos - 50) < .5 && laneForX(u.x) === lane) crossed = true;
        if (!walkable(u)) throw Error('Step into water');
        expect(distance(previous,u)).toBeGreaterThan(0);
        expect(u.lane).toBe(lane);
      }
      expect(crossed).toBe(true);
      expect(distance(u, opponentTower(side))).toBeLessThanOrEqual(h.range);
    });
  }
  for (const spawn of [{x:0,pos:0},{x:100,pos:45},{x:50,pos:22},{x:25,pos:49.8}]) {
    it('deploys at '+JSON.stringify(spawn)+' and records the point', () => {
      const s=createMatch(cfg()), id=s.sides[0].hand[0];
      expect(playerPlay(s,id,laneForX(spawn.x),spawn)).toBeNull();
      expect(s.units[0]).toMatchObject(spawn);
      const parsed=parseReplay(canonicalReplay(s.config,s.inputs));
      expect(parsed.inputs).toEqual(s.inputs);
      expect(runMatch(parsed.config,parsed.inputs)).toEqual(runMatch(s.config,s.inputs));
    });
  }
  it('routes a midline drop and cross-channel pursuit through the nearer crossing', () => {
    expect(waypoint({x:99,pos:42}, 1, 0)).toEqual({x:75,pos:45});
    expect(waypoint(crossing(1), 1, 0)).toEqual({x:75,pos:55});
    const target = {x:43,pos:60};
    expect(pursue({x:42,pos:43}, 0, target)).toEqual({x:25,pos:45});
    expect(pursue({x:42,pos:56}, 0, target)).toEqual(target);
  });
  it('keeps a group dropped in the same spot on land and apart all the way to the tower', () => {
    const s = createMatch(cfg({deck:Array(8).fill(0)}));
    const p = {x:6,pos:49.8};
    for (let i = 0; i < 4; i++) {
      s.sides[0].steam = 10;
      expect(playerPlay(s,0,0,p)).toBeNull();
      s.units[i].hp = 10000;
    }
    expect(s.units[0]).toMatchObject({x:6,pos:45});
    const reached = new Set<number>();
    for (let i = 0; i < 400 && !s.over; i++) {
      s.sides[1].steam = 0;
      step(s);
      for (const a of s.units) {
        if (!walkable(a)) throw Error('Step into water');
        if (a.pos >= 55) reached.add(a.uid);
        for (const b of s.units) if (a !== b && distance(a,b)<8.99) throw Error('Stacked allies');
      }
    }
    expect(reached.size).toBe(4);
  });
  for (const side of [0, 1] as const) for (const lane of LANES) {
    it(`clears crowded bridge entrances on side ${side}, lane ${lane}`, () => {
      for (const [x, pos] of [[24, 50], [18, 5], [20, 15]]) {
        const s = createMatch(cfg({ deck: Array(8).fill(0) }));
        const drop = { x: lane ? 100 - x : x, pos };
        for (let i = 0; i < 4; i++) {
          s.sides[0].steam = 10;
          expect(playerPlay(s, 0, lane, drop)).toBeNull();
        }
        for (const u of s.units) {
          u.hp = 10000;
          u.side = side;
          if (side) u.pos = 100 - u.pos;
        }
        const crossed = () => s.units.every(u => side ? u.pos <= 45 : u.pos >= 55);
        for (let tick = 0; tick < 350 && !crossed(); tick++) {
          s.sides[0].steam = s.sides[1].steam = 0;
          step(s);
          for (const a of s.units) {
            if (!walkable(a)) throw Error('Step into water');
            for (const b of s.units) if (a !== b && distance(a,b) < 8.99) throw Error('Stacked allies');
          }
        }
        expect(s.units).toHaveLength(4);
        expect(crossed()).toBe(true);
      }
    });
  }
  it('verifies the exact drop and rejects edits to the coordinates', () => {
    const s = createMatch(cfg());
    const point = { x: 78.123, pos: 28.75 };
    playerPlay(s, s.sides[0].hand[0], 1, point);
    expect(s.events[0]).toMatchObject({ t: 'spawn', ...point });
    const live = runMatch(s.config, s.inputs);
    const json = canonicalReplay(s.config, s.inputs);
    expect(verifyReplay(json, live.replayHash, { claimedWon: live.won })).toEqual({ ok: true, won: live.won });
    expect(verifyReplay(json.replace('78.123', '72'), live.replayHash).ok).toBe(false);
    expect(() => parseReplay(json.replace('28.75', '51'))).toThrow('Bad deployment');
    expect(() => parseReplay(json.replace('78.123', '21'))).toThrow('Bad deployment');
  });
  it('rejects invalid drops before spending steam',()=>{
    const s=createMatch(cfg()), id=s.sides[0].hand[0], steam=s.sides[0].steam;
    expect(canPlay(s,0,id,2)).toBe('Bad lane');
    for(const point of [{x:1,pos:51},{x:-1,pos:20},{x:99,pos:10},{x:NaN,pos:1}])
      expect(playerPlay(s,id,0,point)).toBeTruthy();
    expect(s.sides[0].steam).toBe(steam);
    expect(s.inputs).toHaveLength(0);
  });
  it('both bots use only open lanes and the match replays exactly',()=>{
    const config=cfg({opponent:{deckId:8},seed:5});
    const live=botMatch(config,2);
    expect(live.inputs.every(i=>LANES.includes(i.lane))).toBe(true);
    expect(runMatch(config,live.inputs)).toEqual(live.result);
  });
});
