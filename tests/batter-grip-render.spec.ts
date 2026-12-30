import { withoutWebGL } from './canvas-fallback';
import {expect,test} from '@playwright/test';

test.use({hasTouch:true,viewport:{width:390,height:844}});
for(const mode of ['homerun','pitching'] as const){
  test(`${mode}: 実際のCanvasで左右の両手袋と手首が別々に描画される`,async({page})=>{
    await withoutWebGL(page);
    await page.addInitScript(()=>{
      const state={gloves:[] as {x:number;y:number}[], cuffs:[] as {x:number;y:number}[]};
      Object.assign(window,{batGripProbe:state});
      const ctx=CanvasRenderingContext2D.prototype, original=ctx.createLinearGradient;
      ctx.createLinearGradient=function(x0,y0,x1,y1){
        const hand=x0===-1&&y0===-4&&x1===1&&y1===4;
        const cuff=x0===0&&y0===-3.1&&x1===0&&y1===3.1;
        if((hand||cuff)&&this.canvas.closest('main')){
          const p=this.getTransform().transformPoint({x:0,y:0});
          const rect=this.canvas.getBoundingClientRect();
          const list=hand?state.gloves:state.cuffs;
          list.push({x:p.x/this.canvas.width*rect.width,y:p.y/this.canvas.height*rect.height});
          if(list.length>2)list.shift();
        }
        return original.call(this,x0,y0,x1,y1);
      };
    });
    await page.goto('/game/'+mode,{waitUntil:'domcontentloaded'});
    const main=page.locator('main').first();
    const read=()=>page.evaluate(()=>{
      const probe=(window as unknown as {batGripProbe:{gloves:{x:number;y:number}[];cuffs:{x:number;y:number}[]}}).batGripProbe;
      const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
      return {
        separate:probe.gloves.length===2?distance(probe.gloves[0],probe.gloves[1]):0,
        attached:probe.gloves.length===2&&probe.cuffs.length===2&&
          probe.gloves.every(g=>probe.cuffs.some(c=>distance(c,g)<1.4)),
      };
    });
    for(const hand of ['右打ち','左打ち']){
      await main.getByText(hand,{exact:true}).tap();
      await expect(main.getByRole('radio',{name:hand,exact:true})).toBeChecked();
      await expect.poll(async()=> (await read()).separate).toBeGreaterThan(3);
      await expect.poll(async()=> (await read()).attached).toBeTruthy();
    }
    if(mode==='homerun'){
      await main.getByRole('button',{name:'START GAME',exact:true}).tap();
      const swing=main.getByRole('button',{name:/SWING/});
      await expect(swing).toBeEnabled();
      await swing.tap();
      await expect.poll(async()=> (await read()).separate).toBeGreaterThan(3);
      await expect.poll(async()=> (await read()).attached).toBeTruthy();
    }
  });
}
