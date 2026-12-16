import { expect, test } from '@playwright/test';
import {
  awayBatterPose, BARREL, batterPose, homePitcherPose, pitcherPose, swingPhase,
  type BatPose, type Point,
} from '../src/components/game-center/shared/player-motion';
import { BATTING } from '../src/components/game-center/games/homerun-challenge/batting';
import { SWING_MS, WINDUP_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';

function sweetSpot(p: BatPose, target: Point) {
  for (const d of [0,1]) expect(p.grip[d] + BARREL * (p.tip[d]-p.grip[d])).toBeCloseTo(target[d], 6);
}

test('両方のカメラでバットの芯、投球の手離れと判定時刻が一致する', () => {
  for (const idle of [-1,0,1]) {
    expect(pitcherPose(1,idle).hand).toEqual([-35,-185]);
    expect(homePitcherPose(0,136.13,98.19,idle).hand).toEqual([136.13,98.19]);
    for (const [x,y] of [[39,31],[85,81],[131,31],[131,131]]) {
      sweetSpot(batterPose(.42,swingPhase(0,BATTING.swingLagMs),x,y,idle),[x,-y]);
      const a = 240+(x-85), b = 179-(y-81);
      const contact = awayBatterPose(0,a,b,true,false,idle);
      sweetSpot(contact,[a,b]);
      // The result becomes known on this frame. It must not teleport the hands.
      expect(awayBatterPose(0,a,b,true,true,idle)).toEqual(contact);
    }
  }
});

test('前足を着地してから体重を移し、後ろ足はつま先を軸に回る', () => {
  const hit = (s:number) => batterPose(1,s,85,81);
  expect(hit(0).hip[0]).toBeLessThan(hit(.5).hip[0]);
  expect(hit(.5).turn).toBeLessThan(hit(1).turn);
  for (const s of [.5,.74,1,1.5,2]) {
    const p = hit(s);
    expect(p.feet[1]).toEqual(hit(1).feet[1]);
    expect(p.feet[0][0]+15*Math.cos(p.toes[0])).toBeCloseTo(-17,6);
    expect(p.feet[0][1]+15*Math.sin(p.toes[0])).toBeCloseTo(-3,6);
  }
  expect(pitcherPose(.4).feet[0]).toEqual(pitcherPose(0).feet[0]);
  expect(pitcherPose(1.4).feet[1]).toEqual(pitcherPose(.9).feet[1]);
  expect(homePitcherPose(-.1*WINDUP_MS,136,98,0).feet[1]).toEqual(homePitcherPose(235,136,98,0).feet[1]);
});

test('投球後・見送り・空振り後に次の構えまで戻り、見逃しでは振らない', () => {
  const throwAt = (ms:number) => homePitcherPose(ms,136,98,.7);
  expect(throwAt(940)).toEqual(throwAt(-WINDUP_MS));
  expect(pitcherPose(2)).toEqual(pitcherPose(0));
  const batterAt = (t:number, swing:boolean) => awayBatterPose(t,240,180,swing,true,.7);
  expect(batterAt(0,false)).toEqual(batterAt(-SWING_MS,false));
  expect(batterAt(0,false).tip[1]).toBeLessThan(batterAt(0,true).tip[1]);
  expect(batterAt(850,true)).toEqual(batterAt(-750,true));
  expect(batterAt(850,false)).toEqual(batterAt(-750,false));
});
