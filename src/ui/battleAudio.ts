import type Phaser from 'phaser';

type Cue = 'pick' | 'drop' | 'hit' | 'shot' | 'step' | 'heal' | 'tower' | 'win' | 'loss' | 'deny' | 'ultimate';

/** One shared Phaser audio context. Every voice is synthesized and self-terminating. */
export class BattleAudio {
  private last = new Map<Cue, number>();
  private beat = 0;
  private readonly manager: Phaser.Sound.WebAudioSoundManager;

  constructor(scene: Phaser.Scene) {
    this.manager = scene.sound as Phaser.Sound.WebAudioSoundManager;
    // Quiet clockwork ostinato. The scene owns the timer, including its cleanup.
    scene.time.addEvent({ delay: 375, loop: true, callback: () => {
      if (!scene.scene.isActive() || !this.ready()) return;
      const i = this.beat++ % 16;
      const note = [0, 7, 12, 15, -2, 5, 10, 14, -4, 3, 8, 12, -5, 2, 7, 11][i];
      this.tone(110 * 2 ** (note / 12), 1, .29, i % 4 ? .018 : .038);
      if (i % 2 === 0) this.tone(i % 4 ? 1230 : 840, .62, .032, .009);
    }});
  }

  private ready() {
    return this.manager.context?.state === 'running' && !this.manager.mute;
  }

  private tone(hz: number, ratio: number, seconds: number, level: number, delay = 0, type: OscillatorType = 'sine') {
    const ctx = this.manager.context;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * ratio, t + seconds);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + .005);
    gain.gain.exponentialRampToValueAtTime(.0001, t + seconds);
    osc.connect(gain).connect(this.manager.destination);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(t); osc.stop(t + seconds + .01);
  }

  play(cue: Cue, id = 0) {
    if (!this.ready()) return;
    const now = this.manager.context.currentTime;
    if (now - (this.last.get(cue) ?? -1) < (cue === 'step' ? .16 : .047)) return;
    this.last.set(cue, now);
    const root = 220 * 2 ** ([0, -5, 7, 12, -2, 3, -7, 10, 5, -4, 8, -9][id] / 12);
    switch (cue) {
      case 'ultimate':
        this.tone(root/2, 2, .47, .085, 0, 'triangle');
        [1,1.5,2,3].forEach((m,i) => this.tone(root*m,1.01,.52,.054,.075*i));
        this.tone(182,.23,.5,.19,.52,'triangle');
        this.tone(root*4,.97,.53,.04,.52); break;
      case 'pick':
        this.tone(root * 2, 1.02, .14, .065);
        this.tone(root * 3, 1, .24, .05, .052); break;
      case 'drop':
        this.tone(178, .23, .27, .16, 0, 'triangle');
        this.tone(root * 1.5, .98, .35, .06, .048); break;
      case 'step': this.tone(143, .4, .084, .027, 0, 'triangle'); break;
      case 'hit':
        this.tone(245, .21, .12, .115, 0, 'triangle');
        this.tone(root * 4.1, .73, .095, .034); break;
      case 'shot': this.tone(root * 5, .19, .18, .044, 0, 'triangle'); break;
      case 'tower':
        this.tone(114, .31, .36, .14, 0, 'triangle');
        this.tone(391, .97, .45, .036); break;
      case 'heal': this.tone(523, 1.52, .24, .05); break;
      case 'deny': this.tone(160, .6, .14, .05, 0, 'triangle'); break;
      case 'win': case 'loss':
        (cue === 'win' ? [1, 1.25, 1.5, 2] : [1.5, 1.2, 1, .75]).forEach((m, i) =>
          this.tone(262 * m, 1, .65, .085, .13 * i));
    }
  }
}
