import { plantOnBag } from './diamond-poses';
import { SHIRT_POSES } from './shirt-poses.generated';
import { BALLPARK_LIGHT } from './ballpark-light.generated';

const WIDTH=128, HEIGHT=136, COLUMNS=16;
// 160px square orthographic render with a 16px / 8px trim and anchored soles.
const GROUND=160*.7635-8;
export const DIAMOND_WIDTH=WIDTH*COLUMNS;
type Ctx=CanvasRenderingContext2D;
const shadows=new WeakMap<HTMLImageElement,HTMLCanvasElement>();

function silhouettes(atlas:HTMLImageElement) {
  const cached=shadows.get(atlas);
  if (cached) return cached;
  const image=document.createElement('canvas');
  image.width=atlas.naturalWidth/4;
  image.height=atlas.naturalHeight/4;
  const c=image.getContext('2d')!;
  c.drawImage(atlas,0,0,image.width,image.height);
  c.globalCompositeOperation='source-in';
  c.fillStyle='#102030';
  c.fillRect(0,0,image.width,image.height);
  shadows.set(atlas,image);
  return image;
}

export function drawAthlete(c:Ctx, atlas:HTMLImageElement, frame:number, x:number, y:number,
  size:number, number:number, red:boolean) {
  const left=frame%COLUMNS*WIDTH, top=Math.floor(frame/COLUMNS)*HEIGHT;
  const unit=size*1.86/160;
  c.save();
  const pivot=plantOnBag(frame,size);
  c.translate(x+pivot.x,y+pivot.y);
  c.scale(unit,unit);
  c.save();
  c.transform(1,0,BALLPARK_LIGHT.fielding.keyX*.63,-.23,0,0);
  c.globalAlpha=.37;
  c.drawImage(silhouettes(atlas),left/4,top/4,WIDTH/4,HEIGHT/4,-WIDTH/2,-GROUND,WIDTH,HEIGHT);
  c.restore();
  c.fillStyle='#07192433';
  c.beginPath();
  c.ellipse(0,1,23,4,0,0,Math.PI*2);
  c.fill();
  c.translate(-WIDTH/2,-GROUND);
  c.drawImage(atlas,left,top,WIDTH,HEIGHT,0,0,WIDTH,HEIGHT);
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
