import { expect, test } from '@playwright/test';

test('写真モデルを320pxで選び、再読込と投打・守備への移動後も選択を保持する', async ({page}) => {
  await page.setViewportSize({width:320,height:740});
  const errors:string[]=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto('/game');
  const group=page.getByRole('group',{name:'ユニフォーム'});
  const label='写真モデル・白×紺';
  await expect(group.getByRole('radio')).toHaveCount(4);
  await group.getByText(label,{exact:true}).tap();
  await expect(group.getByRole('radio',{name:label,exact:true})).toBeChecked();
  expect(await group.getByText(label,{exact:true}).evaluate(el=>{
    const r=el.getBoundingClientRect(); return r.width>0 && r.right<=innerWidth;
  })).toBe(true);
  await page.reload();
  await expect(group.getByRole('radio',{name:label,exact:true})).toBeChecked();

  for(const route of ['homerun','pitching','catch']){
    const fieldingKit = route==='catch' ? page.waitForResponse(response =>
      response.url().endsWith('/catch-fielder-classic-pinstripe.webp') && response.ok()) : undefined;
    await page.locator(`a[href="/game/${route}"]`).tap();
    await expect(page.locator('canvas').first()).toBeVisible();
    await fieldingKit;
    await page.getByRole('button',{name:/START GAME/i}).tap();
    await expect(page.getByRole('button',{name:/START GAME/i})).toHaveCount(0);
    await page.locator('a[href="/game"]').first().tap();
    await expect(group.getByRole('radio',{name:label,exact:true})).toBeChecked();
  }
  expect(errors).toEqual([]);
});
