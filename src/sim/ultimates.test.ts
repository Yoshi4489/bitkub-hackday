import { describe, expect, it } from 'vitest';
import { createMatch, step } from './sim';
import { canonicalReplay, parseReplay } from './hash';
import { HEROES, STARTER_DECK } from './heroes';
import { ULTIMATES } from './ultimates';
import type { Unit } from './types';

function duel(id: number) {
  const s = createMatch({ deck:[...STARTER_DECK], opponent:{deckId:0}, seed:1 });
  const caster: Unit = {uid:100, side:0, heroId:id, x:25, pos:46, lane:0, hp:700, maxHp:1000,
    cooldown:0, stunned:0, charged:false, shield:false};
  const target: Unit = {...caster, heroId:1, side:1, uid:101, pos:54, hp:10000, maxHp:10000, cooldown:999};
  s.units.push(caster,target);
  function advance(n: number) {
    for (let i=0;i<n;i++) {
      s.sides[1].steam = 0;
      step(s);
    }
  }
  return {s,caster,target,advance};
}

describe('automatic ultimates', () => {
  for (const h of HEROES) it(h.name+' winds up for 8 ticks and only releases once per deployment', () => {
    const {s,caster,advance} = duel(h.id);
    const hits = ULTIMATES[h.id].hits;
    advance((hits-1)*h.attackEvery+1);
    expect(caster.energy).toBe(hits);
    expect(s.events.filter(e => e.t==='ultimateReady')).toEqual([
      {t:'ultimateReady', uid:caster.uid, heroId:h.id, side:0, tick:s.tick-1},
    ]);
    expect(caster.castAt).toBe(s.tick+7);
    advance(7);
    expect(caster.ultUsed).toBeFalsy();
    advance(1);
    expect(caster.ultUsed).toBe(true);
    advance(hits*h.attackEvery);
    expect(caster.energy).toBe(0);
    expect(s.events.filter(e => e.t==='ultimate')).toHaveLength(1);
    expect(s.events.filter(e => e.t==='ultimateReady')).toHaveLength(1);
  });

  it('retains full charge if stunned or the target leaves, then retargets', () => {
    const {s,caster,target,advance} = duel(0);
    caster.energy = 5;
    advance(3);
    caster.stunned = 2;
    advance(2);
    expect(caster.castAt).toBeUndefined();
    advance(2);
    target.pos = 90;
    advance(7);
    expect(caster.ultUsed).toBeFalsy();
    expect(caster.energy).toBe(5);
    const other = {...target, uid:102, pos:caster.pos+7};
    s.units.push(other);
    advance(9);
    expect(other.hp).toBe(10000-65);
  });

  it('counts a blocked area attack just once and consumes temporary armor before HP', () => {
    const {s,caster,target,advance} = duel(5);
    target.shield = true;
    const second = {...target,uid:102,shield:false,x:33,barrier:10};
    s.units.push(second);
    advance(1);
    expect(caster.energy).toBe(1);
    expect(target.hp).toBe(10000);
    expect(second.hp).toBe(9995);
  });

  it('announces full charge once even if the only target is a tower', () => {
    const {s,caster,target,advance} = duel(0);
    Object.assign(caster,{x:50,pos:94});
    target.pos = 15;
    advance(1+6*HEROES[0].attackEvery);
    expect(caster.energy).toBe(5);
    expect(caster.castAt).toBeUndefined();
    expect(s.events.filter(e => e.t==='ultimateReady')).toHaveLength(1);
    expect(s.events.some(e => e.t==='ultimate')).toBe(false);
  });

  it('shows the cut-in on a killing basic and does not repeat it on a later release', () => {
    const {s,caster,target,advance} = duel(0);
    caster.energy = 4;
    target.hp = 1;
    advance(1);
    expect(s.events.some(e => e.t==='ultimateReady')).toBe(true);
    expect(caster.castAt).toBeUndefined();
    s.units.push({...target,uid:102,hp:500});
    advance(9);
    expect(s.events.filter(e => e.t==='ultimateReady')).toHaveLength(1);
    expect(s.events.filter(e => e.t==='ultimate')).toHaveLength(1);
  });

  it('repairs the two most wounded allies, capped at max HP', () => {
    const {s,caster,advance} = duel(3);
    const ally = {...caster,uid:102,hp:980,x:16,cooldown:90,energy:0};
    s.units.push(ally);
    caster.energy = 4;
    advance(9);
    expect([caster.hp,ally.hp]).toEqual([790,1000]);
  });

  it('expires the pressure barrier exactly four seconds after the release tick', () => {
    const {caster,advance} = duel(1);
    caster.energy = 4;
    advance(9);
    expect(caster.barrier).toBe(140);
    advance(79);
    expect(caster.barrier).toBe(140);
    advance(1);
    expect(caster.barrier).toBe(0);
  });

  it('keeps v5 simulation and canonical bytes for old replay verification', () => {
    const {s,caster,advance} = duel(1);
    const json = canonicalReplay({...s.config,replayVersion:5},[]);
    s.config = parseReplay(json).config;
    expect(canonicalReplay(s.config,[])).toBe(json);
    advance(140);
    expect(s.events.some(e => e.t==='ultimateReady')).toBe(false);
    expect(caster.ultUsed).toBeFalsy();
    expect(caster.barrier).toBeUndefined();
  });
});
