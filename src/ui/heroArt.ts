// Hero art from public/assets/hero-anims/ (see docs/hero-assets-guide.md).
// - Battle portraits load under `battle_hero_<id>`. Team and Shop use their own card art.
// - Animated atlases load per match as `heroAnim_<id>`, only for heroes in the two decks.
// - Animations are named `<key>:<anim>`, e.g. `cog_hound:move`. Frames have their pivot at the feet.
// The sim has 12 heroes (ids 0..11); the atlas set has 16, so ids 12..15 are not used yet.
import Phaser from 'phaser';

const DIR = 'assets/hero-anims';
export const HERO_COUNT = 12;

type AnimDef = { frames: string[]; fps: number; loop: boolean; chargeFrames?: number; releaseFrame?: number };
type HeroAnimDef = { id: number; anims: Record<string, AnimDef> };

/** Boot: animation table, shared effects and the 12 card portraits. */
export function preloadHeroCommon(scene: Phaser.Scene) {
  scene.load.json('heroAnims', `${DIR}/heroes_anims.json`);
  scene.load.atlas('hero_fx', `${DIR}/hero_fx.png`, `${DIR}/hero_fx.json`);
  for (let id = 0; id < HERO_COUNT; id++) scene.load.image(`battle_hero_${id}`, `${DIR}/portraits/hero_${id}.webp`);
}

/** Before a match: the atlases for these hero ids that are not loaded yet. */
export function preloadHeroAtlases(scene: Phaser.Scene, ids: Iterable<number>) {
  for (const id of new Set(ids)) {
    const tex = `heroAnim_${id}`;
    if (!scene.textures.exists(tex)) scene.load.atlas(tex, `${DIR}/hero_${id}.png`, `${DIR}/hero_${id}.json`);
  }
}

/** The atlas key (e.g. `cog_hound`) of a hero id. */
export function heroKey(scene: Phaser.Scene, id: number): string {
  const heroes: Record<string, HeroAnimDef> = scene.cache.json.get('heroAnims').heroes;
  for (const [key, h] of Object.entries(heroes)) if (h.id === id) return key;
  throw new Error(`No hero art for id ${id}`);
}

/** Creates `<key>:<anim>` animations once per hero (they are global to the game). */
export function makeHeroAnims(scene: Phaser.Scene, id: number): string {
  const key = heroKey(scene, id);
  const h: HeroAnimDef = scene.cache.json.get('heroAnims').heroes[key];
  const tex = `heroAnim_${id}`;
  for (const [name, a] of Object.entries(h.anims)) {
    if (scene.anims.exists(`${key}:${name}`)) continue;
    const frames = a.frames.map((frame) => ({ key: tex, frame }));
    scene.anims.create({ key: `${key}:${name}`, frames, frameRate: a.fps, repeat: a.loop ? -1 : 0 });
    if (name !== 'ultimate') {
      for (const face of ['N', 'NE', 'E', 'S']) {
        const views = frames.map(f => ({ key: tex, frame: f.frame.replace('/', `/${face}/`) }));
        if (scene.textures.get(tex).has(views[0].frame)) {
          scene.anims.create({ key: `${key}:${face}:${name}`, frames: views, frameRate: a.fps, repeat: a.loop ? -1 : 0 });
        }
      }
    }
    if (name === 'ultimate' && a.chargeFrames !== undefined && a.releaseFrame !== undefined) {
      scene.anims.create({ key: `${key}:ult_charge`, frames: frames.slice(0, a.chargeFrames), frameRate: a.fps, repeat: 0 });
      scene.anims.create({ key: `${key}:ult_release`, frames: frames.slice(a.releaseFrame), frameRate: a.fps, repeat: 0 });
    }
  }
  return key;
}
