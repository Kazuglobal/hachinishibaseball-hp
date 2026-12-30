import { withoutWebGL } from './canvas-fallback';
import { expect, test, type Page } from '@playwright/test';
import { FIELD, PITCH_TYPE_LIST, breakOffsetAt, isStrike } from '../src/components/game-center/shared/baseball-physics';
import { battedSprayRadians, pitchLanePosition, resolveRelease, SET_MS } from '../src/components/game-center/games/strike-pitching/pitch-model';

test('左投手は離球点と横変化が反転するだけで、縦の変化と狙ったコースを変えない', () => {
  const target = { x: .21, y: .68 }, speed = .51;
  for (const pitch of PITCH_TYPE_LIST) {
    const positions = ([0, .23, .66, .9, 1] as const);
    for (const p of positions) {
      const rhs = pitchLanePosition(pitch, target, p, speed, 'right');
      const lhs = pitchLanePosition(pitch, target, p, speed, 'left');
      const bend = breakOffsetAt(pitch,p);
      expect(rhs.x).toBeCloseTo(-.35 + (target.x + .35) * p + bend.x, 12);
      expect(lhs.x - p * target.x).toBeCloseTo(-(rhs.x - p * target.x), 12);
      expect(lhs.y).toBeCloseTo(rhs.y, 12);
    }
    for (const hand of ['left','right'] as const) {
      const end = pitchLanePosition(pitch, target, 1, speed, hand);
      expect(end.x).toBeCloseTo(target.x, 12);
      expect(end.y).toBeCloseTo(target.y, 12);
      const aim = {x: .5, y: -.5}, perfect = resolveRelease(pitch, aim, 70, 50, 100, hand);
      expect(perfect.actual).toEqual(aim);
      expect(isStrike(perfect.actual)).toBeTruthy();
    }
    const missRight = resolveRelease(pitch, {x:0,y:0}, 70, 18, 100, 'right');
    const missLeft = resolveRelease(pitch, {x:0,y:0}, 70, 18, 100, 'left');
    expect(missLeft.actual.x).toBeCloseTo(-missRight.actual.x, 12);
    expect(missLeft.actual.y).toBe(missRight.actual.y);
    expect(missLeft.speed).toBe(missRight.speed);
  }
  expect(battedSprayRadians(32,'left')).toBe(-battedSprayRadians(32,'right'));
});

declare global {
  interface Window {
    pitchSides: {
      held?: number;
      bat?: { grip: number; barrel: number; y: number; reversed: boolean };
      ball?: { x: number; y: number };
      nishi?: number;
      flight: {x: number; y: number}[];
    }
  }
}

async function observePitching(page: Page) {
  await withoutWebGL(page);
  // Read actual painted geometry using the browser's transforms. No game-state/rule stubs.
  await page.addInitScript(() => {
    // The classic jersey uses canvas lettering. The two photo kits use traced paths.
    localStorage.setItem('hachinishi.game.uniform.v1','classic');
    const observed = window.pitchSides = {flight: []} as Window['pitchSides'];
    const ctx = CanvasRenderingContext2D.prototype;
    const ellipse = ctx.ellipse, line = ctx.createLinearGradient, radial = ctx.createRadialGradient, text = ctx.fillText;
    ctx.ellipse = function (...a) {
      if (a[2] === 3.8 && a[3] === 3.8 && this.canvas.closest('main.mound')) {
        observed.held = this.getTransform().transformPoint({x:a[0],y:a[1]}).x / this.canvas.width;
      }
      return ellipse.apply(this,a);
    };
    ctx.createLinearGradient = function (...a) {
      if (a[0] === 0 && a[1] === 3.6 && a[2] === 0 && a[3] === -3.7 && this.canvas.closest('main.mound')) {
        const m = this.getTransform(), grip=m.transformPoint({x:0,y:0}), barrel=m.transformPoint({x:68,y:0});
        observed.bat = { grip:grip.x/this.canvas.width, barrel:barrel.x/this.canvas.width,
          y:barrel.y/this.canvas.height, reversed:m.a*m.d-m.b*m.c<0 };
      }
      return line.apply(this,a);
    };
    ctx.createRadialGradient = function (...a) {
      if (a[2] === 0 && a[5] > 0 && Math.abs((a[4]-a[1])/a[5]-.37)<1e-6 && this.canvas.closest('main.mound')) {
        const xy=this.getTransform().transformPoint({x:a[3],y:a[4]});
        observed.ball={x:xy.x/this.canvas.width,y:xy.y/this.canvas.height};
        if (observed.flight.length < 300) observed.flight.push(observed.ball);
      }
      return radial.apply(this,a);
    };
    ctx.fillText = function (...a) {
      if (a[0] === 'NISHI' && this.canvas.closest('main.mound')) {
        const m=this.getTransform();
        observed.nishi=m.a*m.d-m.b*m.c;
      }
      return text.apply(this,a);
    };
  });
  await page.goto('/game/pitching',{waitUntil:'domcontentloaded'});
  const main = page.locator('main.mound');
  await expect(main).toHaveAttribute('data-state','ready');
  const controls = main.locator('app-handedness');
  return {
    main, controls,
    hand(name: string) { return controls.getByText(name,{exact:true}); },
    radio(name: string) { return controls.getByRole('radio',{name,exact:true}); },
    geometry() { return page.evaluate(() => window.pitchSides); },
  };
}

test.use({ hasTouch: true, viewport: {width:390,height:844} });

test('構えで投手の両手と打者のバットが動き、動きを減らす設定では静止する',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  const {main,geometry}=await observePitching(page);
  const start=await geometry();
  await expect.poll(async()=>{
    const next=await geometry();
    return Math.min(Math.abs(next.held!-start.held!),Math.abs(next.bat!.barrel-start.bat!.barrel));
  }).toBeGreaterThan(.0001);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(main).toHaveAttribute('data-state','ready');
  const still=await geometry();
  await page.evaluate(()=>new Promise<void>(resolve=>{
    const start=performance.now();
    const tick=(t:number)=>t-start>=200 ? resolve() : requestAnimationFrame(tick);
    requestAnimationFrame(tick);
  }));
  const after=await geometry();
  expect(after.held).toBe(still.held);
  expect(after.bat).toEqual(still.bat);
});

test('ストライクピッチングで左右を独立して切り替え、軌道・表示・着弾が一致する', async ({page}) => {
  // Compare identical instants of the set. Breathing and bat waggle
  // otherwise move the grip between the three touchscreen taps.
  await page.emulateMedia({reducedMotion:'reduce'});
  const {main, controls, hand, radio, geometry} = await observePitching(page);
  await expect(radio('右投げ')).toBeChecked();
  await expect(radio('右打ち')).toBeChecked();
  if (process.env.PITCH_HAND_SHOTS) await main.locator('canvas').screenshot({ path: process.env.PITCH_HAND_SHOTS + '-right-right.png' });
  const right = await geometry();
  expect(right.held).toBeLessThan(.5);
  expect(right.bat?.grip).toBeGreaterThan(.5);
  await hand('左投げ').tap();
  await expect(radio('左投げ')).toBeChecked();
  await expect(radio('右打ち')).toBeChecked();
  const left = await geometry();
  expect(left.held).toBeCloseTo(1 - right.held!, 7);
  expect(left.bat).toEqual(right.bat);
  expect(left.nishi).toBeGreaterThan(0); // ロゴを鏡文字にしない
  await hand('左打ち').tap();
  await expect(radio('左打ち')).toBeChecked();
  if (process.env.PITCH_HAND_SHOTS) await main.screenshot({ path: process.env.PITCH_HAND_SHOTS + '-left-left.png' });
  const both = await geometry();
  expect(both.held).toBe(left.held);
  expect(both.bat?.grip).toBeCloseTo(1 - right.bat!.grip,7);
  expect(both.bat?.reversed).toBeTruthy();

  await page.reload({waitUntil:'domcontentloaded'});
  await expect(radio('左投げ')).toBeChecked();
  await expect(radio('左打ち')).toBeChecked();
  await hand('右投げ').tap();
  await expect(radio('左打ち')).toBeChecked();
  expect((await geometry()).held).toBeCloseTo(right.held!,7);
  await hand('左投げ').tap();
  await main.getByRole('button',{name:/START GAME/}).tap();
  await expect(controls).toHaveCount(0);
  await expect(main.getByRole('button',{name:/スライダー/})).toContainText('右へ');
  await main.getByRole('button',{name:/スライダー/}).tap();
  // コース右中を実際の画面で指定し、弾道の右始動と捕球側を確認する。
  const canvas = main.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const target = { x:.5+FIELD.ZONE_WIDTH/8*.6,
    y:1/15+(2.1-(FIELD.ZONE_TOP+FIELD.ZONE_BOTTOM)/2)/3 };
  await page.touchscreen.tap(box.x + target.x*box.width,box.y + target.y*box.height);
  const stop = main.getByRole('button',{name:/STOP/});
  await stop.tap();
  await expect(main.locator('.scale')).toContainText('右高め');
  await expect(main.locator('.scale')).toContainText('左低め');
  await page.evaluate(() => { Math.random = () => .01; });
  await page.waitForTimeout(SET_MS);
  const stopBox=(await stop.boundingBox())!;
  await page.waitForFunction(() => Number(document.querySelector('.values strong')?.textContent)>=44);
  await page.touchscreen.tap(stopBox.x+stopBox.width/2,stopBox.y+stopBox.height/2);
  await expect(main.locator('.log li').first()).toContainText('空振り');
  if (process.env.PITCH_HAND_SHOTS) await canvas.screenshot({ path: process.env.PITCH_HAND_SHOTS + '-left-result.png' });
  const flight = (await geometry()).flight;
  expect(flight.length).toBeGreaterThan(6);
  expect(flight[0].x).toBeGreaterThan(.59); // 左投手の右側から離球
  expect(Math.abs(flight.at(-1)!.x-target.x)).toBeLessThan(.024);
  await expect(main.locator('.chart span').last()).toHaveAttribute('title','スライダー 空振り');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});


test('結果画面から左右の設定へ戻ると成績を再送せず、新しい試合に切り替わる', async ({page}) => {
  const {main, radio, hand} = await observePitching(page);
  await hand('左打ち').tap();
  await main.getByRole('button',{name:/START GAME/}).tap();
  await page.locator('app-strike-pitching').evaluate(host => {
    // Isolate the results UI from the separate real-input pitch and scoring test.
    type Writable<T> = {set(value: T): void};
    const ng = (globalThis as typeof globalThis & {ng: {
      getComponent(el: Element): {score: Writable<number>; pitchCount: Writable<number>;
        gameState: Writable<string>; rankingSaving: Writable<boolean>};
      applyChanges(c: object): void;
    }}).ng;
    const game = ng.getComponent(host);
    game.score.set(1600);
    game.pitchCount.set(11);
    game.rankingSaving.set(true);
    game.gameState.set('gameover');
    ng.applyChanges(game);
  });
  const settings = page.getByRole('button',{name:'左右設定を変える'});
  await expect(settings).toBeDisabled();
  await page.locator('app-strike-pitching').evaluate(host => {
    const ng = (globalThis as typeof globalThis & {ng: {
      getComponent(el: Element): {rankingSaving: {set(value: boolean): void}};
      applyChanges(c: object): void;
    }}).ng;
    const game = ng.getComponent(host);
    game.rankingSaving.set(false);
    ng.applyChanges(game);
  });
  const writes: string[] = [];
  page.on('request',r=> { if (r.method() === 'POST') writes.push(r.url()); });
  await settings.tap();
  await expect(page.locator('app-game-result')).toHaveCount(0);
  await expect(main).toHaveAttribute('data-state','ready');
  await expect(main.locator('.stats')).not.toContainText('1,600');
  await expect(radio('左打ち')).toBeChecked();
  await hand('右打ち').tap();
  await expect(radio('右打ち')).toBeChecked();
  expect(writes).toEqual([]);
});
