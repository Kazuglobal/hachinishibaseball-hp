import type { UniformId } from '../uniform-preference';
import { battingFrame } from '../player-motion';
import { camera, fieldTarget } from './camera';
import type { Stage } from './device';
import { Joint } from './skeleton';
import { sub, unit, type V } from './space';
import { chasePose } from './outfield';
import { swing } from './swing';
import { delivery3D, windup } from './windup';

export type PlayerSubject = 'pitcher' | 'batter' | 'fielder';
export type Subject = PlayerSubject | 'park';
export type Detail = 'full' | 'chest' | 'head';

/** Use the same rig and embroidery as play. Orbit a selected joint so
 * the player's cap and placket stay centred even in a narrow viewport. */
export function kitView(w:number,h:number,uniform:UniformId,subject:Subject,detail:Detail,degrees:number):Stage {
  const turn=degrees*Math.PI/180;
  const aspect=w/h;
  if(subject==='park') {
    // Leave room for the entire motto in centre field. Widen towards
    // the lines to include the high net and both ends of the gym.
    const side=Math.min(1,Math.abs(degrees)/70);
    const direction:V=[Math.sin(turn),.049+.052*side,Math.cos(turn)];
    const lens=h*Math.min(2.76-1.59*side,(1.58-.63*side)*aspect);
    return {actors:[],camera:camera(w,h,[0,1.58,-1],unit(direction),lens)};
  }
  const pitching=subject==='pitcher';
  const crown=detail==='head',full=detail==='full';
  const frame=full? -1280 : crown? -910 : 0;
  const rig=subject==='fielder' ? chasePose({
    x:0,z:64,yaw:Math.PI,run:0,distance:0,jump:-1,dive:-1,
    ball:[0,1,0],time:0,toCatch:0,since:null,caught:false,ready:true,
  }) : pitching ? windup(delivery3D(crown?-460:-182),0)
    : swing(battingFrame(frame,frame,130),fieldTarget('box',{x:0,y:.81}),0);
  const point=rig.bones[crown?Joint.Head:Joint.Chest];
  const [x,y,z]=point.p;
  const focus:V=[x,y+(crown?.061:full?-.392:-.096),z];
  const angle=Math.atan2(point.z[0],point.z[2])+turn+(crown?0:pitching?-.32:full?-.38:-.267);
  const r=crown?1.14:full?3.36:1.44;
  const tilt=crown?.33:full?.08:.069;
  const eye:V=[x+r*Math.sin(angle),focus[1]+r*tilt,z+r*Math.cos(angle)];
  const ratio=crown?4.02:full?1.49:1.17;
  const focal=ratio*h*Math.min(1,aspect/(crown?.98:1.06));
  const palm=rig.bones[Joint.PalmR];
  return {
    camera:camera(w,h,eye,unit(sub(focus,eye)),focal),
    actors:[{role:subject,rig,number:pitching?1:8,uniform,detailed:true,shadow:pitching?1:0}],
    ball:pitching?{point:palm.p,rotation:palm,radius:.0366}:undefined,
  };
}
