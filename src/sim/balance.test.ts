// Balance report: bot vs scripted decks. Run with `npm run balance`.
// Goal: an even match lasts about 2 minutes (most go to time or end late).
import { describe, expect, it } from 'vitest';
import { SCRIPTED_DECKS } from './decks';
import { STARTER_DECK } from './heroes';
import { botMatch } from './testkit';

describe('balance', () => {
  it('matches last about 2 minutes', () => {
    const lengths: number[] = [];
    const dmg: number[] = [];
    let kos = 0;
    let wins = 0;
    const rows: string[] = [];
    for (const d of SCRIPTED_DECKS) {
      let w = 0;
      let total = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const deck = d.arena >= 2 ? [...d.heroes].reverse() : [...STARTER_DECK];
        const { result } = botMatch({ deck, opponent: { deckId: d.id }, seed: seed * 7919 }, seed, 1);
        lengths.push(result.seconds);
        dmg.push(2000 - result.towerHp[0] - result.towerHp[1]);
        if (result.reason === 'tower') kos++;
        total += result.seconds;
        if (result.won) w++;
      }
      wins += w;
      rows.push(`${d.name.padEnd(16)} arena ${d.arena} lvl ${d.aiLevel}  bot wins ${w}/10  avg ${(total / 10).toFixed(0)} s`);
    }
    const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const early = lengths.filter((s) => s < 60).length;
    console.log(rows.join('\n') + `\nAVG ${avg.toFixed(1)} s, under 60 s: ${early}/${lengths.length}, bot win rate ${(wins / lengths.length * 100).toFixed(0)}%, KOs ${kos}, avg tower dmg ${(dmg.reduce((a, b) => a + b, 0) / dmg.length).toFixed(0)}`);
    expect(avg).toBeGreaterThan(90);
  });
});
