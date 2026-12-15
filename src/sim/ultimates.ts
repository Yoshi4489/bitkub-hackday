import { distance } from './arena';
import type { MatchState, Unit } from './types';

// Indexed by the live 12-hero roster. A multi-hit basic charges just one notch.
export const ULTIMATES = [
  { name: 'Gear Shatter', hits: 5, color: 0x28f9e0, damage: 65 },
  { name: 'Pressure Aegis', hits: 4, color: 0xff6738, barrier: 140 },
  { name: 'Piercing Hour', hits: 5, color: 0x5daaff, damage: 75 },
  { name: 'Amber Dawn', hits: 4, color: 0x61ffb5, heal: 90 },
  { name: 'Pendulum Guard', hits: 4, color: 0x55ddff, barrier: 95 },
  { name: 'Cinder Veil', hits: 5, color: 0xef8052, damage: 55 },
  { name: 'Circuit Break', hits: 5, color: 0xfbc345, damage: 35, stun: 24 },
  { name: 'Echo Chime', hits: 4, color: 0xff9f34, damage: 55 },
  { name: 'Vesper Rift', hits: 4, color: 0xd58bff, damage: 85 },
  { name: 'Steam Torrent', hits: 5, color: 0x4effee, damage: 90 },
  { name: 'Royal Rewind', hits: 5, color: 0xffda60, heal: 80 },
  { name: 'Foundry Quake', hits: 4, color: 0xff764a, damage: 110, stun: 16 },
];

function targets(state: MatchState, u: Unit) {
  const near = state.units.filter(v => v.hp > 0)
    .sort((a,b) => distance(u,a)-distance(u,b) || a.uid-b.uid);
  const foes = near.filter(v => v.side !== u.side);
  const allies = near.filter(v => v.side === u.side && v.lane === u.lane);
  const lane = foes.filter(v => v.lane === u.lane);
  const ahead = (v: Unit) => u.side ? v.pos <= u.pos : v.pos >= u.pos;
  const first = foes[0];
  switch (u.heroId) {
    case 0: return first && distance(u,first) <= 8
      ? foes.filter(v => distance(first,v) <= 10).slice(0,3) : [];
    case 1: return first && distance(u,first) <= 12 ? [u] : [];
    case 2: return lane.filter(v => ahead(v) && distance(u,v) <= 32).slice(0,3);
    case 3: case 10:
      return allies.filter(v => v.hp < v.maxHp && distance(u,v) <= (u.heroId === 3 ? 20 : 25))
        .sort((a,b) => (b.maxHp-b.hp)-(a.maxHp-a.hp) || a.uid-b.uid).slice(0,u.heroId === 3 ? 2 : 4);
    case 4: {
      const rear = allies.find(v => !ahead(v) && distance(u,v) <= 16);
      return rear ? [rear] : first && distance(u,first) <= 12 ? [u] : [];
    }
    case 5: {
      const center = lane.find(v => ahead(v) && distance(u,v) <= 24);
      return center ? lane.filter(v => distance(v,center) <= 9) : [];
    }
    case 6: return foes.filter(v => distance(u,v) <= 24)
      .sort((a,b) => Number(!!b.castAt)-Number(!!a.castAt)).slice(0,1);
    case 7: {
      const weak = foes.filter(v => v.lane !== u.lane && Math.abs(v.pos-u.pos) <= 14)
        .sort((a,b) => a.hp-b.hp || a.uid-b.uid)[0];
      return weak ? [weak] : lane.filter(v => distance(u,v) <= 18).slice(0,1);
    }
    case 8: return lane.filter(v => distance(u,v) <= 12).slice(0,3);
    case 9: return lane.filter(v => ahead(v) && distance(u,v) <= 36).slice(0,4);
    case 11: return foes.filter(v => distance(u,v) <= 18).slice(0,4);
    default: return [];
  }
}

// True while the unit is winding up or releasing. A lost target costs no energy.
export function castUltimate(state: MatchState, u: Unit,
  damage: (state: MatchState, target: Unit, amount: number, source: Unit) => void) {
  const skill = ULTIMATES[u.heroId];
  if (u.energy !== skill.hits || u.ultUsed) return false;
  if (u.castAt !== undefined && state.tick < u.castAt) return true;
  const victims = targets(state,u);
  if (!victims.length) {
    u.castAt = undefined;
    return false;
  }
  if (u.castAt === undefined) {
    u.castAt = state.tick + 8;
    return true;
  }
  u.castAt = undefined;
  u.energy = 0;
  u.ultUsed = true;
  const tick = state.tick;
  state.events.push({ t:'ultimate', tick, uid:u.uid, heroId:u.heroId, side:u.side, targets:victims.map(v => v.uid) });
  for (const [i,v] of victims.entries()) {
    if (skill.barrier) {
      v.barrier = Math.max(v.barrier ?? 0, skill.barrier);
      v.barrierUntil = tick + 80;
    } else if (skill.heal) {
      const amount = Math.min(v.maxHp-v.hp, i === 0 ? skill.heal : skill.heal/2);
      v.hp += amount;
      state.events.push({t:'heal', tick, from:u.uid, to:v.uid, amount});
    } else if (skill.damage) {
      damage(state,v,skill.damage,u);
      if (skill.stun && v.hp > 0) {
        v.stunned = Math.max(v.stunned,skill.stun);
        v.castAt = undefined;
        state.events.push({t:'stun',tick,uid:v.uid});
      }
    }
  }
  return true;
}
