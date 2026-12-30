import { camera } from './camera';
import type { Stage } from './device';
import { type V, sub, unit } from './space';

export const KOSHIEN_VIEWS=['本塁','左翼','中堅','右翼','銀傘','全景'] as const;
export type KoshienView=typeof KOSHIEN_VIEWS[number];

const views: Record<Exclude<KoshienView,'全景'>,[eye:V,aim:V,zoom:number]> = {
  本塁:[[0,1.68,-4.55],[0,.9,4.5],1.05],
  左翼:[[-60,4.95,65],[-15,10.7,119],1.01],
  中堅:[[0,2.06,73],[0,16.5,139],1.33],
  右翼:[[65,15.2,44],[3,6.7,63],.86],
  銀傘:[[-24,17,81],[0,7,-9],.99],
};

/** Orbit the whole stadium from the air. At field level turn the head
 * in place, keeping the camera on the original side of the wall. */
export function koshienView(w:number,h:number,view:KoshienView,degrees:number):Stage {
  const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  if(view==='全景') {
    const eye:V=[155*s,181,54+155*c];
    const lens=Math.min(w*1.018,h*1.113);
    return {camera:camera(w,h,eye,unit(sub([s*6,5,54+c*6],eye)),lens),actors:[],aerial:true};
  }
  const [eye,aim,zoom]=views[view];
  const [x,y,z]=sub(aim,eye);
  const dir=unit([x*c+z*s,y,z*c-x*s]);
  const lens=Math.min(zoom*h,.893*w);
  return {camera:camera(w,h,eye,dir,lens),actors:[]};
}
