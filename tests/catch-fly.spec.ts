import { test, expect } from '@playwright/test';
import { CATCH, limitOutfield, planFly, runVelocity, samplePath } from '../src/components/game-center/games/catch-fly/catch-dynamics';
import { fenceDistanceAt } from '../src/components/game-center/shared/baseball-physics';

test('捕球点はグラブの高さ。風のある12球でも外野手が走って間に合う', () => {
  let state = 91821;
  const rng = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const failures = [];
  for (let i = 0; i < 100; i++) {
    let x = 0, z = 84;
    for (let n = 1; n <= 12; n++) {
      const shot = planFly(n, x, z, rng);
      const angle = Math.atan2(shot.landing.x, shot.landing.z) * 180 / Math.PI;
      const height = samplePath(shot.path, shot.meetTime).h;
      const travel = shot.gap / CATCH.speed + CATCH.speed / (2 * CATCH.acceleration);
      if (Math.abs(height - 1.75) > 1e-5 || shot.distance > fenceDistanceAt(angle) ||
          shot.meetTime < travel + CATCH.reveal + .35) {
        failures.push({ n, x, z, height, travel, meetTime: shot.meetTime });
      }
      x = shot.meet.x; z = shot.meet.z;
    }
  }
  expect(failures).toEqual([]);
});

test('斜めに全力疾走しても制限速度内で減速。フェンスの外に出ない', () => {
  for (const fps of [30, 60, 120]) {
    let x = 0, z = 84, vx = 0, vz = 0, max = 0, overshoot = 0;
    for (let frame = 0; frame < fps * 4; frame++) {
      for (let j = 0; j < 120 / fps; j++) {
        if (Math.hypot(12 - x, 93 - z) < .06 && Math.hypot(vx, vz) < 2) break;
        const v = runVelocity(12 - x, 93 - z, vx, vz, CATCH.step, true);
        vx = v.x; vz = v.z;
        x += vx * CATCH.step; z += vz * CATCH.step;
        max = Math.max(max, Math.hypot(vx, vz));
        overshoot = Math.max(overshoot, x - 12, z - 93);
      }
    }
    expect(max).toBeCloseTo(CATCH.speed, 5);
    expect(overshoot).toBeLessThan(.06);
    expect(Math.hypot(12 - x, 93 - z)).toBeLessThan(.06);
  }
  const edge = limitOutfield(47, 117);
  expect(Math.hypot(edge.x, edge.z)).toBeLessThan(fenceDistanceAt(Math.atan2(edge.x, edge.z) * 180 / Math.PI));
});
test('画面端で走者と捕球点が一致する', () => {
  let seed = 99, out = 0, misses = 0, behind = 0;
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  for (const x of [-48,0,48]) for (const z of [49,117]) for(let i = 0;i < 100;i++) {
    const start = limitOutfield(x,z);
    const shot = planFly(1+i%12, start.x, start.z,rng);
    const keep = limitOutfield(shot.meet.x,shot.meet.z);
    if(Math.hypot(keep.x-shot.meet.x, keep.z-shot.meet.z) > 1.3) out++;
    if(shot.gap > CATCH.speed * (shot.meetTime - CATCH.reveal -.35 - CATCH.speed/(2*CATCH.acceleration))) misses++;
    if(shot.distance > fenceDistanceAt(Math.atan2(shot.landing.x,shot.landing.z)*180/Math.PI)) behind++;
  }
  expect({ out, misses, behind }).toEqual({ out: 0, misses: 0, behind: 0 });
});

test('画面表示中はタッチ時にフォーカスが外れても続行し、非表示時だけ自動停止する', async ({ page }) => {
  await page.goto('/game/catch', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /守備を始める/ }).tap();
  const canvas = page.locator('app-catch-fly canvas');
  const resume = page.getByRole('button', { name: 'プレーを再開' });
  // Simulate transient browser focus changes during mobile touch input.
  await canvas.evaluate(c => c.addEventListener('pointerdown', () => {
    window.dispatchEvent(new Event('blur'));
  }, { once: true }));
  await canvas.tap();
  const nextPaint = () => page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await nextPaint();
  await expect(resume).toHaveCount(0);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await nextPaint();
  await expect(resume).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(resume).toBeVisible();
  await resume.tap();
  await expect(resume).toHaveCount(0);
});

test('一時停止・再開後、最初の輪をタップすると自動で捕球する', async ({ page }) => {
  await page.goto('/game/catch', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /守備を始める/ }).click();
  await page.getByRole('button', { name: '一時停止' }).click();
  await page.getByRole('button', { name: 'プレーを再開' }).click();
  const canvas = page.locator('app-catch-fly canvas');
  await page.waitForTimeout(400);
  const position = await canvas.evaluate((c: HTMLCanvasElement) => {
    // Read the gold marker as rendered, not an internal test hook.
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let x = 0, y = 0, count = 0;
    for (let row = Math.floor(c.height * .55); row < c.height; row += 1) {
      for (let col = 0; col < c.width; col += 1) {
        const i = 4 * (row * c.width + col);
        if (data[i] > 240 && data[i+1] > 205 && data[i+2] < 118) {
          x += col; y += row; count++;
        }
      }
    }
    return { x: x / count * c.clientWidth / c.width, y: y / count * c.clientHeight / c.height, count };
  });
  expect(position.count).toBeGreaterThan(20);
  await canvas.tap({ position: { x: position.x, y: position.y } });
  await expect(page.locator('app-catch-fly [role=status]')).toContainText('キャッチ', { timeout: 7_000 });
});
