import { expect, test } from '@playwright/test';

const supportUrl = 'https://hachinohenishibaseball.com/cheer';
const games = [
  ['homerun', 'app-homerun-challenge'],
  ['pitching', 'app-strike-pitching'],
  ['catch', 'app-catch-fly'],
] as const;

for (const [game, selector] of games) {
  test(`${game}：支援は結果画面だけ。リトライを妨げず、公式の案内だけを別タブで開く`, async ({ page, context }) => {
    await page.route('**/api/**', route => route.fulfill({ status: 503 }));
    await page.goto('/game/' + game);
    await expect(page.getByRole('button', { name: /START GAME/i })).toBeVisible();
    const card = page.getByRole('complementary', { name: '八戸西高校野球部への任意の支援' });
    await expect(card).toHaveCount(0);

    // This component test uses Angular's development hook to enter the final state.
    // It does not need to advance every pitch/ball to verify the post-game UI.
    await page.locator(selector).evaluate(host => {
      const dev = (globalThis as typeof globalThis & {
        ng: {
          getComponent(el: Element): { gameState: { set(value: 'gameover'): void } };
          applyChanges(component: object): void;
        };
      }).ng;
      const component = dev.getComponent(host);
      component.gameState.set('gameover');
      dev.applyChanges(component);
    });
    await expect(page.getByRole('button', { name: 'もう一度', exact: true })).toBeVisible();
    await expect(card).toBeVisible();
    await expect(card).toContainText('デジタル画像');
    const link = card.getByRole('link', { name: /記念ボール寄付の詳細/ });
    await expect(link).toHaveAttribute('href', supportUrl);
    await expect(link).toHaveAttribute('rel', /\bnoreferrer\b/);

    // No live payment traffic: intercept and verify the official information-page navigation only.
    let requests = 0;
    await context.route(supportUrl, async route => {
      requests++;
      expect(route.request().method()).toBe('GET');
      expect(route.request().postData()).toBeNull();
      expect(route.request().headers()['referer']).toBeUndefined();
      await route.fulfill({ contentType: 'text/html', body: '<title>寄付案内</title>' });
    });
    expect(requests).toBe(0);
    const popup = page.waitForEvent('popup');
    await link.tap();
    const tab = await popup;
    await expect(tab).toHaveURL(supportUrl);
    expect(requests).toBe(1);
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    await tab.close();
    await expect(page).toHaveURL(new RegExp('/game/' + game + '$'));
  });
}
