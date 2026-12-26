import { expect, test } from '@playwright/test';
import { PITCH_TYPES, readPitchSequence, resolveBattedBall } from '../src/components/game-center/shared/baseball-physics';
import { ballWorld, arrivalTime, BAGS, DEFENSE, flightPoint } from '../src/components/game-center/shared/field-defense';
import { defenderFrame, runnerFrame } from '../src/components/game-center/shared/diamond-poses';
import { fielderRoute, flightView } from '../src/components/game-center/shared/broadcast-camera';
import { gloveCount, relayLegs, runnerRoute, sequenceAfterCut, sequenceDuration, sequenceFrame, withRunners } from '../src/components/game-center/shared/relay';
import { swingProfile } from '../src/components/game-center/games/homerun-challenge/batting';
import { fieldedPlay, playableFly } from '../src/components/game-center/games/match/match-field';
import { fieldingCue } from '../src/components/game-center/games/catch-fly/catch-dynamics';

const ball=(exitVelocityKmh:number,launchAngleDeg:number,sprayAngleDeg:number,roll=.9999)=>
  resolveBattedBall({
    whiff:false,exitVelocityKmh,launchAngleDeg,sprayAngleDeg,quality:.9,backspin:launchAngleDeg<9?.18:1.1,
  },()=>roll);

test('緩急・高低差でCPUの読みを外せる。強振は芯とタイミングの両方を要求する',()=>{
  const high={pitch:PITCH_TYPES.fastball,speedKmh:145,actual:{x:0,y:.85}};
  const low={pitch:PITCH_TYPES.changeup,speedKmh:117,actual:{x:0,y:-.8}};
  expect(readPitchSequence([],high)).toBe(0);
  expect(readPitchSequence([high,high],high)).toBeGreaterThan(readPitchSequence([high],high));
  expect(readPitchSequence([high,high],low)).toBeLessThan(0);
  for (const touch of [false,true]) {
    const power=swingProfile(true,touch);
    const normal=swingProfile(false,touch);
    expect(power.power).toBeGreaterThan(normal.power);
    expect(power.aimPenalty).toBeGreaterThan(normal.aimPenalty);
    expect(power.timingPenalty).toBeGreaterThan(normal.timingPenalty);
    expect(power.autoAssist).toBeLessThan(normal.autoAssist);
  }
});

test('追尾と全景でホームラン・高いフライ・ライン際のゴロを最後までフレームに収める',()=>{
  let samples=0;
  let xMin=1,xMax=0,yMin=1,yMax=0;
  for (const spray of [-45,-32,-9,0,21,44.9]) for (const elevation of [-12,5,14,25,43,64,79]) {
    for (const speed of [82,132,177]) for (const hit of [.01,.9999]) {
      const play=withRunners(ball(speed,elevation,spray,hit),[true,false,false],0,true);
      const duration=sequenceDuration(play);
      expect(duration).toBeGreaterThan(0);
      for (const [w,h] of [[296,295],[812,518]]) for(const fixed of [false,true]){
        const first=flightView(play,0,w,h,fixed);
        for(let i=0;i<=32;i++) {
          const f=sequenceAfterCut(play,.24,i/32);
          const view=flightView(play,f,w,h,fixed);
          if(fixed && (view.horizon!==first.horizon || view.lead!==first.lead)) {
            throw Error('全景カメラが移動しました');
          }
          const {x,y}=view.ball;
          xMin=Math.min(xMin,x/w);xMax=Math.max(xMax,x/w);
          yMin=Math.min(yMin,y/h);yMax=Math.max(yMax,y/h);
          samples++;
        }
      }
    }
  }
  expect(samples).toBeGreaterThan(30000);
  expect(xMin).toBeGreaterThan(.05);
  expect(xMax).toBeLessThan(.95);
  expect(yMin).toBeGreaterThan(.22);
  expect(yMax).toBeLessThan(.94);
});

test('送球前はアウトを決めず、一塁・二塁のカバーと走者を同じ時計で処理する',()=>{
  let pairs=0,solos=0,unassisted=0,late=0,offBase=0;
  for(let spray=-44;spray<=44;spray+=4) for (const elevation of [-13,-3,2,7]) {
    for(let speed=70;speed<=180;speed+=11){
      const raw=ball(speed,elevation,spray);
      if(raw.outcome!=='out' || raw.battedType!=='ground') continue;
      for (const outs of [0,2]) {
        const play=withRunners(raw,[true,false,false],outs,true);
        const legs=relayLegs(play);
        if(!legs.length) throw Error('ゴロの送球なし');
        if (legs.length===2) {
          pairs++;
          if(outs===2 || legs[0].bag!==2) throw Error('不正な併殺');
        } else solos++;
        if(legs[0].carry) unassisted++;
        const duration=sequenceDuration(play);
        for (const leg of legs) {
          const target=BAGS[leg.bag];
          const receiver=fielderRoute(leg.catcher,play,leg.arrive);
          const throwEnd=sequenceFrame(play,leg.arrive/duration).target;
          const runner=runnerRoute(play,leg.bag===1?0:1,leg.arrive);
          if(leg.arrive>=arrivalTime(leg.bag===1) || Math.hypot(runner.x-target.x,runner.z-target.z)<.1) late++;
          offBase=Math.max(offBase,Math.hypot(receiver.x-target.x,receiver.z-target.z),
            Math.hypot(throwEnd.x-target.x,throwEnd.z-target.z));
        }
        if (gloveCount(play,0)!==0 || gloveCount(play,1)!==1+legs.filter(l=>!l.carry).length) {
          throw Error('捕球音の回数が不正');
        }
      }
    }
  }
  expect(pairs).toBeGreaterThan(50);
  expect(solos).toBeGreaterThan(100);
  expect(unassisted).toBeGreaterThan(0);
  expect(late).toBe(0);
  expect(offBase).toBeLessThan(.001);
});

test('守備視点は同じ軌道を反転し、捕球・落球を別の結果としてリプレイできる',()=>{
  const positions=new Set<number>();
  for (const spray of [-33,-31,-4,1,31,33]) for(const speed of [124,132,140,148]) {
    const play=ball(speed,28,spray);
    const shot=playableFly(play);
    if(!shot) continue;
    positions.add(shot.index);
    const point=flightPoint(play.trajectory!,shot.meetTime);
    const hit=ballWorld(point.d,spray);
    expect(shot.path).toBe(play.trajectory!.path);
    expect(shot.start.x).toBe(-DEFENSE[shot.index].x);
    expect(shot.meet.x).toBeCloseTo(-hit.x,4);
    expect(shot.meet.z).toBeCloseTo(hit.z,4);
    const caught=fieldedPlay(play,true,shot.meetTime-.02);
    expect(caught.outcome).toBe('out');
    expect(sequenceDuration(caught)).toBeCloseTo(shot.meetTime-.02);
    expect(fieldedPlay(play,false,shot.hangTime).outcome).not.toBe('out');
  }
  expect([...positions].sort()).toEqual([5,6,7]);
  expect(fieldingCue(.01,6,true)).toBe('stretch');
  expect(fieldingCue(.01,.8,true)).toBe('catch');
  expect(fieldingCue(.22,2.75,false)).toBe('dive');
  expect(fieldingCue(.4,.2,true)).toBe('jump');
});

test('野手は打球を拾ってから放し、一塁手は送球に向く。走者はヘルメットの走塁用ポーズを使う',()=>{
  let plays=0;
  for(const direction of [-36,-25,-19,0,12,21,38]) {
    const play=withRunners(ball(121,2,direction),[],0,true);
    const leg=relayLegs(play)[0];
    if(!leg || leg.carry) continue;
    const fielded=play.fielding!;
    const frame=(i:number,t:number)=>defenderFrame(fielderRoute(i,play,t),i,play,t);
    expect(frame(fielded.index,fielded.point.t)).toBe(163);
    expect(frame(fielded.index,leg.start)).toBeGreaterThanOrEqual(164);
    expect(frame(fielded.index,leg.start)).toBeLessThan(228);
    const last=frame(leg.catcher,leg.arrive);
    expect(last).toBeGreaterThanOrEqual(228);
    expect(last).toBeLessThan(260);
    const runner=runnerFrame(runnerRoute(play,0,leg.arrive));
    expect(runner).toBeGreaterThanOrEqual(104);
    expect(runner).toBeLessThan(152);
    plays++;
  }
  expect(plays).toBeGreaterThan(1);
});
