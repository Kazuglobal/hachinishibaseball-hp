import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import {
  PHOTO_COCK_MS, PHOTO_PLANT_MS, PHOTO_STRIDE_MS, PHOTO_WINDUP_MS, referenceRearPitcherPose,
} from '../src/components/game-center/games/strike-pitching/reference-pitch-motion';
import type { Point } from '../src/components/game-center/shared/player-motion';

const release:Point=[136.13,98.19];
const pose=(ms:number)=>referenceRearPitcherPose(ms,...release,0);
const d=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

test('連続した投球の中で、白ストライプの腕の開きとグレー赤のトップを通る',()=>{
  const stride=pose(PHOTO_STRIDE_MS),cock=pose(PHOTO_COCK_MS);
  // Stride: the ball is still well back from the shoulder and glove
  // elbow is extended out before the wrist folds towards the plate.
  expect(stride.hand[0]-stride.shoulders[0][0]).toBeGreaterThan(90);
  expect(stride.hand[1]).toBeGreaterThan(stride.shoulders[0][1]+24);
  expect(stride.hand[0]-stride.glove[0]).toBeGreaterThan(215);
  expect(stride.elbows[1][0]).toBeLessThan(stride.shoulders[1][0]-34);
  expect(stride.glove[1]-stride.elbows[1][1]).toBeGreaterThan(34);
  expect(stride.feet[1][0]-stride.feet[0][0]).toBeGreaterThan(95);
  // Top: ball above the cap, glove down by the lead hip and trail heel lifted.
  expect(Math.abs(cock.hand[0]-cock.head[0])).toBeLessThan(9);
  expect(cock.head[1]-cock.hand[1]).toBeGreaterThan(36);
  expect(Math.abs(cock.glove[1]-cock.hip[1])).toBeLessThan(10);
  expect(cock.toes[0]).toBeGreaterThan(.45);
  expect(cock.armDepth!).toBeLessThan(.28);
  expect(cock.feet[1]).toEqual(pose(PHOTO_PLANT_MS).feet[1]);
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
  await page.clock.install();
  await page.addInitScript(()=>{
    window.localStorage.setItem('hachinishi.game.uniform.v1','pinstripe');
    Math.random=()=>.99;
  });
  await page.goto('/game/pitching',{waitUntil:'domcontentloaded'});
  const main=page.locator('main.mound');
  const button=(name:RegExp)=>main.getByRole('button',{name});
  await button(/音 ON/).tap();
  await button(/START GAME/).tap();
  await button(/ストレート/).tap();
  await button(/真ん中/).tap();
  const stop=button(/STOP/);
  await stop.tap();
  await page.waitForFunction(()=>Number(document.querySelector('.values strong')?.textContent)>=41);
  const box=(await stop.boundingBox())!;
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  await expect(main).toHaveAttribute('data-state','throwing');
  await page.clock.pauseAt(await page.evaluate(()=>new Date(Date.now()+45)));
  const begin=await readTiming(page);
  for(const [name,phase] of [['stride',PHOTO_STRIDE_MS],['cock',PHOTO_COCK_MS],['release',0]] as const) {
    const t0=await page.evaluate(()=>performance.now());
    await page.clock.runFor(Math.max(0,begin.pitchStartMs+phase-t0+8));
    const actual=(await readTiming(page)).now-begin.pitchStartMs;
    expect(Math.abs(actual-phase)).toBeLessThanOrEqual(18);
    await saveFrame(page,name);
  }
  await page.clock.runFor(begin.pitchFlightMs+48);
  await expect(main.locator('.log li').first()).toContainText('見逃しストライク');
});
