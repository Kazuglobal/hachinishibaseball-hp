import { expect, test } from '@playwright/test';
import { homePitcherPose, pitcherPose, type Point, type PitchPose } from '../src/components/game-center/shared/player-motion';
import { WINDUP_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';

const distance = (a:Point,b:Point) => Math.hypot(a[0]-b[0],a[1]-b[1]);

test('投球の全区間で肩・肘・手が重ならず、踏み込んだ足は動かない', () => {
  const sample = (at:(ms:number)=>PitchPose, scale:number, start:number, plant:number, end:number) => {
    const foot = at(0).feet[1];
    let min = Infinity, max = 0, slide = 0, speed = 0;
    for (let ms=start; ms<=end; ms+=2) {
      const p = at(ms);
      const upper = distance(p.shoulders[0],p.elbows[0])/scale;
      const fore = distance(p.elbows[0],p.hand)/scale;
      min = Math.min(min,upper,fore);
      speed = Math.max(speed,distance(p.hand,at(ms+2).hand)/scale);
      max = Math.max(max,upper,fore);
      if (ms >= plant && ms <= 470) slide = Math.max(slide,distance(foot,p.feet[1]));
    }
    expect(speed).toBeLessThan(5);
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
    expect(Math.abs(q.headYaw!-prev.headYaw!)).toBeLessThan(.036);
    expect(Math.abs(q.chestYaw!-prev.chestYaw!)).toBeLessThan(.14);
    prev=q;
  }
  expect(at(940).headYaw).toBe(at(-w).headYaw);
  expect(at(940).chestYaw).toBe(at(-w).chestYaw);
});

test('打席側：横向きから前足、腰・胸・投げ腕の順で開く', () => {
  const ready=pitcherPose(0), stride=pitcherPose(.70), plant=pitcherPose(.80);
  const top=pitcherPose(.932), release=pitcherPose(1);
  const span=(p:PitchPose)=>p.shoulders[1][0]-p.shoulders[0][0];
  expect(ready.chestYaw!).toBeGreaterThan(1.1);
  expect(ready.headYaw!).toBeLessThan(.25);
  expect(span(ready)).toBeLessThan(span(release)*.6);
  expect(stride.hand[1]).toBeGreaterThan(stride.shoulders[0][1]+9);
  expect(stride.feet[0]).toEqual(ready.feet[0]);
  expect(plant.chestYaw!-plant.hipYaw!).toBeGreaterThan(.32);
  expect(top.hand[1]).toBeLessThan(top.elbows[0][1]-10);
  expect(top.armDepth!).toBeLessThan(1);
  expect(top.toes[0]).toBeGreaterThan(.49);
  expect(top.feet[1]).toEqual(release.feet[1]);
  expect(release.hand).toEqual([-35,-185]);
  expect(release.chestYaw!).toBeLessThan(top.chestYaw!-.25);
  // The former rig reversed horizontal hand travel immediately before release.
  for(let t=.94;t<1.07;t+=.001) {
    expect(pitcherPose(t+.001).hand[0]).toBeGreaterThan(pitcherPose(t).hand[0]);
  }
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

test('肩とユニフォームが実際に横を向き、着地後に投げ肩が上がる', async () => {
  const {pitcherJerseyProjection}=await import('../src/components/game-center/shared/player-art');
  const w=WINDUP_MS;
  for(const [set,lift,plant,top,release] of [
    [pitcherPose(0),pitcherPose(.4),pitcherPose(.8),pitcherPose(.916),pitcherPose(1)],
    [homePitcherPose(-w,136,98,0),homePitcherPose(-.60*w,136,98,0),
     homePitcherPose(-.22*w,136,98,0),homePitcherPose(-.07*w,136,98,0),homePitcherPose(0,136,98,0)],
  ]) {
    const span=(p:PitchPose)=>Math.abs(p.shoulders[0][0]-p.shoulders[1][0]);
    const throwingShoulder=(p:PitchPose)=>p.shoulders[0][1]-p.shoulders[1][1];
    expect(Math.abs(set.chestYaw!)).toBeGreaterThan(1.45);
    expect(Math.abs(lift.chestYaw!)).toBeGreaterThan(1.40);
    expect(Math.abs(plant.chestYaw!)).toBeGreaterThan(1.25);
    expect(span(set)/span(release)).toBeLessThan(.24);
    expect(throwingShoulder(set)).toBeGreaterThan(0);
    expect(throwingShoulder(top)).toBeLessThan(-14);
    expect(top.feet[1]).toEqual(plant.feet[1]);
    expect(pitcherJerseyProjection(set.chestYaw!).opacity).toBeLessThan(.09);
    expect(pitcherJerseyProjection(set.chestYaw!).width).toBeLessThan(.12);
    expect(pitcherJerseyProjection(release.chestYaw!).opacity).toBe(1);
  }
});

test('離球は前足へ荷重が移る途中で起き、前足を残して腕を減速する', () => {
  const w=WINDUP_MS;
  const front=(t:number)=>pitcherPose(t);
  const rear=(t:number)=>homePitcherPose(t,136.13,98.19,0);
  for(const [start,plant,top,release,follow] of [
    [front(0),front(.8),front(.932),front(1),front(1.28)],
    [rear(-w),rear(-.22*w),rear(-.065*w),rear(0),rear(220)],
  ]){
    expect(start.delivery!.brace).toBe(0);
    expect(plant.delivery!.drive).toBeCloseTo(1);
    expect(plant.delivery!.gloveClose).toBeLessThan(start.delivery!.gloveClose-.6);
    expect(top.delivery!.layback).toBeCloseTo(1);
    expect(release.delivery!.brace).toBe(1);
    expect(release.delivery!.gloveClose).toBeGreaterThan(plant.delivery!.gloveClose+.5);
    expect(follow.delivery!.pronation).toBeGreaterThan(release.delivery!.pronation+.4);
    expect(follow.delivery!.trailLoad).toBeLessThan(release.delivery!.trailLoad-.5);
    const gap=(p:PitchPose)=>Math.abs(p.feet[1][0]-p.hip[0]);
    expect(gap(follow)).toBeLessThan(gap(plant)*.5);
    expect(follow.feet[1]).toEqual(plant.feet[1]);
    expect(follow.hand[1]).toBeGreaterThan(follow.neck[1]);
  }
});
