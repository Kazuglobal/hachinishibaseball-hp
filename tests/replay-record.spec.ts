import { expect, test } from '@playwright/test';
import { FIELD, PITCH_TYPES, pitchFlightTime, resolveBattedBall } from '../src/components/game-center/shared/baseball-physics';
import { deliveryCamera, replayTime } from '../src/components/game-center/shared/delivery';
import { sequenceFrame, withRunners } from '../src/components/game-center/shared/relay';
import { appearance, completePlate, createMatch, matchSnapshot, restoreMatch } from '../src/components/game-center/games/match/match-rules';
import { runnerNumbers, runningSpeeds } from '../src/components/game-center/games/match/lineup';
import { restorePlay } from '../src/components/game-center/games/match/replay-record';
import { fieldedPlay, playableFly } from '../src/components/game-center/games/match/match-field';

test('両カメラでストライクゾーンを往復し、投球の終点と打球の始点が同じピクセルになる',()=>{
  for(const view of ['box','mound'] as const) for (const hand of ['left','right'] as const) {
    for(const [w,h] of [[298,280],[396,297],[960,720]]) {
      const camera=deliveryCamera(view,w,h);
      for(const actual of [{x:.7,y:-1.1},{x:0,y:0},{x:-1.2,y:1}]) {
        for(const pitch of Object.values(PITCH_TYPES)) {
          const hit=camera.incoming(pitch,actual,hand,470,1);
          const zone=camera.zone(hit.x,hit.y);
          expect(zone.x).toBeCloseTo(actual.x,6);
          expect(zone.y).toBeCloseTo(actual.y,6);
          const play=resolveBattedBall({whiff:false,exitVelocityKmh:135,launchAngleDeg:23,
            backspin:1,quality:.8,sprayAngleDeg:-15},()=>.2);
          const start=camera.outgoing(play,actual,0);
          expect(start.x).toBeCloseTo(hit.x,6);
          expect(start.y).toBeCloseTo(hit.y,6);
        }
      }
    }
  }
});

test('壁直撃・本塁打・ゴロ併殺・手動捕球を含むリプレイは再開前後で同じ軌道と送球になる',()=>{
  const types=new Set<string>();
  let samples=0;
  for(const view of ['box','mound'] as const){
    const start=createMatch({innings:9,userSide:view==='box'?0:1,
      fielding:'manual',level:'standard',pitcher:'left',batter:'left'});
    const state=completePlate(start,appearance('walk',4));
    for(const exitVelocityKmh of [97,121,137,156,172]) for(const launchAngleDeg of [-6,2,16,28,51]) {
      for(const sprayAngleDeg of [-42,-15,0,26,38]) {
        const speeds=runningSpeeds(state);
        const raw=resolveBattedBall({whiff:false,exitVelocityKmh,launchAngleDeg,sprayAngleDeg,
          backspin:1.05,quality:.8},()=>.99,speeds);
        const play=withRunners(raw,state.bases,state.outs,true,runnerNumbers(state));
        play.delivery={view,pitch:PITCH_TYPES.fastball,speed:140,flightMs:pitchFlightTime(140)*1000,
          actual:{x:.2,y:.35},aim:{x:0,y:.2},hands:view==='box'?{pitcher:'right',batter:'left'}:{pitcher:'left',batter:'right'},
          jersey:4,timingMs:view==='box'?-26:0,windupMs:view==='box'?1120:760};
        const shot=view==='mound' ? playableFly(play) : null;
        const hit=shot ? fieldedPlay(play,true,shot.meetTime-.127) : play;
        const next=completePlate(state,appearance(hit.outcome,2,hit,!!shot));
        const stored=matchSnapshot(next);
        if(stored.includes('"path"') || stored.length>1200) throw Error('保存データに軌道サンプルが混入');
        const saved=restoreMatch(stored)!;
        const recovered=restorePlay(state,saved.last!.atBat)!;
        if(!recovered) throw Error('打球の復元失敗');
        types.add(hit.doublePlay?'併殺':shot?'手動捕球':!hit.fielding && hit.outcome==='double'?'壁直撃':hit.outcome);
        const timing=replayTime(recovered);
        if(timing.impact<=0 || timing.cut<=timing.impact || timing.cut>=1) throw Error('リプレイの時刻が不正');
        for(const t of [0,.125,.5,.7,.88,.96,1]){
          const a=sequenceFrame(hit,t),b=sequenceFrame(recovered,t);
          const delta=Math.hypot(a.target.x-b.target.x,a.target.z-b.target.z,a.altitude-b.altitude,a.time-b.time);
          if(delta>.0001 || !Number.isFinite(delta) || a.leg?.bag!==b.leg?.bag) throw Error('軌道が変化 '+stored);
          samples++;
        }
      }
    }
  }
  expect(samples).toBeGreaterThan(1500);
  for(const t of ['homerun','併殺','壁直撃','手動捕球']) expect(types.has(t),t).toBe(true);
});

test('壊れたリプレイや古い保存データからも得点を復元し、無効な球種や速度を使わない',()=>{
  const state=completePlate(createMatch({innings:1,userSide:0,fielding:'manual',level:'standard'}),
    {outcome:'homerun',pitches:2,distance:FIELD.FENCE_CENTER+4,battedType:'fly'});
  const legacy=JSON.parse(matchSnapshot(state));
  for(const replay of [null,{pitch:'toString'},{exit:'NaN'},{pitch:'fastball',speed:400},undefined]){
    legacy.plays[0].replay=replay;
    const loaded=restoreMatch(JSON.stringify(legacy))!;
    expect(loaded.teams[0].runs).toBe(1);
    expect(loaded.last?.atBat.replay).toBeUndefined();
  }
});
