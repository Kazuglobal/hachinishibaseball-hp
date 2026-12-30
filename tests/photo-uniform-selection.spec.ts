import { expect, test } from '@playwright/test';
import { withoutWebGL } from './canvas-fallback';

for(const renderer of ['canvas','webgl2']) {
  test('白×紺を320pxで選び、再読込と投打・守備への移動後も選択を保持する '+renderer, async ({page}) => {
    if(renderer==='canvas') await withoutWebGL(page);
    else await page.addInitScript(()=>{
      // The 3D uniform uses a fabric shader. Observe the setting on each
      // route without requiring the fallback's fielder sprites to download.
      const kits=new Set<string>();
      Object.assign(window,{kits});
      const proto=WebGL2RenderingContext.prototype;
      const locate=proto.getUniformLocation, write=proto.uniform1i;
      const marks=new WeakSet<WebGLUniformLocation>();
      proto.getUniformLocation=function(program,name){
        const location=locate.call(this,program,name);
        if(name==='stripe' && location)marks.add(location);
        return location;
      };
      proto.uniform1i=function(loc,value){
        if(loc && marks.has(loc) && value===1)kits.add(location.pathname);
        return write.call(this,loc,value);
      };
    });
    await page.setViewportSize({width:320,height:740});
    const errors:string[]=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto('/game');
    const group=page.getByRole('group',{name:'ユニフォーム'});
    const label='白×紺';
    await expect(group.getByRole('radio')).toHaveCount(3);
    await expect(group.getByText('白ストライプ',{exact:true})).toHaveCount(0);
    await expect(group.getByText(/写真モデル/)).toHaveCount(0);
    await group.getByText(label,{exact:true}).tap();
    await expect(group.getByRole('radio',{name:label,exact:true})).toBeChecked();
    expect(await group.getByText(label,{exact:true}).evaluate(el=>{
      const r=el.getBoundingClientRect(); return r.width>0 && r.right<=innerWidth;
    })).toBe(true);
    await page.reload();
    await expect(group.getByRole('radio',{name:label,exact:true})).toBeChecked();

    for(const route of ['homerun','pitching','catch']){
      const fieldingKit = renderer==='canvas' && route==='catch' ? page.waitForResponse(response =>
        response.url().endsWith('/catch-fielder-classic-pinstripe.webp') && response.ok()) : undefined;
      await page.locator(`a[href="/game/${route}"]`).tap();
      const screen=page.locator('main canvas').first();
      await expect(screen).toBeVisible();
      await expect(screen).toHaveAttribute('data-renderer',renderer);
      if(renderer==='webgl2') {
        await expect.poll(()=>page.evaluate(()=>
          (window as unknown as {kits:Set<string>}).kits.has(location.pathname))).toBe(true);
      }
      await fieldingKit;
      await page.getByRole('button',{name:/START GAME/i}).tap();
      await expect(page.getByRole('button',{name:/START GAME/i})).toHaveCount(0);
      await page.locator('a[href="/game"]').first().tap();
      await expect(group.getByRole('radio',{name:label,exact:true})).toBeChecked();
    }
    expect(errors).toEqual([]);
  });
}

test('廃止した白ストライプの保存値を白×紺へ引き継ぐ',async ({page})=>{
  await page.addInitScript(()=>{
    const key='hachinishi.game.uniform.v1';
    if(!localStorage.getItem(key)) localStorage.setItem(key,'pinstripe');
  });
  await page.goto('/game');
  const group=page.getByRole('group',{name:'ユニフォーム'});
  await expect(group.getByRole('radio',{name:'白×紺',exact:true})).toBeChecked();
  expect(await page.evaluate(()=>localStorage.getItem('hachinishi.game.uniform.v1'))).toBe('classic-pinstripe');
  await page.reload();
  await expect(group.getByRole('radio',{name:'白×紺',exact:true})).toBeChecked();
});
