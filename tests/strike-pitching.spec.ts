import { test, expect } from '@playwright/test';
import { PITCH_TYPE_LIST } from '../src/components/game-center/shared/baseball-physics';
import {
  controlSweepMs, meterAt, missCm, POWER_SWEEP_MS, resolveRelease, SET_MS,
} from '../src/components/game-center/games/strike-pitching/pitch-model';

test('投球メーターは実時間に同期し、全力・疲労時は制球が難しくなる', () => {
  expect(meterAt(-1, POWER_SWEEP_MS)).toBe(0);
  expect(meterAt(POWER_SWEEP_MS, POWER_SWEEP_MS)).toBe(100);
  expect(meterAt(POWER_SWEEP_MS * 1.5, POWER_SWEEP_MS)).toBe(50);
  expect(meterAt(POWER_SWEEP_MS * 8, POWER_SWEEP_MS)).toBe(0);
  expect(controlSweepMs(100, 100)).toBeLessThan(controlSweepMs(60, 100));
  expect(controlSweepMs(100, 50)).toBeLessThan(controlSweepMs(100, 100));
});

test('全６球種で制球の方向、狙い通りの着弾、球速とスタミナの関係が一定', () => {
  const aim = { x: -.6, y: .6 };
  for (const pitch of PITCH_TYPE_LIST) {
    const center = resolveRelease(pitch, aim, 100, 50, 100);
    expect(center.actual).toEqual(aim);
    expect(center.speed).toBe(pitch.speedKmh[1]);
    expect(missCm(aim, center.actual)).toBe(0);
    expect(resolveRelease(pitch, aim, 100, 50, 0).speed).toBeLessThan(center.speed);
    const early = resolveRelease(pitch, aim, 50, 25, 100);
    const late = resolveRelease(pitch, aim, 50, 75, 100);
    expect(early.actual.x).toBeLessThan(aim.x);
    expect(early.actual.y).toBeGreaterThan(aim.y);
    expect(late.actual.x).toBeGreaterThan(aim.x);
    expect(late.actual.y).toBeLessThan(aim.y);
    expect(missCm(aim, early.actual)).toEqual(missCm(aim, late.actual));
  }
});

test.describe('投球入力', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test('コースを変更し、長押しで制球を飛ばさず、１球だけ投げる', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/game/pitching');
    const main = page.locator('main.mound');
    const button = (name: RegExp) => main.getByRole('button', { name });
    await button(/START GAME/).tap();
    await button(/ストレート/).tap();
    await button(/球種を選び直す/).tap();
    await button(/スライダー/).tap();
    await button(/左低め/).tap();
    await expect(main).toHaveAttribute('data-state', 'power');
    await expect(button(/STOP/)).toBeInViewport({ ratio: .99 });
    await page.keyboard.down('Space');
    await expect(main).toHaveAttribute('data-state', 'control');
    await page.waitForTimeout(SET_MS + 100);
    await page.keyboard.down('Space');
    await page.keyboard.up('Space');
    await expect(main).toHaveAttribute('data-state', 'control');
    await button(/STOP/).tap();
    await expect(main.locator('.log li')).toHaveCount(1);
    await expect(main.locator('.log li')).toContainText('スライダー');
    await expect(main).toHaveAttribute('data-state', 'selectType');
    await button(/フォーク/).tap();
    await main.locator('canvas').tap();
    await expect(main).toHaveAttribute('data-state', 'power');
    await expect(main.locator('.log li')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});
