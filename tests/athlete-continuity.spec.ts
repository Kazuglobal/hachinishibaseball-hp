import { withoutWebGL } from './canvas-fallback';
import { expect, test, type Page } from '@playwright/test';
import {
  awayBatterPose, BARREL, battingFrame, battingGripPoints, deliveryPhase, DELIVERY_RECOVERY_MS,
  homerunBatterPose, homePitcherPose, pitcherPose, type Point,
} from '../src/components/game-center/shared/player-motion';
import { approachProgress, BATTING, swingClock } from '../src/components/game-center/games/homerun-challenge/batting';
import { PITCHER_ART_SCALE, WINDUP_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';
import { mittFollow } from '../src/components/game-center/games/strike-pitching/pitch-scene';
import { pitchFlightTime } from '../src/components/game-center/shared/baseball-physics';
import { GameResolution } from '../src/components/game-center/shared/game-resolution';

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('描画が遅れ続けても投球中は解像度を変えず、余裕が戻れば構えで復元する',()=>{
  const screen = new GameResolution();
  const ratio=()=>screen.density(364,331,3);
  expect(ratio()).toBe(2);
  expect(screen.sample(240,'setup')).toBe(false);
  expect(screen.sample(36,'setup')).toBe(false);
  for (let i=0;i<20;i++) screen.sample(16,'setup');
  for (let i=0;i<8;i++) expect(screen.sample(33,'delivery')).toBe(false);
  expect(ratio()).toBe(2);
  expect(screen.sample(33,'field')).toBe(true);
  expect(ratio()).toBeGreaterThan(1);
  expect(ratio()).toBeLessThan(1.5);
  for (let i=0;i<200;i++) expect(screen.sample(16,'field')).toBe(false);
  expect(screen.sample(16,'delivery')).toBe(false);
  expect(screen.sample(16,'setup')).toBe(true);
  expect(ratio()).toBe(2);
  expect(screen.sample(230,'setup')).toBe(false);
  expect(screen.sample(188,'setup')).toBe(false);
  expect(screen.sample(217,'setup')).toBe(true);
  expect(ratio()).toBeLessThan(1.5);
});

test('捕手は投球のずれを追い、打たれた瞬間に構えた位置へ戻らない',()=>{
  expect(mittFollow(.52)).toBe(0);
  expect(mittFollow(.76)).toBeCloseTo(.5);
  expect(mittFollow(.999)).toBeCloseTo(mittFollow(1,0),4);
  expect(mittFollow(1,1)).toBeGreaterThan(.999);
  expect(mittFollow(1,120)).toBeCloseTo(.5);
  expect(mittFollow(1,240)).toBe(0);
  expect(mittFollow(1)).toBe(1);
});

async function battingPractice(page:Page) {
  await page.addInitScript(()=>{ Math.random=()=>.458; });
  await page.goto('/game/homerun',{waitUntil:'domcontentloaded'});
  const main=page.locator('main').first();
  const start=main.getByRole('button',{name:/START GAME/});
  await expect(start).toBeVisible();
  const epoch=Date.now();
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+2000));
  await start.tap();
  await page.clock.runFor(96);
  return main;
}

test.describe('打席からの一球',()=>{
  test.use({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:2});

  test('負荷に合わせて描画を軽くしても打席の寸法とタップの狙いを変えない',async({page})=>{
    const main=await battingPractice(page);
    const canvas=main.locator('canvas').first();
    const bounds=(await canvas.boundingBox())!;
    const before=await canvas.evaluate((c:HTMLCanvasElement)=>c.width);
    const x=Math.round(bounds.x+bounds.width*.53);
    const y=Math.round(bounds.y+bounds.height*.6);
    const expected=await page.locator('app-homerun-challenge').evaluate((el,point)=>{
      type Game={screenToZone:(x:number,y:number)=>{x:number;y:number}};
      const {ng}=window as unknown as {ng:{getComponent:(e:Element)=>Game}};
      return ng.getComponent(el).screenToZone(point.x,point.y);
    },{x:x-bounds.x,y:y-bounds.y});
    for(let i=0;i<6;i++) await page.clock.fastForward(48);
    expect(await canvas.evaluate((c:HTMLCanvasElement)=>c.width)).toBeLessThan(before);
    expect(await canvas.boundingBox()).toEqual(bounds);
    await page.touchscreen.tap(x,y);
    const aim=await page.locator('app-homerun-challenge').evaluate(el=>{
      type Game={meetX:()=>number;meetY:()=>number};
      const {ng}=window as unknown as {ng:{getComponent:(e:Element)=>Game}};
      const game=ng.getComponent(el);
      return {x:game.meetX(),y:game.meetY()};
    });
    expect(aim.x).toBeCloseTo(expected.x,3);
    expect(aim.y).toBeCloseTo(expected.y,3);
  });

  test('実際の描画でもインパクトをまたぐ各フレームでバットの先が進む',async({page})=>{
    await withoutWebGL(page);
    await page.addInitScript(()=>{
      const tips:number[][]=[];
      Object.assign(window,{tips});
      const proto=CanvasRenderingContext2D.prototype, gradient=proto.createLinearGradient;
      proto.createLinearGradient=function(x0,y0,x1,y1) {
        if(x0===0 && y0===3.6 && x1===0 && y1===-3.7 && this.canvas.closest('main')) {
          const {x,y}=this.getTransform().transformPoint({x:80,y:0});
          tips.push([performance.now(),x,y]);
        }
        return gradient.call(this,x0,y0,x1,y1);
      };
    });
    const main=await battingPractice(page);
    const plate=BATTING.firstWindupMs+pitchFlightTime(BATTING.firstSpeedKmh)*1000;
    await page.clock.fastForward(Math.floor(plate-BATTING.swingLagMs)-96);
    await main.getByRole('button',{name:/SWING/}).tap();
    const impact=await page.evaluate(lag=>performance.now()+lag,BATTING.swingLagMs);
    await page.clock.runFor(BATTING.swingLagMs+78);
    await expect(main).toHaveAttribute('data-state','flying');
    const samples=await page.evaluate(time=>
      (window as unknown as {tips:number[][]}).tips.filter(([t])=>t>=time-16),impact);
    expect(samples.length).toBeGreaterThanOrEqual(5);
    for(let i=1;i<samples.length;i++) {
      const [,x,y]=samples[i], [,prevX,prevY]=samples[i-1];
      expect(Math.hypot(x-prevX,y-prevY)).toBeGreaterThan(1);
    }
  });

  test('投球動作中に空振りしても同じ投手がリリースし、打席を通過してから次の一球に移る',async({page})=>{
    const main=await battingPractice(page);
    const progress=()=>page.locator('app-homerun-challenge').evaluate(el=>{
      type Timing={pitchStartMs:number;pitchProgress:number};
      const ng=(globalThis as typeof globalThis & {ng:{getComponent(e:Element):Timing}}).ng;
      const {pitchStartMs,pitchProgress}=ng.getComponent(el);
      return {pitchStartMs,pitchProgress};
    });
    const first=await progress();
    await main.getByRole('button',{name:/SWING/}).tap();
    await page.clock.runFor(BATTING.swingLagMs+30);
    await expect(main).toHaveAttribute('data-state','windup');
    await expect(main.getByRole('status').first()).toContainText('空振り');
    await page.clock.fastForward(BATTING.firstWindupMs-96-BATTING.swingLagMs-30+180);
    const ball=await progress();
    expect(ball.pitchStartMs).toBe(first.pitchStartMs);
    expect(ball.pitchProgress).toBeGreaterThan(.25);
    expect(ball.pitchProgress).toBeLessThan(.45);
    await page.clock.fastForward(400);
    expect((await progress()).pitchProgress).toBeGreaterThanOrEqual(1);
    await page.clock.fastForward(DELIVERY_RECOVERY_MS-580);
    await page.clock.runFor(40);
    expect((await progress()).pitchStartMs).toBeGreaterThan(first.pitchStartMs);
    await expect(main).toHaveAttribute('data-state','windup');
  });
});

test('長い溜めでも踏み込みからリリースまでの時間と動作は両カメラで揃う', () => {
  const rear = (ms: number) => homePitcherPose(ms,136.13,98.19,0);
  for (const windup of [WINDUP_MS,920,BATTING.firstWindupMs]) {
    const phase = (ms: number) => deliveryPhase(ms,windup);
    expect(phase(-windup)).toBe(0);
    expect(phase(-.22 * WINDUP_MS)).toBeCloseTo(.8,8);
    expect(phase(0)).toBe(1);
    expect(phase(-260)-phase(-260.01)).toBeCloseTo(phase(-259.99)-phase(-260),7);
    for (const ms of [-260,-167,-80,-5,0,26,124,258,475,720,DELIVERY_RECOVERY_MS]) {
      const front = pitcherPose(phase(ms));
      expect(front.delivery).toEqual(rear(ms).delivery);
      expect(front.plant).toBe(rear(ms).plant);
    }
  }
  const set=rear(-WINDUP_MS);
  expect(rear(DELIVERY_RECOVERY_MS)).toEqual(set);
  expect(set.delivery!.gather).toBe(1);
  expect(rear(-90).delivery!.gather).toBe(0);
  expect(rear(-26).delivery!.extendFingers).toBeLessThan(rear(0).delivery!.extendFingers);
  expect(rear(0).delivery!.extendFingers).toBeLessThan(rear(39).delivery!.extendFingers);
  expect(rear(295).delivery!.extendFingers).toBeLessThan(.1);
});

test('両視点で肘を曲げて腕をしならせ、肩から手まで伸びたところで離球する', () => {
  for(const rear of [true,false]) {
    // This angle is measured in the rendered image. It checks the arm
    // silhouette, independently of how far the pitcher is from the camera.
    const bend=(ms:number)=>{
      const p=rear ? homePitcherPose(ms,136.13,98.19,0) : pitcherPose(deliveryPhase(ms));
      const [x,y]=p.elbows[0];
      const angle=([a,b]:Point)=>Math.atan2(b-y,a-x);
      return Math.acos(Math.cos(angle(p.shoulders[0])-angle(p.hand)))*180/Math.PI;
    };
    expect(bend(-55)).toBeLessThan(120);
    expect(bend(-20)).toBeGreaterThan(bend(-55));
    expect(bend(0)).toBeGreaterThan(150);
    expect(bend(0)).toBeGreaterThan(bend(-20));
    expect(bend(50)).toBeLessThan(90);
  }
});

test('構えの呼吸で手やバットが動いても、足と離球点とインパクトはぶれない',()=>{
  const rear=(ms:number,idle:number)=>homePitcherPose(ms,136.13,98.19,idle);
  expect(rear(-WINDUP_MS,-1).feet).toEqual(rear(-WINDUP_MS,1).feet);
  expect(gap(rear(-WINDUP_MS,-1).glove,rear(-WINDUP_MS,1).glove)).toBeGreaterThan(6);
  expect(rear(0,-1)).toEqual(rear(0,1));
  const at=(swing:number,idle:number)=>homerunBatterPose(0,swing,85,81,idle);
  expect(at(0,-1).feet).toEqual(at(0,1).feet);
  expect(gap(at(0,-1).tip,at(0,1).tip)).toBeGreaterThan(10);
  expect(at(1,-1)).toEqual(at(1,1));
});

test('投げ腕を上げるときも振り下ろすときも前腕の方向が一コマで跳ばない',()=>{
  for (const rear of [true,false]) {
    const angle=(ms:number)=>{
      const p=rear ? homePitcherPose(ms,136.13,98.19,0) : pitcherPose(deliveryPhase(ms));
      const [x,y]=p.elbows[0];
      return Math.atan2(p.hand[1]-y,p.hand[0]-x);
    };
    let peak=0;
    for(let ms=-WINDUP_MS;ms<DELIVERY_RECOVERY_MS;ms++) {
      const delta=angle(ms+1000/60)-angle(ms);
      const shortest=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
      peak=Math.max(peak,shortest*180/Math.PI);
    }
    expect(peak).toBeLessThan(36);
  }
});

test('軸足のつま先、着地した前足、両腕の関節を構えに戻るまで追跡する', () => {
  for (const rear of [true,false]) {
    const scale=rear ? PITCHER_ART_SCALE : 1;
    const pose=(ms:number)=>rear ? homePitcherPose(ms,136.13,98.19,0) : pitcherPose(deliveryPhase(ms));
    const planted=pose(0);
    let shortest=Infinity, peakSpeed=0, slide=0, pivotSlip=0;
    let prev=pose(-WINDUP_MS);
    for(let ms=1-WINDUP_MS;ms<=DELIVERY_RECOVERY_MS;ms++) {
      const p=pose(ms);
      for(const i of [0,1]) {
        const wrist=i ? p.glove : p.hand;
        shortest=Math.min(shortest,gap(wrist,p.elbows[i])/scale,gap(p.shoulders[i],p.elbows[i])/scale);
        peakSpeed=Math.max(peakSpeed,gap(p.elbows[i],prev.elbows[i])/scale,gap(wrist,i?prev.glove:prev.hand)/scale);
      }
      if(ms>=-167 && ms<=470) {
        slide=Math.max(slide,gap(p.feet[1],planted.feet[1]),Math.abs(p.toes[1]-planted.toes[1]),1-p.plant);
      }
      if(rear && ms < -10) {
        const a=p.toes[0];
        pivotSlip=Math.max(pivotSlip,gap([70,487],[p.feet[0][0]+26*Math.cos(a),p.feet[0][1]+26*Math.sin(a)]));
      }
      prev=p;
    }
    expect(shortest).toBeGreaterThan(10);
    expect(peakSpeed).toBeLessThan(1.55);
    expect(slide).toBe(0);
    expect(pivotSlip).toBeLessThan(1e-6);
  }
});

test('引き手と押し手の肘が反転せず、グリップを追って反対の肩まで回る', () => {
  const pose=(ms:number)=>{
    const f=battingFrame(ms,ms,BATTING.swingLagMs);
    return homerunBatterPose(f.load,f.swing,85,81,0,f.landing);
  };
  const ready=pose(-190), hit=pose(0), finish=pose(220);
  const hands=battingGripPoints(ready.grip,ready.bat);
  expect(ready.elbows[0][0]).toBeLessThan(hands.trail[0]);
  expect(ready.elbows[1][0]).toBeGreaterThan(hands.lead[0]);
  expect(hit.elbows[0][1]).toBeGreaterThan(hit.elbows[1][1]+15);
  expect(hit.depth.elbows[0]).toBeLessThan(hit.depth.elbows[1]);
  expect(finish.grip[0]).toBeLessThan(finish.shoulders[1][0]);
  expect(finish.depth.roll).toBe(1);
  expect(pose(800)).toEqual(pose(-700));
});

test('大きく外れた球を追っても腕を伸ばしすぎず、手首と肘が潰れない', () => {
  let shortest=Infinity,longest=0,separation=Infinity,peakSpeed=0;
  for(const x of [-2.3,-1.5,-1,0,1,1.5,2.3]) for(const y of [-2.3,-1,0,1,2.3]) {
    const tx=240-34.68*x, ty=178.8-37.2*y;
    const at=(ms:number)=>awayBatterPose(ms,tx,ty,true,false,0);
    let prev=at(-141);
    for(let ms=-138;ms<=800;ms+=3) {
      const p=at(ms);
      const hands=battingGripPoints(p.grip,p.bat,1.14);
      for(const i of [0,1]) {
        const arm=gap(p.shoulders[i],p.elbows[i])/1.14;
        const forearm=gap(p.elbows[i],i?hands.lead:hands.trail)/1.14;
        shortest=Math.min(shortest,arm,forearm);
        longest=Math.max(longest,arm,forearm);
        peakSpeed=Math.max(peakSpeed,gap(p.elbows[i],prev.elbows[i])/3/1.14);
      }
      separation=Math.min(separation,gap(...p.elbows)/1.14);
      if(ms===0) {
        expect(p.grip[0]+BARREL*(p.tip[0]-p.grip[0])).toBeCloseTo(tx,6);
        expect(p.grip[1]+BARREL*(p.tip[1]-p.grip[1])).toBeCloseTo(ty,6);
      }
      prev=p;
    }
  }
  expect(shortest).toBeGreaterThan(8);
  expect(longest).toBeLessThanOrEqual(32);
  expect(separation).toBeGreaterThan(14);
  expect(peakSpeed).toBeLessThan(2);
});

test('前足を高く上げた瞬間の早振りも膝と足が瞬間移動しない', () => {
  let peakSpeed=0;
  for(const timing of [-1400,-500,-320,-260,-180,-95,0,90]) {
    const pose=(ms:number)=>{
      const f=battingFrame(ms+timing,ms,BATTING.swingLagMs);
      return homerunBatterPose(f.load,f.swing,85,81,0,f.landing);
    };
    let prev=pose(-141);
    for(let ms=-140;ms<=0;ms++) {
      const p=pose(ms);
      peakSpeed=Math.max(peakSpeed,gap(p.feet[1],prev.feet[1]),gap(p.knees[1],prev.knees[1]));
      prev=p;
    }
    expect(prev.feet[1]).toEqual(pose(210).feet[1]);
  }
  expect(peakSpeed).toBeLessThan(.6);
});

test('判定がフレームの間にあってもバットが止まらず、補助付きの投球も芯へ連続して進む', () => {
  const flight=491.5;
  for(const timing of [-108,-45,0,51,121]) {
    const impact=flight+timing, start=impact-BATTING.swingLagMs;
    expect(approachProgress(start,flight,timing)).toBeCloseTo(start/flight,9);
    expect(approachProgress(impact,flight,timing)).toBeCloseTo(1,9);
    for(const hz of [24,30,60,90,120,144]) {
      const dt=1000/hz;
      const first=Math.ceil(impact/dt)*dt;
      expect(swingClock(first,start)).toBeCloseTo(first-impact,8);
      expect(swingClock(first+dt,start)-swingClock(first,start)).toBeCloseTo(dt,8);
      let last=0;
      for(let ms=dt;ms<impact;ms+=dt) {
        const p=approachProgress(ms,flight,timing);
        expect(p).toBeGreaterThan(last);
        expect(p).toBeLessThan(1);
        last=p;
      }
    }
  }
});
