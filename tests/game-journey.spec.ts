import { test, expect, type Page } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

async function play(page: Page, slug: 'homerun' | 'pitching' | 'catch') {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', res => {
    if (res.url().includes('/assets/sounds/') && res.status() >= 400) errors.push(res.url());
  });
  await page.addInitScript(() => {
    let seed = 165849;
    Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  });
  await page.goto('/game/' + slug);
  const canvas = page.locator('canvas');
  await expect(canvas).toBeInViewport({ ratio: .99 });
  const start = page.getByRole('button', { name: /START GAME/i });
  await expect(start).toBeInViewport({ ratio: .99 });
  await start.tap();
  await expect(start).toHaveCount(0);
  return {
    async tapField() {
      const rect = await canvas.boundingBox();
      if (!rect) throw new Error('グラウンドが描画されていません');
      await page.touchscreen.tap(rect.x + rect.width * .5, rect.y + rect.height * .62);
    },
    async leave() {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.locator('a[href="/game"]').first().tap();
      await expect(page).toHaveURL(/\/game$/);
      await expect(canvas).toHaveCount(0);
      expect(errors).toEqual([]);
    },
  };
}

test('打撃：早振りの理由が分かり、次の球も振れる', async ({page}) => {
  const { tapField, leave } = await play(page, 'homerun');
  const swing = page.getByRole('button', { name: /SWING|スイング/i });
  await expect(swing).toBeInViewport({ ratio: .99 });
  await tapField();
  await expect(page.locator('main')).toContainText(/空振り|早すぎ|早い/);
  await expect(swing).toBeEnabled();
  await leave();
});

test('投球：球種とコースを選び、球威と制球を決めて次の配球へ進む', async ({page}) => {
  const { tapField, leave } = await play(page, 'pitching');
  const fastball = page.getByRole('button', { name: /ストレート/ }).first();
  await fastball.tap();
  await tapField();
  const stop = page.getByRole('button', {name: /STOP/i}).first();
  await expect(stop).toBeInViewport({ ratio: .99 });
  await stop.tap();
  await expect(page.locator('main')).toContainText('制球');
  // 球威→制球の切替直後は二重タップを受け付けない。
  await page.waitForTimeout(280);
  await stop.tap();
  await expect(stop).toHaveCount(0);
  await expect(fastball).toBeVisible();
  await leave();
});

test('守備：移動、ジャンプ、一時停止・再開、次の打球へ進む', async ({page}) => {
  const { tapField, leave } = await play(page, 'catch');
  const jump = page.getByRole('button', { name: 'ジャンプ' });
  await expect(jump).toBeInViewport({ ratio: .99 });
  await tapField();
  await jump.tap();
  await page.getByRole('button', { name: '一時停止' }).tap();
  await expect(jump).toBeDisabled();
  await page.getByRole('button', { name: 'プレーを再開' }).tap();
  await expect(jump).toBeEnabled();
  await expect(page.locator('main')).toContainText(/打球\s*2\s*\/\s*12/, {timeout: 12_000});
  await leave();
});
