import { FIELD, clamp, breakOffsetAt, type Delivery, type PitchType, type PlayResult, type ZonePoint } from './baseball-physics';
import { ballWorld, travelAt, travelTime } from './field-defense';
import type { Hand } from './handedness';
import { BATTING, pitchFlightX } from '../games/homerun-challenge/batting';
import { pitchDisplayRadius, pitchLanePosition, PITCHER_HAND_BALL_RADIUS } from '../games/strike-pitching/pitch-model';
import { sequenceDuration } from './relay';

/** Recover from an isolated display stall during a delivery. Wait for
 * 200 ms of regular frames before treating a gap as an interruption.
 * A continuously slow device must still run at the intended game speed.
 * Meter input, selection and results always use the unmodified clock. */
export class DeliveryPacing {
  private steadyMs=0;

  stall(elapsed:number,active:boolean):number {
    if(!active || elapsed>=50) {
      const interrupted=active && elapsed>100 && this.steadyMs>=200;
      this.steadyMs=0;
      return interrupted ? elapsed-1000/30 : 0;
    }
    if(elapsed>0)this.steadyMs+=elapsed;
    return 0;
  }
}

export const RELEASE = {x:-.35,y:1.85,z:FIELD.MOUND_TO_PLATE-1.4};
export const BATTER_X = -.85;
const middle = (FIELD.ZONE_TOP+FIELD.ZONE_BOTTOM)/2;
const halfHeight = (FIELD.ZONE_TOP-FIELD.ZONE_BOTTOM)/2;

export function plateTarget(p:ZonePoint) {
  return {x:p.x*FIELD.ZONE_WIDTH/2,y:middle+p.y*halfHeight};
}

/** Keep the rendering of assisted hits inside the combined bat and ball radii. */
export function contactTarget(aim:ZonePoint,actual:ZonePoint) {
  const p=plateTarget(aim), hit=plateTarget(actual);
  return {x:hit.x+clamp(p.x-hit.x,-.034,.034),y:hit.y+clamp(p.y-hit.y,-.039,.039)};
}

/** The box camera looks down the positive Z axis from 9m behind the plate.
 * The mound camera measures depth from a point 10m behind the rubber. */
export function deliveryCamera(view:Delivery['view'],width:number,height:number) {
  const box=view==='box';
  const back=box ? 9 : 0;
  const eye=box ? 1.7 : 2.1;
  const plateDepth=box ? 0 : FIELD.MOUND_TO_PLATE+10;
  const plateScale=box ? height*.36 : height/3;
  const focal=plateScale*(plateDepth+back);
  const horizon=box ? height*.3 : height/15;
  const project=(x:number,y:number,z:number)=>{
    const scale=focal/Math.max(box ? .35 : .5,z+back);
    return {x:width/2+x*scale,y:horizon-(y-eye)*scale,scale};
  };
  const zone=(x:number,y:number)=>({
    x:(x-width/2)/plateScale/(FIELD.ZONE_WIDTH/2),
    y:(eye-(y-horizon)/plateScale-middle)/halfHeight,
  });
  const incoming=(pitch:PitchType,actual:ZonePoint,hand:Hand,flightMs:number,progress:number)=>{
    const p=clamp(progress,0,box?1.4:1.2);
    const target=plateTarget(actual), seconds=flightMs/1000;
    if (!box) {
      const z=11.5+(plateDepth-11.5)*p;
      const pos=pitchLanePosition(pitch,target,p,seconds,hand);
      const point=project(pos.x,pos.y,z);
      const r=pitchDisplayRadius(p,height,Math.max(2,plateScale*.0366));
      return {x:point.x,y:point.y,r,z};
    }
    const bend=breakOffsetAt(pitch,Math.min(1,p));
    const z=RELEASE.z*(1-p);
    const x=pitchFlightX(RELEASE.x,target.x,bend.x,p,hand);
    const y=RELEASE.y+(target.y-RELEASE.y)*p+bend.y+4.905*seconds*seconds*p*(1-p);
    const pos=project(x,y,Math.max(-1.5,z));
    const grip=PITCHER_HAND_BALL_RADIUS/100;
    const r=(grip+(.0366-grip)*Math.min(1,p*4))*pos.scale;
    return {x:pos.x,y:pos.y,r,z};
  };
  const outgoing=(play:PlayResult,actual:ZonePoint,seconds:number)=>{
    const start=plateTarget(actual);
    const t=Math.min(.85,seconds/Math.max(.001,travelTime(play)));
    const point=travelAt(play,t);
    const ground=ballWorld(point.d,play.sprayAngleDeg);
    const fade=clamp(1-seconds/.24,0,1);
    const y=point.h+(start.y-(play.trajectory?.path[0].h ?? start.y))*fade;
    return project(start.x*fade+(box?1:-1)*ground.x,Math.max(.04,y),box?ground.z:plateDepth-ground.z);
  };
  return {project,zone,plateDepth,plateScale,incoming,outgoing};
}

export function replayTime(play:PlayResult) {
  const pitch=play.delivery;
  const lead=pitch ? pitch.windupMs+pitch.flightMs+pitch.timingMs : 0;
  const cut=pitch?.view==='box' ? BATTING.presentationMs : 240;
  const duration=lead+Math.max(900,sequenceDuration(play)*1000);
  return {duration,impact:lead/duration,cut:pitch ? (lead+cut)/duration : 0};
}
