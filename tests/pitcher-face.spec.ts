import {expect,test} from '@playwright/test';
import {pitcherFaceLandmarks} from '../src/components/game-center/shared/pitcher-face';

test('目、鼻、口が顔の回転に合わせ別々の奥行きで動き、遠い目は細くなる',()=>{
  const forward=pitcherFaceLandmarks(0), turned=pitcherFaceLandmarks(.55), other=pitcherFaceLandmarks(-.55);
  expect(forward.noseX).toBe(0);
  expect(forward.mouthX).toBe(0);
  expect(turned.noseX).toBeGreaterThan(turned.mouthX+1);
  expect(turned.eyes[0].width).toBeGreaterThan(turned.eyes[1].width);
  for(const i of [0,1] as const){
    expect(turned.eyes[i].x).toBeCloseTo(-other.eyes[1-i].x,8);
    expect(turned.eyes[i].width).toBeCloseTo(other.eyes[1-i].width,8);
  }
  expect(pitcherFaceLandmarks(1.6)).toEqual(pitcherFaceLandmarks(.84));
});
