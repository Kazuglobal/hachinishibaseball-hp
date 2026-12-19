import { expect, test } from '@playwright/test';
import { FIELD } from '../src/components/game-center/shared/baseball-physics';
import { pitcherPose } from '../src/components/game-center/shared/player-motion';
import { FRONT_PLANT_PHASE, moundDeliveryDepth, moundFrontLock, moundPivotLock } from '../src/components/game-center/games/homerun-challenge/batting';

test('軸足から前足に体重を移し、前足を置いた後も腰は進む。離球点は動かさない', () => {
  const distance=FIELD.MOUND_TO_PLATE-1.4, camera=9;
  const viewScale=(z:number)=>2200/(z+camera);
  const pos=(x:number,y:number,z:number)=>{
    const scale=viewScale(z);return [x*scale,(1.7-y)*scale];
  };
  expect(moundDeliveryDepth(0,1.4)).toBe(1.4);
  expect(moundDeliveryDepth(.6,1.4)).toBeLessThan(1.4);
  expect(moundDeliveryDepth(FRONT_PLANT_PHASE,1.4)).toBeGreaterThan(0);
  expect(moundDeliveryDepth(1,1.4)).toBe(0);
  expect(moundDeliveryDepth(1.22,1.4)).toBeLessThan(0);
  expect(moundDeliveryDepth(2,1.4)).toBe(1.4);
  const p=pitcherPose(1), hand=pos(p.hand[0]/100,-p.hand[1]/100,distance+moundDeliveryDepth(1,1.4));
  expect(hand).toEqual(pos(-.35,1.85,distance));
  expect(moundPivotLock(.55)).toBe(1);
  expect(moundPivotLock(.94)).toBeLessThan(1);
  expect(moundPivotLock(1.1)).toBe(0);
  expect(moundFrontLock(.75)).toBe(0);
  for(const t of [.8,.9,1,1.24,1.52]) expect(moundFrontLock(t)).toBe(1);
  expect(moundFrontLock(1.8)).toBe(0);
});

test('土を押す後ろ足は踵が上がってもつま先が滑らない', async () => {
  const { moundShoeAnchor } = await import('../src/components/game-center/games/homerun-challenge/ballpark');
  const field={ x:410, y:293, scale:92 }, body={ x:412, y:302, scale:97 };
  const initial:[number,number]=[4,-2.5], at=.1;
  const stud=(t:number) => [11*Math.cos(t)-2*Math.sin(t),11*Math.sin(t)+2*Math.cos(t)];
  for(const angle of [.1,.24,.42,.55]) {
    const shoe=moundShoeAnchor(body,field,initial,at,angle,[12,25],1);
    expect(body.x+(shoe[0]+stud(angle)[0])*body.scale/100)
      .toBeCloseTo(field.x+(initial[0]+stud(at)[0])*field.scale/100,9);
    expect(body.y+(shoe[1]+stud(angle)[1])*body.scale/100)
      .toBeCloseTo(field.y+(initial[1]+stud(at)[1])*field.scale/100,9);
  }
  expect(moundShoeAnchor(body,field,initial,at,.5,[2,-6],0)).toEqual([2,-6]);
});

test('打席カメラの体は離球の直前に停止せず、同じ離球面を前進しながら通過する', () => {
  const at=(t:number)=>moundDeliveryDepth(t,1.4), dt=.001;
  const pre=(at(1)-at(1-dt))/dt, post=(at(1+dt)-at(1))/dt;
  expect(at(1)).toBe(0);
  expect(pre).toBeLessThan(-.5);
  expect(post).toBeLessThan(-.5);
  expect(Math.abs(pre-post)).toBeLessThan(.02);
});
