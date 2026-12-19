import { expect, test } from '@playwright/test';
import {
  awayBatterPose, BARREL, batterPose, battingGripPoints, homerunBatterPose, homePitcherPose, pitcherPose, swingPhase,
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

test('高めの内角でもバットが消えず、両手がグリップから離れない', () => {
  const distance = (a:Point,b:Point) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  let shortest = Infinity, longest = 0, maxReach = 0, maxTipStep = 0;
  for (const x of [38.76,65,85,108,131.24]) {
    for (const y of [31.4,57,81,113,130.6]) {
      const pose = (t:number) => batterPose(1,swingPhase(t,BATTING.swingLagMs),x,y);
      let prev = pose(-BATTING.swingLagMs);
      for (let ms = 1-BATTING.swingLagMs; ms <= 795; ms++) {
        const p = pose(ms);
        const length = distance(p.tip,p.grip);
        shortest = Math.min(shortest,length);
        longest = Math.max(longest,length);
        maxTipStep = Math.max(maxTipStep,distance(p.tip,prev.tip));
        for (const side of [0,1]) {
          const hands=battingGripPoints(p.grip,p.bat);
          const hand=side ? hands.lead : hands.trail;
          maxReach = Math.max(maxReach,distance(p.elbows[side],hand),
            distance(p.shoulders[side],p.elbows[side]));
        }
        prev = p;
      }
    }
  }
  expect(shortest).toBeGreaterThan(20);
  expect(longest).toBeLessThanOrEqual(80.00001);
  expect(maxReach).toBeLessThanOrEqual(32.00001);
  expect(maxTipStep).toBeLessThan(6);
});

test('インパクトの前後に急ブレーキがかからず、構えに戻る', () => {
  for (const lag of [BATTING.swingLagMs, SWING_MS]) {
    const left = 1 - swingPhase(-1,lag);
    const right = swingPhase(1,lag) - 1;
    expect(Math.abs(left-right)).toBeLessThan(.0001);
  }
  const hit = (s:number) => batterPose(1,s,85,81);
  expect(hit(1).grip[0]).toBeGreaterThan(hit(1).neck[0]+24);
  expect(Math.abs(hit(1).head[0]-hit(0).head[0])).toBeLessThan(10);
  expect(hit(3)).toEqual(batterPose(0,0,85,81));
});

test('ホームラン打者は前足を先に止め、腰から胸へ順に開いて打ち終える', () => {
  for (const load of [.28,.65,1]) {
    const p = (s:number) => homerunBatterPose(load,s,85,81);
    expect(p(.19).detail!.brace).toBe(0);
    for (const s of [.23,.31,.6,1,1.42,2]) expect(p(s).feet[1]).toEqual(p(.23).feet[1]);
    expect(p(.31).hip[0]).toBeGreaterThan(p(.23).hip[0]);
    const span = (s:number) => p(s).shoulders[1][0]-p(s).shoulders[0][0];
    expect(span(.31)).toBeCloseTo(span(.23),9);
    expect(span(1)).toBeLessThan(span(.31));
    expect(p(1).detail!.brace).toBeCloseTo(1,9);
    expect(Math.abs(p(1).headTilt-p(.55).headTilt)).toBeLessThan(.18);
    expect(p(1.7).tip).not.toEqual(p(1).tip);
    expect(p(3).feet).toEqual(homerunBatterPose(0,0,85,81).feet);
  }
});

test('更新した打者も左・右と全コースで芯、手の届き方、時間を保つ', () => {
  const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  for (const sign of [1,-1]) for (const worldX of [-46.24,0,46.24])
    for (const y of [31.4,81,130.6]) {
      const x=85+sign*worldX;
      const draw=(t:number)=>homerunBatterPose(.55,swingPhase(t,BATTING.swingLagMs),x,y);
      sweetSpot(draw(0),[x,-y]);
      let prev=draw(-130);
      let maxStep=0,maxReach=0;
      for(let t=-129;t<=795;t++) {
        const p=draw(t);
        maxStep=Math.max(maxStep,distance(prev.tip,p.tip));
        for (const i of [0,1]) {
          const hands=battingGripPoints(p.grip,p.bat);
          const hand=i ? hands.lead : hands.trail;
          maxReach=Math.max(maxReach,distance(p.elbows[i],hand),distance(p.shoulders[i],p.elbows[i]));
        }
        prev=p;
      }
      expect(maxStep).toBeLessThan(6);
      expect(maxReach).toBeLessThanOrEqual(32.00001);
    }
});

test('両手は左右反転でも握る順番を変えず、セットから振り切りまで独立した位置を保つ', () => {
  for(const left of [false,true]) for(const aim of [39,85,131]) {
    for(let i=0;i<=240;i++){
      const p=homerunBatterPose(.65,i/80,left?170-aim:aim,81);
      const sign=left?-1:1;
      const h=battingGripPoints(p.grip,p.bat);
      const axis=[Math.cos(p.bat)*sign, Math.sin(p.bat)];
      const along=(q:Point)=>(q[0]-p.grip[0])*sign*axis[0]+(q[1]-p.grip[1])*axis[1];
      expect(along(h.lead)).toBeCloseTo(-4.8,8); // RHB left / LHB right, at the knob
      expect(along(h.trail)).toBeCloseTo(4.7,8);
      expect(Math.hypot(h.trail[0]-h.lead[0],h.trail[1]-h.lead[1])).toBeCloseTo(9.5,8);
    }
  }
});
