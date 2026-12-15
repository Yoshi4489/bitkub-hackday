import type Phaser from 'phaser';
import { HEROES, ULTIMATES, type SimEvent } from '../sim';
import type { Arena3D } from './arena3d';
import { makeHeroAnims } from './heroArt';
import { txt } from './brass';

export type Cast = Extract<SimEvent, {t:'ultimate'}>;

export class UltimateCutin {
  readonly layer: Phaser.GameObjects.Container;
  private sparks: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private elapsed = 0;
  private skip = false;

  constructor(scene: Phaser.Scene, private board: Arena3D | null, private cast: Cast) {
    const {heroId:id,side} = cast;
    const skill = ULTIMATES[id];
    const ink = 0x090b15, brass = 0xe9b45f;
    const layer = this.layer = scene.add.container(0,0).setDepth(3800);
    if (!board) {
      layer.add(scene.add.rectangle(360,500,720,1000,ink));
      for (const r of [220,245,251,315]) {
        layer.add(scene.add.circle(360,450,r,skill.color,.06).setStrokeStyle(3,brass,.7));
      }
      const tex = 'heroAnim_'+id;
      if (scene.textures.exists(tex) && scene.cache.json.exists('heroAnims')) {
        const key = makeHeroAnims(scene,id);
        const sprite = scene.add.sprite(360,618,tex,key+'/idle_0').setScale(6.6);
        layer.add(sprite.play(key+':ultimate'));
      } else layer.add(scene.add.image(360,440,'battle_hero_'+id));
    }
    this.sparks = scene.add.graphics();
    layer.add(this.sparks);
    const plate = scene.add.graphics();
    plate.fillStyle(ink).fillRect(0,0,720,86).fillRect(0,958,720,322);
    plate.fillTriangle(0,958,720,958,720,850);
    plate.lineStyle(3,brass).lineBetween(0,958,720,850).lineBetween(0,86,720,86);
    plate.lineStyle(1,brass).lineBetween(0,968,720,860).lineBetween(0,78,720,78);
    plate.lineStyle(2,brass).lineBetween(78,1124,326,1124).lineBetween(394,1124,642,1124);
    for (const x of [60,660]) {
      plate.fillStyle(skill.color).fillTriangle(x-10,41,x,31,x,51).fillTriangle(x+10,41,x,31,x,51);
    }
    this.title = txt(scene,360,1042,skill.name.toUpperCase(),62,'#ffe3a3',{head:true});
    this.title.setScale(Math.min(1,650/this.title.width));
    layer.add([plate,txt(scene,360,41,side ? 'R I V A L   /   U L T I M A T E' : 'A L L Y   /   U L T I M A T E',
      22,side ? '#ff9883' : '#8ffee9',{head:true}),
      txt(scene,360,964,HEROES[id].name.toUpperCase(),29,'#fff4d9',{head:true}),this.title,
      scene.add.star(360,1124,4,6,22,skill.color),
      txt(scene,360,1211,'Tap to skip',23,'#baad98')]);
    layer.add(scene.add.zone(360,640,720,1280).setInteractive().on('pointerup',()=>{ this.skip = true; }));
  }

  // The sim stays on the exact release tick until the overlay is removed.
  advance(delta: number) {
    this.elapsed += delta;
    const {heroId:id,side} = this.cast;
    const t = Math.min(1,this.elapsed/(side ? 950 : 1350));
    if (this.skip || t >= 1) {
      this.layer.destroy();
      return false;
    }
    const color = ULTIMATES[id].color;
    this.board?.ultimate(id,side,color,t);
    const g = this.sparks.clear();
    this.title.x = 360+510*(1-Math.min(1,t*4))**3;
    for (let i=0;i<40;i++) {
      const a = i*2.399 + t*.5;
      const d = (i*.618+t*.84)%1;
      const x = 360+Math.cos(a)*(142+d*383), y = 480+Math.sin(a)*(142+d*383);
      const r = (i%4+1)*2.3;
      g.fillStyle(i%3 ? color : 0xffd78a,Math.sin(Math.PI*d));
      g.fillTriangle(x-r,y,x,y-r*1.8,x+r,y).fillTriangle(x-r,y,x,y+r*1.8,x+r,y);
    }
    const burst = Math.max(0,1-Math.abs(t-.57)*7);
    if (burst) {
      const y = 550-(t-.57)*1200;
      g.lineStyle(58*burst,color,.19).lineBetween(0,y+105,720,y-105);
      g.lineStyle(7*burst,0xfff4cf,.84).lineBetween(0,y+105,720,y-105);
    }
    return true;
  }
}
