import { expect, test } from '@playwright/test';
import { homePitcherPose, pitcherPose, type Point, type PitchPose } from '../src/components/game-center/shared/player-motion';
import { WINDUP_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';

const distance = (a:Point,b:Point) => Math.hypot(a[0]-b[0],a[1]-b[1]);

test('投球の全区間で肩・肘・手が重ならず、踏み込んだ足は動かない', () => {
  const sample = (at:(ms:number)=>PitchPose, scale:number, start:number, plant:number, end:number) => {
    const foot = at(0).feet[1];
    let min = Infinity, max = 0, slide = 0;
    for (let ms=start; ms<=end; ms+=2) {
      const p = at(ms);
      const upper = distance(p.shoulders[0],p.elbows[0])/scale;
      const fore = distance(p.elbows[0],p.hand)/scale;
      min = Math.min(min,upper,fore);
      max = Math.max(max,upper,fore);
      if (ms >= plant && ms <= 470) slide = Math.max(slide,distance(foot,p.feet[1]));
    }
    expect(min).toBeGreaterThan(10);
    expect(max).toBeLessThan(34.01);
    expect(slide).toBe(0);
    // Hand travels forward and down THROUGH release instead of easing to rest.
    for (const axis of [0,1]) {
      expect(at(-8).hand[axis]).toBeLessThan(at(0).hand[axis]);
      expect(at(0).hand[axis]).toBeLessThan(at(8).hand[axis]);
    }
  };
  sample(ms=>pitcherPose(1+ms/1000),1,-1000,-175,1000);
  sample(ms=>homePitcherPose(ms,136.13,98.19,0),2.29,-WINDUP_MS,-.2*WINDUP_MS,940);
});

test('操作する投手は前足の着地から腰、胸の順で滑らかに回る', () => {
  const w=WINDUP_MS, at=(ms:number)=>homePitcherPose(ms,136.13,98.19,0);
  const plant=at(-.22*w),release=at(0);
  expect(plant.chestYaw! - plant.hipYaw!).toBeGreaterThan(.26);
  expect(release.chestYaw!).toBeLessThan(plant.chestYaw!-.24);
  expect(release.hipYaw!).toBeLessThan(plant.hipYaw!-.12);
  let prev=at(-w);
  for(let ms=-w+1000/60;ms<=940;ms+=1000/60) {
    const q=at(ms);
    expect(q.headYaw!).toBeGreaterThan(.26);
    expect(Math.abs(q.headYaw!-prev.headYaw!)).toBeLessThan(.018);
    expect(Math.abs(q.chestYaw!-prev.chestYaw!)).toBeLessThan(.076);
    prev=q;
  }
  expect(at(940).headYaw).toBe(at(-w).headYaw);
  expect(at(940).chestYaw).toBe(at(-w).chestYaw);
});

test('打席側：写真Aの広い踏み出しと写真Bの帽子裏のボールを同じ右腕で通る', () => {
  const a=pitcherPose(.76), b=pitcherPose(.942), release=pitcherPose(1);
  // White stripes photograph: ball hand left and below the right shoulder,
  // very wide knees, and the opposite elbow bends down to the mitt.
  expect(a.hand[0]).toBeLessThan(a.shoulders[0][0]-34);
  expect(a.hand[1]).toBeGreaterThan(a.shoulders[0][1]+12);
  expect(a.glove[0]).toBeGreaterThan(a.shoulders[1][0]+17);
  expect(a.glove[1]).toBeGreaterThan(a.elbows[1][1]+20);
  expect(a.knees[1][0]-a.knees[0][0]).toBeGreaterThan(75);
  expect(a.headYaw!).toBeGreaterThan(.43);
  // Gray/red photograph: front shoe stays on the clay, rear heel rises,
  // and the rotated wrist peeks out over the brim while the mitt tucks.
  expect(b.hand[0]).toBeGreaterThan(b.head[0]+4);
  expect(b.hand[1]).toBeLessThan(b.head[1]-18);
  expect(b.armDepth!).toBeLessThan(.10);
  expect(b.glove[0]-b.hip[0]).toBeGreaterThan(15);
  expect(b.glove[1]).toBeGreaterThan(b.hip[1]);
  expect(b.feet[0][1]).toBeLessThan(b.feet[1][1]-7);
  expect(b.toes[0]).toBeGreaterThan(.65);
  expect(b.feet[1]).toEqual(release.feet[1]);
  expect(release.hand).toEqual([-35,-185]);
  expect(release.chestYaw!).toBeLessThan(b.chestYaw!-.25);
});

test('打席側：構えから振り切りまで人体の形を保ち、投球後に同じ構えへ戻る', () => {
  const ready=pitcherPose(0), lift=pitcherPose(.43), finish=pitcherPose(1.29);
  const rearPeak=pitcherPose(1.45);
  expect(distance(ready.hand,ready.glove)).toBeLessThan(5);
  expect(lift.knees[1][1]).toBeLessThan(lift.knees[0][1]-35);
  expect(finish.hand[0]-finish.hip[0]).toBeGreaterThan(10);
  expect(finish.head[1]-ready.head[1]).toBeGreaterThan(15);
  expect(distance(finish.neck,finish.hip)).toBeGreaterThan(38);
  expect(Math.abs(finish.head[0]-finish.feet[1][0])).toBeLessThan(21);
  expect(rearPeak.feet[0][1]).toBeGreaterThan(rearPeak.hip[1]+16);
  expect(finish.feet[1]).toEqual(pitcherPose(1).feet[1]);
  expect(pitcherPose(2)).toEqual(ready);
  for(let t=0;t<=2;t+=.005) {
    const p=pitcherPose(t);
    const forearm=distance(p.glove,p.elbows[1]);
    expect(forearm).toBeGreaterThan(9);
    expect(forearm).toBeLessThan(32.01);
  }
});
