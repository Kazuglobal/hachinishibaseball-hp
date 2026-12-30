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
    const rankingRequests: object[] = [];
    await page.route('**/api/game-rankings', async route => {
      const payload = route.request().postDataJSON();
      rankingRequests.push(payload);
      await route.fulfill({status:201,json:{
        rank: game === 'catch' ? 0 : 1,
        entries: game === 'catch' ? [] : [{nickname:payload.nickname,score:payload.score,date:'2026/12/17'}],
      }});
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
    await expect(page.getByText(/ニックネームとスコアが公開されます/)).toBeVisible();
    expect(rankingRequests).toEqual([]);
    await page.getByRole('textbox',{name:'ニックネーム'}).fill('ファン07');
    await page.getByRole('button',{name:'ランキングに登録'}).tap();
    const receipt = page.getByRole('status').filter({hasText:'クラウドに保存しました'});
    await expect(receipt).toContainText(game === 'catch' ? 'TOP 10 圏外' : '1位');
    const saved = await page.evaluate((game) => JSON.parse(localStorage.getItem('hachinishi_game_scores') || '{}')[game], game);
    expect(saved[0]).toMatchObject({nickname:'ファン07', score:2049});
    expect(rankingRequests).toEqual([{
      game,nickname:'ファン07',score:2049,runId:expect.stringMatching(/^[0-9a-f-]{36}$/),
    }]);
    await expect(page.getByRole('link',{name:/記念ボール寄付の詳細/})).toBeVisible();
    const next = page.getByRole('group',{name:'次のプレイのユニフォーム'});
    await next.getByText('えんじ',{exact:true}).tap();
    await expect(next.getByRole('radio',{name:'えんじ'})).toBeChecked();
    await expect(page.getByTestId('final-score')).toHaveText('2,049');
    expect(rankingRequests).toHaveLength(1);
    await page.getByRole('button',{name:'もう一度'}).tap();
    await expect(page.locator('app-game-result')).toHaveCount(0);
    await page.getByRole('button',{name:'一時停止',exact:true}).tap();
    await expect(page.getByRole('radio',{name:'えんじ'})).toBeChecked();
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

test('通信エラーは保存扱いにせず、同じプレーIDで再送する',async({page})=>{
  const requests: string[] = [];
  await page.route('**/api/game-rankings', async route => {
    const {runId} = route.request().postDataJSON();
    requests.push(runId);
    await route.fulfill(requests.length === 1 ?
      {status:503,json:{error:'rankings_unavailable'}} :
      {status:200,json:{rank:0,entries:[]}});
  });
  await page.goto('/game/catch');
  await expect(page.getByRole('button',{name:/START GAME/i})).toBeVisible();
  await showResult(page,'app-catch-fly',2049);
  const save = page.getByRole('button',{name:'ランキングに登録'});
  await page.getByRole('textbox',{name:'ニックネーム'}).fill('再挑戦');
  await save.tap();
  await expect(page.getByRole('alert')).toContainText('保存を確認できませんでした');
  expect(await page.evaluate(()=>localStorage.getItem('hachinishi_game_scores'))).toBeNull();
  await expect(save).toBeEnabled();
  await save.tap();
  await expect(page.getByText('クラウドに保存しました')).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0]).toBe(requests[1]);
});

test('共有順位を取得して旧端末記録を公開せず、失敗時は端末表示と明記する',async({page})=>{
  const methods: string[] = [];
  await page.addInitScript(()=>localStorage.setItem('hachinishi_game_scores',JSON.stringify({
    homerun:[{nickname:'端末だけ',score:340,date:'2026/12/16'}],
  })));
  let available = true;
  await page.route('**/api/game-rankings?game=*', async route => {
    methods.push(route.request().method());
    const game = new URL(route.request().url()).searchParams.get('game');
    await route.fulfill(available ? {json:{entries:[{nickname:'共有 ' + game,score:240,date:'2026/12/17'}]}}
      : {status:503,json:{error:'rankings_unavailable'}});
  });
  await page.goto('/game');
  await expect(page.getByText('共有 homerun',{exact:true})).toBeVisible();
  await expect(page.getByText('端末だけ',{exact:true})).toHaveCount(0);
  await expect(page.getByText(/共有ランキング TOP 10/)).toBeVisible();
  available = false;
  await page.reload();
  await expect(page.getByText('端末だけ',{exact:true})).toBeVisible();
  await expect(page.getByText(/代わりに、この端末の記録/)).toBeVisible();
  expect(methods).toEqual(['GET','GET']);
});
