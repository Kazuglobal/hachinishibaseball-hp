import {expect,test,Page} from '@playwright/test';

const scenes=[['catch','app-catch-fly','捕球率'],['pitching','app-strike-pitching','奪三振'],['homerun','app-homerun-challenge','打率']] as const;
async function showResult(page:Page,selector:string,score:number) {
  await page.locator(selector).evaluate((host,score)=>{
    const ng=(globalThis as typeof globalThis & {ng:{getComponent(el:Element):any;applyChanges(c:object):void}}).ng;
    const c=ng.getComponent(host);
    c.score.set(score);
    if(c.catchCount) {
      c.catchCount.set(8);c.maxCombo.set(3);
      c.plays.set(Array.from({length:12},(_,i)=>({caught:i<8,kind:'normal',runDistance:i===0?18:13})));
    }
    c.gameState.set('gameover');
    ng.applyChanges(c);
  },score);
}
for(const [game,selector,stat] of scenes) {
  test(`${game}：見本の結果画面と実績値、登録、再開`,async({page})=>{
    const rankingRequests: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/api/game-rankings')) rankingRequests.push(request.method());
    });
    await page.goto('/game/'+game);
    await expect(page.getByRole('button',{name:/START GAME/i})).toBeVisible();
    await showResult(page,selector,2049);
    await expect(page.getByTestId('final-score')).toHaveText('2,049');
    await expect(page.getByText(stat,{exact:true})).toBeVisible();
    await expect(page.getByRole('img',{name:'BASEBALL CHALLENGE GAME OVER'})).toBeVisible();
    await expect(page.getByRole('button',{name:'もう一度'})).toBeVisible();
    await expect(page.getByRole('link',{name:'ゲーム選択',exact:true})).toBeVisible();
    if(game==='catch' && process.env.BBU_SCREENSHOT) {
      await page.locator('app-game-result').screenshot({path:process.env.BBU_SCREENSHOT});
    }
    await page.getByRole('textbox',{name:'ニックネーム'}).fill('ファン07');
    await page.getByRole('button',{name:'ランキングに登録'}).tap();
    await expect(page.getByRole('status').filter({hasText:'この端末'})).toBeVisible();
    const saved = await page.evaluate((game) => JSON.parse(localStorage.getItem('hachinishi_game_scores') || '{}')[game], game);
    expect(saved[0]).toMatchObject({nickname:'ファン07', score:2049});
    expect(rankingRequests).toEqual([]);
    await expect(page.getByRole('link',{name:/記念ボール寄付の詳細/})).toBeVisible();
    await page.getByRole('button',{name:'もう一度'}).tap();
    await expect(page.locator('app-game-result')).toHaveCount(0);
  });
}
test('320pxでも得点は切れず、5桁とスクロールを維持',async({page})=>{
  await page.setViewportSize({width:320,height:680});
  await page.goto('/game/catch');
  await expect(page.getByRole('button',{name:/START GAME/i})).toBeVisible();
  await showResult(page,'app-catch-fly',61409);
  await expect(page.getByTestId('final-score')).toHaveText('61,409');
  const width=await page.locator('.result-screen').evaluate(el=>el.scrollWidth);
  expect(width).toBeLessThanOrEqual(320);
  await expect(page.getByRole('button',{name:'ランキングに登録'})).toBeVisible();
  await page.getByRole('link',{name:'ゲーム選択',exact:true}).tap();
  await expect(page.getByRole('heading',{name:'グラウンドへ。'})).toBeVisible();
});
