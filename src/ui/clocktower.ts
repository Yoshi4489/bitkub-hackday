import type Phaser from 'phaser';

export function preloadTowers(scene: Phaser.Scene) {
  for (const stage of ['intact', 'damaged', 'critical', 'ruin']) {
    scene.load.image(`clocktower_${stage}-rear`, `assets/arena-renders/tower/${stage}-rear.webp`);
    scene.load.image(`clocktower_${stage}`, `assets/arena-renders/tower/${stage}.webp`);
  }
}

export function towerStage(hp: number, max: number) {
  if (hp <= 0) return 'ruin';
  if (hp <= max * 0.30) return 'critical';
  if (hp <= max * 0.65) return 'damaged';
  return 'intact';
}
