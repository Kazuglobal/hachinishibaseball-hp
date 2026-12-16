import { expect, test } from '@playwright/test';

const routes = [
  { mode:'homerun', path:'/game/homerun', pitcher:'投手 相手', batter:'打者 自分' },
  { mode:'pitching', path:'/game/pitching', pitcher:'投手 自分', batter:'打者 相手' },
] as const;

for (const {mode,path,pitcher,batter} of routes) {
  test(`${mode}：320pxでも左右の4通りを選べ、最後の設定を保存し、プレイ中は固定`,async({page})=>{
    await page.setViewportSize({width:320,height:740});
    await page.goto(path);
    const fields=page.getByRole('group',{name:'投手と打者の左右設定'});
    const thrower=fields.getByRole('group',{name:pitcher});
    const hitter=fields.getByRole('group',{name:batter});
    await expect(thrower.getByRole('radio',{name:'右投げ'})).toBeChecked();
    await expect(hitter.getByRole('radio',{name:'右打ち'})).toBeChecked();
    const pick=async(label:string)=>{
      await fields.getByText(label,{exact:true}).tap();
      await expect(fields.getByRole('radio',{name:label,exact:true})).toBeChecked();
    };
    await pick('左投げ');
    await expect(hitter.getByRole('radio',{name:'右打ち'})).toBeChecked();
    await pick('左打ち');
    await expect(thrower.getByRole('radio',{name:'左投げ'})).toBeChecked();
    await pick('右投げ');
    await expect(hitter.getByRole('radio',{name:'左打ち'})).toBeChecked();
    await pick('左投げ');
    await page.reload();
    await expect(thrower.getByRole('radio',{name:'左投げ'})).toBeChecked();
    await expect(hitter.getByRole('radio',{name:'左打ち'})).toBeChecked();
    expect(await fields.evaluate(e=>e.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
    await page.getByRole('button',{name:/START GAME/i}).tap();
    await expect(fields).toBeHidden();
    await expect(page.locator('canvas').first()).toBeVisible();
  });
}

test('モードごとに設定を保存。壊れた設定と保存できない環境でも選択ができる',async({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem('hachinishi_game_hands_v1_homerun','{"pitcher":"left","batter":"other"}');
    localStorage.setItem('hachinishi_game_hands_v1_pitching','not valid JSON');
    const prototype=Object.getPrototypeOf(localStorage);
    const original=prototype.setItem;
    prototype.setItem=function(name:string,value:string){
      if(name.startsWith('hachinishi_game_hands_v1_')) throw new DOMException('test blocked','SecurityError');
      return original.call(this,name,value);
    };
  });
  await page.goto('/game/homerun');
  await expect(page.getByRole('radio',{name:'左投げ'})).toBeChecked();
  await expect(page.getByRole('radio',{name:'右打ち'})).toBeChecked();
  await page.goto('/game/pitching');
  await expect(page.getByRole('radio',{name:'右投げ'})).toBeChecked();
  await expect(page.getByRole('radio',{name:'右打ち'})).toBeChecked();
  await page.getByText('左打ち',{exact:true}).tap();
  await expect(page.getByRole('radio',{name:'左打ち'})).toBeChecked();
});
