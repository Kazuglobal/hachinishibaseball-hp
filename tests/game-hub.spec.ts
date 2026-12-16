import { expect, test } from '@playwright/test';

test('ゲーム入口は狭いスマホでも3種目と端末内ランキングに到達できる', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => localStorage.setItem('hachinishi_game_scores', JSON.stringify({
    homerun: [{ nickname: '打撃テスト', score: 14, date: '2026/12/16' }],
    pitching: [{ nickname: '投球テスト', score: 8, date: '2026/12/16' }],
    catch: [],
  })));
  await page.goto('/game');
  await expect(page.getByRole('heading', { name: 'グラウンドへ。' })).toBeVisible();
  const cards = page.locator('a.game-card');
  await expect(cards).toHaveCount(3);
  for (const [index, route] of ['homerun', 'pitching', 'catch'].entries()) {
    const card = cards.nth(index);
    await expect(card).toHaveAttribute('href', '/game/' + route);
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  expect(await page.locator('.clubhouse').evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(page.getByText('打撃テスト', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '投球', exact: true }).tap();
  await expect(page.getByRole('button', { name: '投球', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('投球テスト', { exact: true })).toBeVisible();
  await cards.first().tap();
  await expect(page).toHaveURL(/\/game\/homerun$/);
  await expect(page.locator('app-header')).toHaveCount(0);
  await page.locator('a[href="/game"]').first().tap();
  await expect(page).toHaveURL(/\/game$/);
  await expect(page.locator('app-header header')).toBeVisible();
});
