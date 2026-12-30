import { type PitchType, type PlayResult, type ZonePoint, clamp } from '../baseball-physics';
import { step } from '../motion-curve';
import { handSign, type Hand } from '../handedness';
import { plateTarget } from '../delivery';
import type { ParkImages } from '../stadium';
import type { Venue } from '../game-settings';
import { fieldTarget, incoming3D, outgoing3D } from './camera';
import { plateStage, renderStage, type AtBat } from './stage';
import { mix, spinAround, type Basis, type V } from './space';
import { Joint } from './skeleton';
import { windup } from './windup';
import { receivePocket, timeToMitt } from './defense';
import type { Stage } from './device';

export interface BallInPlay {
  pitch:PitchType;
  actual:ZonePoint;
  flightMs:number;
  progress:number;
  elapsed:number;
  result?:PlayResult|'foul';
}

// Visual spin rates keep the seams readable at ordinary frame rates.
// The transverse axis follows the same horizontal and vertical break as
// incoming3D. Gyro spin tilts it toward the line of flight.
const turns:Record<PitchType['id'],[gyro:number,radiansPerSecond:number]>={
  fastball:[.018,32],slider:[.46,31],curve:[.106,36],
  shoot:[-.17,27],forkball:[.048,8],changeup:[-.19,19],
};
const grips:Partial<Record<Hand,Basis>>={};
export function pitchRotation(pitch:PitchType,hand:Hand,ms:number):Basis {
  const grip=grips[hand]??=windup(1,0,hand).bones[Joint.PalmR];
  const [gyro,speed]=turns[pitch.id];
  const s=handSign(hand);
  return spinAround(grip,[pitch.break.y,s*pitch.break.x,s*gyro],ms*.001*speed);
}

function seamRotation(ball:BallInPlay,hands:AtBat['hands'],reduced:boolean):Basis {
  const hand=hands.pitcher;
  const {pitch,progress,flightMs,result,elapsed}=ball;
  if(reduced)return pitchRotation(pitch,hand,0);
  // Let the pocket arrest the spin on a take. For a hit, carry the exact
  // orientation at contact into the new axis without resetting the seams.
  if(!result || elapsed<=0){
    return pitchRotation(pitch,hand,Math.min(progress*flightMs,flightMs+timeToMitt(flightMs)));
  }
  const foul=result==='foul';
  const spray=foul ? 67*handSign(hands.batter) : result.sprayAngleDeg;
  const rate=foul ? 33 : 13+22*(result.backspin??1);
  const angle=spray*Math.PI/180;
  return spinAround(pitchRotation(pitch,hand,flightMs),[-Math.cos(angle),0,Math.sin(angle)],elapsed*.001*rate);
}

function position(play:AtBat,state:BallInPlay,ago:number):V {
  const {actual,flightMs,progress,result}=state;
  const t=(state.elapsed-ago)*.001;
  if(result && t>=0) {
    if(result!=='foul')return outgoing3D(play.view,result,actual,t);
    const [x,y]=fieldTarget(play.view,plateTarget(actual));
    const v=96/3.6, angle=26*Math.PI/180, side=67*Math.PI/180*handSign(play.hands.batter);
    return [x+v*Math.cos(angle)*Math.sin(side)*t,Math.max(.037,y+v*Math.sin(angle)*t-4.905*t*t),
      v*Math.cos(angle)*Math.cos(side)*t];
  }
  if(t>0 && play.receive && !result) {
    const travel=timeToMitt(flightMs);
    const f=clamp(t*1000/travel,0,1);
    return mix(fieldTarget(play.view,plateTarget(actual)),receivePocket(play.receive),f);
  }
  return incoming3D(play.view,state.pitch,actual,play.hands.pitcher,flightMs,
    result ? 1+(state.elapsed-ago)/flightMs : progress-ago/flightMs);
}

/** A short shutter trail behind moving baseballs. Use the same camera
 * and time sample for both the ball mesh and the translucent HUD. */
function exposure(ctx:CanvasRenderingContext2D,stage:Stage,state:BallInPlay,play:AtBat) {
  const {camera,ball}=stage;
  if(!ball || state.progress<=0 || (!state.result && state.elapsed>0))return;
  const duration=Math.min(36,state.progress*state.flightMs,state.result?state.elapsed:Infinity);
  const first=camera.project(position(play,state,duration));
  const last=camera.project(ball.point);
  const dx=last.x-first.x,dy=last.y-first.y;
  const length=Math.hypot(dx,dy);
  const r=last.scale*ball.radius;
  if(length<r*1.9 || last.depth<.19 || first.depth<.19)return;
  ctx.save();
  const fade=ctx.createLinearGradient(first.x,first.y,last.x,last.y);
  fade.addColorStop(0,'rgba(255,249,206,0)');
  fade.addColorStop(1,state.result?'rgba(255,234,169,.73)':'rgba(239,248,255,.61)');
  ctx.fillStyle=fade;
  ctx.beginPath();
  ctx.moveTo(first.x,first.y);
  for(const k of [1,-1]){
    ctx.lineTo(last.x-(dx+dy*.73*k)*r/length,last.y-(dy-dx*.73*k)*r/length);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawAtBat(ctx:CanvasRenderingContext2D,w:number,h:number,park:ParkImages,venue:Venue,
    play:AtBat,state:BallInPlay|undefined,reduced:boolean) {
  let stage:Stage|undefined;
  const drawn=renderStage(ctx,w,h,park,venue,software=>{
    let {ball,gaze}=play;
    if(state && play.phase>=1) {
      const point=position(play,state,0);
      const {elapsed,result,progress}=state;
      ball={point,radius:.0366,rotation:seamRotation(state,play.hands,reduced)};
      // Let the eyes settle on contact before following the batted ball.
      // A take keeps tracking down to the plate, then returns to the stance.
      if(!reduced) {
        const plate=fieldTarget(play.view,plateTarget(state.actual));
        const after=elapsed>=0;
        const follow=result?step(62,218,elapsed):0;
        const fade=result?1-step(155,240,elapsed):1-step(-28,55,elapsed);
        gaze={
          point:after?mix(plate,point,follow):point,
          batter:step(.04,.8,progress)*fade,
          pitcher:result?step(48,149,elapsed)*(1-step(172,238,elapsed)):0,
        };
      }
    }
    stage=plateStage(w,h,{...play,ball,gaze,shutter:!software && !reduced && play.shutter!==false});
    return stage;
  });
  if(drawn && stage && state && !reduced)exposure(ctx,stage,state,play);
  return drawn;
}
