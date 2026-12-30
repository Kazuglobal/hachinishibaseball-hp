import { expect, test } from '@playwright/test';

test.use({ actionTimeout: 6500 });

test('ユニフォームはスマホでも選べ、再読込・種目移動後も保持される', async ({page}) => {
  await page.setViewportSize({width: 320,height: 800});
  await page.goto('/game');
  const uniforms = page.getByRole('group',{name:'ユニフォーム'});
  await expect(uniforms.getByRole('radio',{name:'白×紺'})).toBeChecked();
  await expect(page.getByRole('button',{name:'学校グラウンド'})).toHaveAttribute('aria-pressed','true');
  await uniforms.getByText('クラシック',{exact:true}).tap();
  await expect(uniforms.getByRole('radio',{name:'クラシック'})).toBeChecked();
  await page.reload();
  await expect(uniforms.getByRole('radio',{name:'クラシック'})).toBeChecked();
  await uniforms.getByText('白×紺',{exact:true}).tap();
  await expect(uniforms.getByRole('radio',{name:'白×紺'})).toBeChecked();
  await page.reload();
  await expect(uniforms.getByRole('radio',{name:'白×紺'})).toBeChecked();
  await page.locator('a[href="/game/homerun"]').click();
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button',{name:/START GAME/i}).click();
  await expect(page.getByRole('button',{name:/SWING/i})).toBeVisible();
  await page.locator('a[href="/game"]').first().click();
  await uniforms.getByText('グレー×赤',{exact:true}).tap();
  await page.locator('a[href="/game/pitching"]').click();
  await expect(page.locator('canvas')).toBeVisible();
  await page.locator('a[href="/game"]').first().click();
  await expect(uniforms.getByRole('radio',{name:'グレー×赤'})).toBeChecked();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('保存不可でも選択とプレイは止まらない', async ({page}) => {
  await page.addInitScript(()=>{
    const key = 'hachinishi.game.uniform.v1';
    const read = Storage.prototype.getItem, write = Storage.prototype.setItem;
    Storage.prototype.getItem=function(k){
      if(k===key) throw new Error('Storage blocked for uniform');
      return read.call(this,k);
    };
    Storage.prototype.setItem=function(k,v){
      if(k===key) throw new Error('Storage blocked for uniform');
      return write.call(this,k,v);
    };
  });
  await page.goto('/game');
  const choice = page.getByRole('radio',{name:'グレー×赤'});
  await page.getByText('グレー×赤',{exact:true}).tap();
  await expect(choice).toBeChecked();
  await page.locator('a[href="/game/pitching"]').click();
  await expect(page.locator('canvas')).toBeVisible();
  await page.locator('a[href="/game"]').first().click();
  await expect(choice).toBeChecked();
});
