import type { Page } from '@playwright/test';

/** Exercise the original renderer when a browser cannot allocate a GPU
 * context. The WebGL path is covered independently in baseball-3d.spec.ts. */
export async function withoutWebGL(page:Page) {
  await page.addInitScript(()=>{
    const proto=HTMLCanvasElement.prototype;
    const original=proto.getContext;
    proto.getContext=function(this:HTMLCanvasElement,type:string,...args:unknown[]) {
      return type==='webgl2' ? null : Reflect.apply(original,this,[type,...args]);
    } as typeof original;
  });
}
