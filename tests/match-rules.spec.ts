import { expect, test } from '@playwright/test';
import {
  advanceHalf, completePlate, createMatch, type MatchState, type Appearance,
  matchSnapshot, restoreMatch, playerAtBat,
} from '../src/components/game-center/games/match/match-rules';

import { boxScore, INITIAL_ORDER, playerAt, playerTraits, runnerNumbers, runningSpeeds, swapPlayers } from '../src/components/game-center/games/match/lineup';

const fresh = (innings:1|3|9=1) => createMatch({innings,userSide:0,fielding:'manual',level:'standard'});
const bat = (state:MatchState,outcome:Appearance['outcome'],data:Partial<Appearance>={}) =>
  completePlate(state,{outcome,pitches:3,distance:0,...data});
function strikeouts(state:MatchState, count=3) {
  for(let i=0;i<count;i++) state=bat(state,'strikeout');
  return state;
}

test('四球は押し出しだけで得点。無関係な走者は進塁しない', () => {
  let s=bat(fresh(),'double');
  s=bat(s,'walk');
  expect(s.bases).toEqual([2,1,0]);
  s=bat(s,'walk');
  expect(s.bases).toEqual([3,2,1]);
  s=bat(s,'walk');
  expect(s.bases).toEqual([4,3,2]);
  expect(s.teams[0]).toMatchObject({runs:1,hits:1,walks:3,pitches:12});
  expect(s.teams[0].line).toEqual([1]);
});

test('満塁本塁打、攻守交代、打順の繰り越し、3アウト以降の二重処理を防ぐ',()=>{
  let s=fresh(3);
  s=bat(bat(bat(s,'walk'),'walk'),'walk');
  s=bat(s,'homerun');
  expect(s.teams[0].runs).toBe(4);
  expect(s.bases).toEqual([0,0,0]);
  s=strikeouts(s);
  expect(s.phase).toBe('change');
  expect(bat(s,'single')).toBe(s);
  s=advanceHalf(s);
  expect(s.half).toBe(1);
  expect(s.outs).toBe(0);
  expect(playerAtBat(s)).toBeFalsy();
  s=advanceHalf(strikeouts(s));
  expect(s.inning).toBe(2);
  expect(s.teams[0].next).toBe(8);
  expect(s.teams[0].line).toEqual([4,0,null]);
  s=bat(bat(s,'strikeout'),'strikeout');
  expect(s.teams[0].next).toBe(1);
});

test('犠飛、6-4-3の併殺、3アウト目で得点しないケースを区別',()=>{
  const fly:Partial<Appearance>={battedType:'fly',distance:90};
  let s=bat(fresh(),'triple');
  s=bat(s,'out',fly);
  expect(s.last?.label).toBe('犠牲フライ');
  expect(s.teams[0].runs).toBe(1);
  s=bat(bat(s,'triple'),'walk');
  s=bat(s,'out',{battedType:'ground',turnTwo:true});
  expect(s.last?.label).toBe('併殺打');
  expect(s.outs).toBe(3);
  expect(s.teams[0].runs).toBe(1);
  const twoOut=bat(strikeouts(bat(fresh(),'triple'),2),'out',fly);
  expect(twoOut.teams[0].runs).toBe(0);
});

test('サヨナラ、同点、最終回裏の省略を状況に応じて判定',()=>{
  let s=advanceHalf(strikeouts(fresh()));
  const tie=strikeouts(s);
  expect(tie.phase).toBe('final');
  expect(tie.reason).toBe('draw');
  s=bat(bat(s,'single'),'homerun');
  expect(s.phase).toBe('final');
  expect(s.reason).toBe('walkoff');
  expect(s.teams[1].runs).toBe(2);
  expect(advanceHalf(s)).toBe(s);
  let t=advanceHalf(strikeouts(fresh(3)));
  t=advanceHalf(strikeouts(bat(t,'homerun')));
  t=advanceHalf(strikeouts(t));
  t=advanceHalf(strikeouts(t));
  t=strikeouts(t);
  expect(t.phase).toBe('final');
  expect(t.reason).toBe('skip');
  expect(t.teams[1].line).toEqual([1,0,null]);
});

test('再開は完了した打席だけから復元し、壊れた端末データを拒否',()=>{
  const s=bat(advanceHalf(strikeouts(bat(fresh(9),'homerun'))),'double');
  expect(restoreMatch(matchSnapshot(s))).toEqual(s);
  const change=strikeouts(fresh(3));
  expect(restoreMatch(matchSnapshot(change))).toEqual(change);
  expect(restoreMatch('{')).toBeNull();
  expect(restoreMatch(matchSnapshot(s).replace('double','invalid'))).toBeNull();
  expect(restoreMatch(matchSnapshot(s).replace('"innings":9','"innings":-2'))).toBeNull();
});

test('一〜九回の試合を繰り返しても得点と走者・アウトの整合性を保つ',()=>{
  const choices=['single','double','walk','homerun','strikeout','out','out','out','triple'] as const;
  let seed=14;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let n=0;n<48;n++) {
    let s=fresh(([1,3,9] as const)[n%3]);
    for(let i=0;i<420 && s.phase!=='final';i++){
      if(s.phase==='change')s=advanceHalf(s);
      const r=rnd();
      s=bat(s,choices[Math.floor(rnd()*choices.length)],{battedType:r>.5?'fly':'ground',distance:80,turnTwo:r<.3});
      const team=s.teams[s.half];
      const runners=s.bases.filter(Boolean);
      expect(new Set(runners).size).toBe(runners.length);
      expect(team.line.reduce<number>((sum,runs)=>sum+(runs??0),0)).toBe(team.runs);
      expect(s.outs).toBeLessThanOrEqual(3);
    }
    expect(s.phase).toBe('final');
  }
});

test('メンバーの重複を防ぎ、打順変更を中断データに含めて守備位置と能力を維持する',()=>{
  const order=swapPlayers(INITIAL_ORDER,0,3);
  expect(INITIAL_ORDER[0]).toBe(8);
  expect(order[0]).toBe(3);
  const options={...fresh(3).options,order};
  const first=playerAt(options,1),fourth=playerAt(options,4);
  expect(first.position).toBe('一塁手');
  expect(playerTraits(first).exitScale).toBeGreaterThan(playerTraits(fourth).exitScale);
  expect(playerTraits(first).runSpeed).toBeLessThan(playerTraits(fourth).runSpeed);
  const s=bat(createMatch(options),'walk');
  const saved=matchSnapshot(s);
  expect(restoreMatch(saved)).toEqual(s);
  expect(runningSpeeds(s)?.[1]).toBe(playerTraits(first).runSpeed);
  expect(restoreMatch(saved.replace('"order":[3,4','"order":[3,3'))).toBeNull();
  expect(restoreMatch(saved.replace('"order":[3,4','"order":[3,0'))).toBeNull();
});

test('浅い安打の生還に走力を反映し、内野ゴロで押し出される走者は打順通りに進む',()=>{
  const fast=bat(bat(fresh(),'double'),'single',{distance:69});
  const order=swapPlayers(INITIAL_ORDER,0,3);
  const slow=bat(bat(createMatch({...fresh().options,order}),'double'),'single',{distance:69});
  expect(fast.teams[0].runs).toBe(1);
  expect(slow.teams[0].runs).toBe(0);
  expect(slow.bases).toEqual([2,0,1]);
  const forced=bat(bat(bat(fresh(),'walk'),'walk'),'out',{battedType:'ground',turnTwo:false});
  expect(forced.bases).toEqual([0,2,1]); // 先に歩いた1番が三塁、2番が二塁。
  expect(forced.outs).toBe(1);
});

test('個人成績の打数から犠飛と四球を除き、併殺の得点は打点に加えない',()=>{
  let s=bat(fresh(3),'triple');
  s=bat(s,'out',{battedType:'fly',distance:80});
  s=bat(s,'walk');
  s=bat(s,'homerun');
  const card=boxScore(s,0);
  expect(card[0]).toMatchObject({atBats:1,hits:1,rbi:0});
  expect(card[1]).toMatchObject({atBats:0,rbi:1,sacrifices:1});
  expect(card[2]).toMatchObject({atBats:0,walks:1});
  expect(card[3]).toMatchObject({atBats:1,hits:1,homers:1,rbi:2});
  expect(boxScore(s,1).every(row=>!row.appearances)).toBeTruthy();
  const twice=bat(bat(bat(fresh(),'triple'),'walk'),'out',{battedType:'ground',turnTwo:true});
  expect(twice.teams[0].runs).toBe(1);
  expect(boxScore(twice,0)[2].rbi).toBe(0);
});

test('打順を変えても打者と走者の背番号、打球の守備位置は再開後まで一致する',()=>{
  const order=swapPlayers(INITIAL_ORDER,0,3);
  let state=createMatch({innings:3,userSide:0,fielding:'manual',level:'standard',order});
  state=bat(bat(state,'walk'),'walk');
  expect(runnerNumbers(state)).toEqual([6,4,3,0]);
  state=bat(state,'out',{battedType:'ground',fielder:3});
  expect(state.last?.label).toBe('ショートゴロ');
  const loaded=restoreMatch(matchSnapshot(state))!;
  expect(loaded.last?.label).toBe('ショートゴロ');
  expect(runnerNumbers(loaded)).toEqual([8,0,4,3]);
  const damaged=JSON.parse(matchSnapshot(state));
  damaged.plays[2].fielder=9;
  expect(restoreMatch(JSON.stringify(damaged))).toBeNull();
});
