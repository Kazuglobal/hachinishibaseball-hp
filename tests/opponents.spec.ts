import { expect, test } from '@playwright/test';
import { withoutWebGL } from './canvas-fallback';
import {
  advanceHalf, completePlate, createMatch, matchSnapshot, restoreMatch, teamName, type MatchOptions,
} from '../src/components/game-center/games/match/match-rules';

test.use({ viewport:{width:390,height:844}, hasTouch:true });

const options:MatchOptions={innings:1, userSide:0, level:'standard', fielding:'manual'};
const slot='hachinishi.match.v1';

test('以前の試合は港クラブとして再開し、未定義の相手は復元しない',()=>{
  const old=matchSnapshot(createMatch(options));
  expect(teamName(restoreMatch(old)!,1)).toBe('港クラブ');
  const data=JSON.parse(old);
  for(const opponent of ['unknown',null,1,{},'classic-pinstripe']){
    expect(restoreMatch(JSON.stringify({...data,options:{...options,opponent}}))).toBeNull();
  }
});

for(const [id,team] of [['maruta','青森丸田'],['komaru','光丸']] as const) {
  test(team+'の先攻と後攻を保存して交代後も同じ相手と対戦する',()=>{
    for(const userSide of [0,1] as const){
      let state=createMatch({...options,opponent:id,userSide});
      for(let i=0;i<3;i++) state=completePlate(state,{outcome:'strikeout',distance:0,pitches:3});
      const after=advanceHalf(restoreMatch(matchSnapshot(state))!);
      expect(teamName(after,userSide)).toBe('八戸西');
      expect(teamName(after,userSide===1?0:1)).toBe(team);
    }
  });

  test(team+'を選び、3Dでユニフォームを確認して途中再開する',async({page})=>{
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await page.goto('/game/match');
    await button(team).tap();
    await expect(button(team)).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.matchup')).toHaveAccessibleName('八戸西 対 '+team);
    const dialog=page.getByRole('dialog');
    await button('ユニフォームを3Dで見る').tap();
    await expect(dialog).toContainText(team);
    await expect(dialog.locator('canvas')).toHaveAttribute('data-renderer','webgl2');
    await button('帽子').tap();
    await button('打者').tap();
    await button('全身').tap();
    await button('右に回転').tap();
    await expect(dialog.locator('canvas')).toHaveAccessibleName(/30度/);
    await button('閉じる').tap();
    if(id==='komaru') await page.getByRole('button',{name:/後攻/}).tap();
    await page.locator('.launch').tap();
    await expect(page.locator('.versus')).toContainText(team);
    const scene=page.locator(id==='maruta'?'app-homerun-challenge':'app-strike-pitching');
    await expect(scene).toBeVisible();
    expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).options.opponent,slot)).toBe(id);
    await page.reload();
    await expect(button(team)).toHaveAttribute('aria-pressed','true');
    await button('港クラブ').tap();
    await expect(page.locator('.resume')).toContainText(team);
    await page.locator('.resume').tap();
    await expect(scene.locator('.versus')).toContainText(team);
    expect(await page.evaluate(()=>localStorage.getItem('hachinishi.game.uniform.v1'))).toBeNull();
    expect(errors).toEqual([]);
  });

  test(team+'の試合を2Dで復元し、両チームの打球を再生して次の回へ進む',async({page})=>{
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await withoutWebGL(page);
    const homer={outcome:'homerun',distance:128,pitches:1,battedType:'fly',
      replay:{venue:'koshien',pitch:'fastball',speed:138,windup:1120,timing:0,
        pitchX:0,pitchY:0,aimX:0,aimY:0,exit:156,elevation:29,spray:0,spin:1}};
    const out={outcome:'strikeout',distance:0,pitches:3};
    const saved=JSON.stringify({options:{...options,innings:3,opponent:id},
      plays:[homer,out,out,out,homer,out,out,out],change:true});
    await page.addInitScript(([key,data])=>localStorage.setItem(key,data),[slot,saved]);
    await page.goto('/game/match?venue=koshien&opponent=minato');
    await expect(page.locator('.names')).toContainText('港クラブ');
    await page.locator('.resume').tap();
    await expect(page.locator('.summary app-line-score')).toContainText(team);
    await expect(page.locator('.names')).toContainText(team);
    await expect(page.locator('.event').first()).toContainText(team);
    const sprites=page.waitForResponse(r=>r.url().endsWith('/diamond-'+id+'.webp'));
    await page.locator('app-flight-replay .watch').tap();
    const dialog=page.getByRole('dialog');
    const clips=dialog.locator('.roll button');
    await expect(clips).toHaveCount(2);
    for(const [i,batting] of ['八戸西',team].entries()){
      await clips.nth(i).tap();
      await expect(dialog.locator('.details')).toContainText(batting);
      await dialog.getByRole('button',{name:'インパクト'}).tap();
      await expect(dialog.locator('canvas')).toHaveAttribute('data-renderer','canvas');
      await dialog.getByRole('slider').press('End');
    }
    expect((await sprites).ok()).toBe(true);
    await dialog.getByRole('button',{name:/閉じる/}).tap();
    await page.locator('.launch').tap();
    await expect(page.locator('app-homerun-challenge .versus')).toContainText(team);
    expect(errors).toEqual([]);
  });
}


test('画像が遅いときも選び直した相手のユニフォームを表示し、前の投手は残さない',async({page})=>{
  await page.goto('/game/match');
  const card=page.locator('.matchup');
  const select=(team:string)=>page.getByRole('button',{name:team,exact:true}).tap();
  await select('青森丸田');
  await expect.poll(()=>card.locator('.rival').evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/rival-komaru.webp',async route=>{await pending;await route.continue();});
  try {
    await select('光丸');
    await expect(card.locator('.names')).toContainText('光丸');
    await expect(card.locator('svg[data-kit="komaru"]')).toBeVisible();
    expect(await card.locator('.rival').evaluate((img:HTMLImageElement)=>img.currentSrc)).not.toContain('maruta');
  } finally { release(); }
  await expect.poll(()=>card.locator('.rival').evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  await select('港クラブ');
  await expect(card.locator('.rival')).toHaveCount(0);
});
