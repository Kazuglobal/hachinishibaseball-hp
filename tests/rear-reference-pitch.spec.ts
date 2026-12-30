import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import {
  PITCH_COCK_MS, PITCH_PLANT_MS, PITCH_STRIDE_MS, PHOTO_WINDUP_MS, referenceRearPitcherPose,
} from '../src/components/game-center/games/strike-pitching/reference-pitch-motion';
import type { Point } from '../src/components/game-center/shared/player-motion';
import { controlSweepMs, POWER_SWEEP_MS, SET_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';

const release:Point=[136.13,98.19];
const pose=(ms:number)=>referenceRearPitcherPose(ms,...release,0);
const d=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

test('後方視点で横向きの構えから踏み出し、着地後に胸と腕を回す',()=>{
  const set=pose(-PHOTO_WINDUP_MS),stride=pose(PITCH_STRIDE_MS);
  const plant=pose(PITCH_PLANT_MS),cock=pose(PITCH_COCK_MS);
  expect(set.chestYaw!).toBeGreaterThan(1);
  expect(d(set.hand,set.glove)).toBeLessThan(5);
  expect(stride.hand[0]-stride.shoulders[0][0]).toBeGreaterThan(52);
  expect(stride.hand[1]).toBeGreaterThan(stride.shoulders[0][1]+18);
  expect(stride.hand[0]-stride.glove[0]).toBeGreaterThan(132);
  expect(stride.feet[1][1]).toBeLessThan(plant.feet[1][1]-25);
  expect(plant.chestYaw!-plant.hipYaw!).toBeGreaterThan(.34);
  expect(cock.elbows[0][1]-cock.hand[1]).toBeGreaterThan(33);
  expect(cock.armDepth!).toBeLessThan(.35);
  expect(cock.feet[1]).toEqual(plant.feet[1]);
  expect(cock.feet[1]).toEqual(pose(255).feet[1]);
  expect(pose(0).hand).toEqual(release);
  expect(pose(-5).hand[0]).toBeLessThan(pose(0).hand[0]);
  expect(pose(5).hand[0]).toBeGreaterThan(pose(0).hand[0]);
  for(let ms=-PHOTO_WINDUP_MS;ms<680;ms+=4) {
    const p=pose(ms),n=pose(ms+4);
    expect(d(p.hand,n.hand)).toBeLessThan(18);
    expect(d(p.glove,n.glove)).toBeLessThan(17);
    expect(d(p.elbows[0],p.shoulders[0])).toBeLessThan(74.001);
    expect(d(p.elbows[0],p.hand)).toBeLessThan(74.001);
    expect(d(p.elbows[1],p.shoulders[1])).toBeLessThan(69.001);
    expect(d(p.elbows[1],p.glove)).toBeLessThan(69.001);
  }
});

type Timing={now:number; pitchFlightMs:number; pitchStartMs:number};
async function readTiming(page:Page):Promise<Timing> {
  return page.locator('app-strike-pitching').evaluate(host=>{
    const g=globalThis as typeof globalThis & {ng:{getComponent(el:Element):Timing}};
    const {now,pitchFlightMs,pitchStartMs}=g.ng.getComponent(host);
    return {now,pitchFlightMs,pitchStartMs};
  });
}
async function saveFrame(page:Page, name:string) {
  if(!process.env.PHOTO_PITCH_FRAMES) return;
  const png=await page.locator('main.mound canvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL().split(',')[1]);
  writeFileSync(process.env.PHOTO_PITCH_FRAMES+'-'+name+'.png',Buffer.from(png,'base64'));
}

test.use({hasTouch:true,viewport:{width:390,height:844}});
test('スマホ操作で両方のフォームを通り、離球とストライク判定まで進む',async({page})=>{
  await page.addInitScript(()=>{
    window.localStorage.setItem('hachinishi.game.uniform.v1','pinstripe');
    Math.random=()=>.99;
  });
  await page.goto('/game/pitching',{waitUntil:'domcontentloaded'});
  const main=page.locator('main.mound');
  const button=(name:RegExp)=>main.getByRole('button',{name});
  await expect(button(/START GAME/)).toBeVisible();
  // Stop the clock before the first meter starts. A slow browser must not
  // advance the delivery between a touchscreen tap and a later pauseAt.
  const epoch=Date.now();
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+2000));
  await button(/音 ON/).tap();
  await button(/START GAME/).tap();
  await page.clock.runFor(32);
  await button(/ストレート/).tap();
  await page.clock.runFor(32);
  await button(/真ん中/).tap();
  await page.clock.runFor(POWER_SWEEP_MS/2);
  const stop=button(/STOP/);
  await stop.tap();
  await page.clock.runFor(SET_MS+controlSweepMs(50,100)/2);
  expect(Number(await main.locator('.values strong').first().textContent())).toBeGreaterThanOrEqual(41);
  const box=(await stop.boundingBox())!;
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  await page.clock.runFor(32);
  await expect(main).toHaveAttribute('data-state','throwing');
  const begin=await readTiming(page);
  for(const [name,phase] of [['stride',PITCH_STRIDE_MS],['cock',PITCH_COCK_MS],['release',0]] as const) {
    const t0=await page.evaluate(()=>performance.now());
    await page.clock.runFor(Math.max(0,begin.pitchStartMs+phase-t0+8));
    const actual=(await readTiming(page)).now-begin.pitchStartMs;
    expect(Math.abs(actual-phase)).toBeLessThanOrEqual(18);
    await saveFrame(page,name);
  }
  // Resume in mid-flight. Neither the ball's spin clock nor the pose
  // should have advanced by the time spent looking at the pause menu.
  await page.clock.runFor(64);
  const beforePause=await readTiming(page);
  await button(/一時停止/).tap();
  await page.clock.runFor(1360);
  expect(await readTiming(page)).toEqual(beforePause);
  await button(/プレーを再開/).tap();
  await page.clock.runFor(32);
  const afterPause=await readTiming(page);
  expect(afterPause.pitchStartMs).toBe(beforePause.pitchStartMs);
  expect(afterPause.now-beforePause.now).toBeGreaterThan(0);
  expect(afterPause.now-beforePause.now).toBeLessThanOrEqual(48);
  await page.clock.runFor(begin.pitchFlightMs+48);
  await expect(main.locator('.log li').first()).toContainText('見逃しストライク');
});
