import { expect, test } from '@playwright/test';
import { withoutWebGL } from './canvas-fallback';

test.use({ viewport:{width:390,height:844}, hasTouch:true });

const key='hachinishi.game.uniform.v1';

for(const [label,kit,shader,venue] of [
  ['えんじ','gray-red','redKit','school'],
  ['ストライプ','classic-pinstripe','stripe','koshien'],
] as const) {
  test('対CPU戦で八戸西の'+label+'を選び、試合中と再開後の選手に反映する',async({page})=>{
    // The chosen rival uses neither home shader. Only the user's players
    // should enable the selected fabric during play.
    await page.addInitScript(()=>{
      const locations=new WeakMap<WebGLUniformLocation,string>();
      const proto=WebGL2RenderingContext.prototype;
      const locate=proto.getUniformLocation,write=proto.uniform1i;
      const kits=new Set<string>();
      proto.getUniformLocation=function(program,name){
        const loc=locate.call(this,program,name);
        if(loc && (name==='stripe'||name==='redKit')) locations.set(loc,name);
        return loc;
      };
      proto.uniform1i=function(loc,value){
        const name=loc && locations.get(loc);
        if(name && value===1 && document.querySelector('.versus')) {
          kits.add(name);
          document.documentElement.dataset.homeKits=Array.from(kits).join(',');
        }
        return write.call(this,loc,value);
      };
    });
    await page.goto('/game/match?opponent=ichiko&venue='+venue);
    const home=page.getByRole('group',{name:'八戸西のユニフォーム'});
    const selected=home.getByRole('radio',{name:label,exact:true});
    const rival=page.getByRole('button',{name:'八戸○第一',exact:true});
    await home.getByText('クラシック',{exact:true}).tap();
    await home.getByText(label,{exact:true}).tap();
    await expect(selected).toBeChecked();
    await expect(rival).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.matchup app-game-photo img')).toHaveAttribute('src',
      'assets/images/game/'+venue+'-matchup'+(kit==='gray-red'?'-enji':'')+'.webp');
    if(kit==='gray-red') {
      // The shirt and the helmet must share the same centred cover crop.
      const plate=page.locator('.matchup app-game-photo img');
      await expect.poll(()=>plate.evaluate(img=>{
        const host=img.parentElement!.getBoundingClientRect();
        const actual=img.getBoundingClientRect();
        return Math.abs(actual.width-Math.max(host.width,3*host.height))<1 &&
          Math.abs(actual.height-actual.width/3)<1 && Math.abs(actual.left+actual.right-host.left-host.right)<1;
      })).toBe(true);
    }
    expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBe(kit);
    if(kit==='classic-pinstripe') await page.getByRole('button',{name:/後攻/}).tap();
    for(const action of ['.launch','.resume']) {
      if(action==='.resume') {
        await page.reload();
        await expect(selected).toBeChecked();
      }
      await page.locator(action).tap();
      await expect(page.locator('.versus')).toContainText('八戸○第一');
      await expect(page.locator('html')).toHaveAttribute('data-home-kits',shader);
    }
  });
}

test('八戸西の3Dビューとゲーム一覧が連動し、港クラブは反対の配色になる',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.goto('/game');
  await page.getByRole('radio',{name:'えんじ',exact:true}).check();
  await page.locator('.match-link').tap();
  const home=page.getByRole('group',{name:'八戸西のユニフォーム'});
  const visitor=page.locator('.teams button').first().locator('svg');
  await expect(home.getByRole('radio',{name:'えんじ'})).toBeChecked();
  await expect(visitor).toHaveAttribute('data-kit','classic-pinstripe');
  await home.getByRole('button',{name:/3D/}).tap();
  const dialog=page.getByRole('dialog',{name:'八戸西のユニフォーム'});
  await expect(dialog.getByRole('button',{name:'えんじ'})).toHaveAttribute('aria-pressed','true');
  await dialog.getByRole('button',{name:'ストライプ'}).tap();
  await dialog.getByRole('button',{name:'閉じる'}).tap();
  await expect(home.getByRole('radio',{name:'ストライプ'})).toBeChecked();
  await expect(visitor).toHaveAttribute('data-kit','gray-red');
  await expect(page.locator('.launch')).toBeInViewport({ratio:1});
  await page.goBack();
  await expect(page.getByRole('radio',{name:'ストライプ'})).toBeChecked();
});

test('球場ごとの対戦・打撃・投球・守備の絵を八戸西のユニフォームに合わせる',async({page})=>{
  await page.goto('/game');
  const pictures=page.locator('app-game-photo img');
  for(const [venue,park] of [['学校グラウンド','school'],['甲子園','koshien']]) {
    await page.getByRole('button',{name:venue,exact:true}).tap();
    for(const [name,suffix] of [['えんじ','-enji'],['ストライプ','']]) {
      await page.getByRole('radio',{name,exact:true}).check();
      await expect.poll(()=>pictures.evaluateAll((images:HTMLImageElement[])=>
        images.map(img=>img.complete && img.naturalWidth ? img.currentSrc.split('/').pop() : null)
      )).toEqual(['matchup','hitter','pitcher','fielder'].map(shot=>park+'-'+shot+suffix+'.webp'));
      const banner=page.locator('.match-link app-game-photo');
      await expect(banner.locator('.shell')).toHaveCount(1);
      if(suffix) {
        await expect(banner).toHaveCSS('background-image',new RegExp(park+'-matchup\\.webp'));
        await expect(banner.locator('img')).toHaveCSS('clip-path',/^polygon/);
      } else {
        await expect(banner.locator('img')).toHaveCSS('clip-path','none');
      }
    }
  }
});

test('単独種目の開始画面でユニフォームを変更し、2D守備の画像も切り替わる',async({page})=>{
  await withoutWebGL(page);
  for(const [route,current,next] of [
    ['homerun','ストライプ','えんじ'],['pitching','えんじ','ストライプ'],['catch','ストライプ','えんじ'],
  ]){
    await page.goto('/game/'+route);
    const group=page.getByRole('group',{name:'八戸西のユニフォーム'});
    await expect(group.getByRole('radio',{name:current})).toBeChecked();
    const image=route==='catch' ? page.waitForResponse(res=>res.url().endsWith('/catch-fielder-gray-red.webp') && res.ok()) : undefined;
    await group.getByText(next,{exact:true}).tap();
    await expect(group.getByRole('radio',{name:next})).toBeChecked();
    await image;
    await page.getByRole('button',{name:/START GAME/i}).tap();
    await expect(group).toHaveCount(0);
  }
});
