import { CLASSIC_PINSTRIPE_MARK, NISHI_GLYPHS } from '../src/components/game-center/shared/photo-uniform-mark';
import { expect, test } from '@playwright/test';
import { withoutWebGL } from './canvas-fallback';

for(const renderer of ['canvas','webgl2']) {
  test('ストライプを320pxで選び、再読込と投打・守備への移動後も選択を保持する '+renderer, async ({page}) => {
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
    const label='ストライプ';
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

test('旧pinstripeの保存値をストライプへ引き継ぐ',async ({page})=>{
  await page.addInitScript(()=>{
    const key='hachinishi.game.uniform.v1';
    if(!localStorage.getItem(key)) localStorage.setItem(key,'pinstripe');
  });
  await page.goto('/game');
  const group=page.getByRole('group',{name:'ユニフォーム'});
  await expect(group.getByRole('radio',{name:'ストライプ',exact:true})).toBeChecked();
  expect(await page.evaluate(()=>localStorage.getItem('hachinishi.game.uniform.v1'))).toBe('classic-pinstripe');
  await page.reload();
  await expect(group.getByRole('radio',{name:'ストライプ',exact:true})).toBeChecked();
});


for (const kit of ['classic-pinstripe','gray-red']) {
  test(`左右の打席で写真の胸章を正向きに描き、相手は別のユニフォームになる / ${kit}`,async({page})=>{
    await withoutWebGL(page);
    await page.addInitScript(({kit,hn,n})=>{
      localStorage.setItem('hachinishi.game.uniform.v1',kit);
      const marks=new WeakMap<Path2D,string>();
      const teams:Record<string,{side:number,det:number}>={};
      Object.defineProperty(window,'chestMarks',{value:teams});
      window.Path2D=class extends Path2D {
        constructor(path?:string|Path2D) {
          super(path);
          if(path===hn || path===n)marks.set(this,path===hn?'classic-pinstripe':'gray-red');
        }
      };
      const proto=CanvasRenderingContext2D.prototype,fill=proto.fill;
      proto.fill=function(this:CanvasRenderingContext2D,...args:unknown[]) {
        const team=marks.get(args[0] as Path2D);
        // The helmet and the cap use the same outline in light thread.
        if(team && (team!=='classic-pinstripe' || this.fillStyle==='#293956')) {
          const m=this.getTransform();
          teams[team]={side:Math.sign(m.e-this.canvas.width/2),det:m.a*m.d-m.b*m.c};
        }
        return Reflect.apply(fill,this,args);
      } as typeof fill;
    },{kit,hn:CLASSIC_PINSTRIPE_MARK,n:NISHI_GLYPHS[0]});
    await page.goto('/game/homerun');
    const marks=()=>page.evaluate(()=>
      (window as unknown as {chestMarks:Record<string,{side:number,det:number}>}).chestMarks);
    const defense=kit==='gray-red'?'classic-pinstripe':'gray-red';
    await expect.poll(async()=>(await marks())[kit]?.side).toBe(-1);
    await expect.poll(async()=>(await marks())[defense]?.det).toBeGreaterThan(0);
    expect((await marks())[kit].det).toBeGreaterThan(0);
    await page.getByText('左打ち',{exact:true}).tap();
    await expect.poll(async()=>(await marks())[kit]?.side).toBe(1);
    expect((await marks())[kit].det).toBeGreaterThan(0);
  });
}
