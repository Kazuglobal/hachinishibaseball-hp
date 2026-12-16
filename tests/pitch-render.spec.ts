import { expect, test } from '@playwright/test';
import { PITCHER_ART_SCALE, PITCHER_CAMERA_FIT, PITCHER_HAND_BALL_RADIUS, pitchDisplayRadius } from '../src/components/game-center/games/strike-pitching/pitch-model';

test('手から離れた球の大きさが跳ばず、そのまま捕手に近づく', () => {
  for (const height of [320, 360, 480, 680]) {
    const atPlate = Math.max(2,height*.0366/3);
    const held = PITCHER_HAND_BALL_RADIUS*PITCHER_ART_SCALE*PITCHER_CAMERA_FIT*height/360;
    expect(pitchDisplayRadius(0,height,atPlate)).toBeCloseTo(held,8);
    expect(pitchDisplayRadius(1,height,atPlate)).toBeCloseTo(atPlate,8);
    let before = held;
    for (let i=1; i<=100; i++) {
      const r=pitchDisplayRadius(i/100,height,atPlate);
      expect(r).toBeLessThan(before);
      expect(before-r).toBeLessThan(.08);
      before=r;
    }
  }
});
