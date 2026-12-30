import { plantOnBag } from './diamond-poses';
import { SHIRT_POSES } from './shirt-poses.generated';
import { BALLPARK_LIGHT } from './ballpark-light.generated';

const WIDTH=128, HEIGHT=136, COLUMNS=16;
// 160px square orthographic render with a 16px / 8px trim and anchored soles.
const GROUND=160*.7635-8;
export const DIAMOND_WIDTH=WIDTH*COLUMNS;
type Ctx=CanvasRenderingContext2D;
// Two rows at original resolution. Submitting the entire 2048px-wide sheet
// for each fielder can force a full canvas flush several times per frame.
const STRIP_HEIGHT=HEIGHT*2;
interface AthleteSheets {
  strips: ImageBitmap[];
  shadow: HTMLCanvasElement;
}
const sheets=new WeakMap<HTMLImageElement,AthleteSheets>();

/** Decode and crop before the first cut to the field. The original image
 * stays usable while preparing, and on browsers without ImageBitmap. */
export async function prepareAthleteSheets(atlas: HTMLImageElement) {
  if (atlas.naturalWidth!==DIAMOND_WIDTH || sheets.has(atlas)) return;
  const shadow=document.createElement('canvas');
  shadow.width=atlas.naturalWidth/4;
  shadow.height=atlas.naturalHeight/4;
  const c=shadow.getContext('2d');
  if (!c) return;
  const strips:ImageBitmap[]=[];
  if(typeof createImageBitmap==='function') {
    const source=await createImageBitmap(atlas).catch(()=>null);
    if(source) {
      try {
        for(let y=0;y<source.height;y+=STRIP_HEIGHT) {
          const h=Math.min(STRIP_HEIGHT,source.height-y);
          strips.push(await createImageBitmap(source,0,y,source.width,h));
        }
      } catch {
        for (const strip of strips) strip.close();
        strips.length=0;
      } finally {
        source.close();
      }
    }
  }
  if (strips.length) {
    strips.forEach((strip,i)=>c.drawImage(strip,0,i*STRIP_HEIGHT/4,shadow.width,strip.height/4));
  } else {
    c.drawImage(atlas,0,0,shadow.width,shadow.height);
  }
  c.globalCompositeOperation='source-in';
  c.fillStyle='#102030';
  c.fillRect(0,0,shadow.width,shadow.height);
  sheets.set(atlas,{strips,shadow});
}

export function drawAthlete(c:Ctx, atlas:HTMLImageElement, frame:number, x:number, y:number,
  size:number, number:number, red:boolean) {
  const left=frame%COLUMNS*WIDTH, top=Math.floor(frame/COLUMNS)*HEIGHT;
  const unit=size*1.86/160;
  c.save();
  const pivot=plantOnBag(frame,size);
  c.translate(x+pivot.x,y+pivot.y);
  c.scale(unit,unit);
  const ready=sheets.get(atlas);
  if (ready) {
    c.save();
    c.transform(1,0,BALLPARK_LIGHT.fielding.keyX*.63,-.23,0,0);
    c.globalAlpha=.37;
    c.drawImage(ready.shadow,left/4,top/4,WIDTH/4,HEIGHT/4,-WIDTH/2,-GROUND,WIDTH,HEIGHT);
    c.restore();
  }
  c.fillStyle='#07192433';
  c.beginPath();
  c.ellipse(0,1,23,4,0,0,Math.PI*2);
  c.fill();
  c.translate(-WIDTH/2,-GROUND);
  const strip=ready?.strips[Math.floor(top/STRIP_HEIGHT)];
  c.drawImage(strip ?? atlas,left,strip ? top%STRIP_HEIGHT : top,WIDTH,HEIGHT,0,0,WIDTH,HEIGHT);
  // The number is part of the local shirt plane. The packer omits occluded panels.
  const glyph=SHIRT_POSES[frame];
  if(glyph && size>=24 && number) {
    c.transform(...glyph);
    c.scale(1/16,1/16);
    c.textAlign='center';
    c.textBaseline='middle';
    c.fillStyle=red?'#98112c':'#172747';
    c.font='900 21px Arial';
    c.fillText(String(number),0,1);
  }
  c.restore();
}
