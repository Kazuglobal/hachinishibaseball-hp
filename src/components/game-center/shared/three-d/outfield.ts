import { clamp, lerp } from '../baseball-physics';
import { DEFENSE } from '../field-defense';
import { step } from '../motion-curve';
import type { UniformId } from '../uniform-preference';
import { camera } from './camera';
import { running } from './defense';
import type { Player, Stage } from './device';
import { type Bone, type V, angles, at, bone, hinge, len, mix, move, mul, sub, unit } from './space';
import { type Pair, Joint as J, articulate, cleat, closeThumb, legs, look, shoulders, torso } from './skeleton';

export interface Chase {
  x:number; z:number;
  yaw:number; run:number; distance:number;
  jump:number; dive:number;
  ball:V;
  time:number;
  toCatch:number;
  since:number|null;
  caught:boolean;
  ready:boolean;
}

export interface OutfieldView {
  x:number; y:number; z:number; focal:number; horizon:number;
}

/** The follow camera faces home. The catch drill's positive X is therefore
 * the opposite of field X. Only the boundary between the two systems flips. */
export function facing(yaw:number,vx:number,vz:number,dt:number) {
  const desired=Math.hypot(vx,vz)>.16 ? Math.atan2(-vx,vz) : Math.PI;
  const delta=desired-yaw;
  return yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-12*dt));
}

function reachable(root:V,hand:V) {
  const toward=sub(hand,root);
  return move(root,unit(toward),Math.min(.665,len(toward)));
}

/** The gather, airborne arc and recovery keep running on the presentation
 * clock even after the result has stopped the collision simulation. */
export function chasePose(state:Chase) {
  const {x,z,distance,jump,dive,ball,since,caught,ready}=state;
  const done=since??0;
  const settle=step(.085,.63,done);
  const yaw=facing(state.yaw,0,0,Math.max(0,done-.53)*.53);
  const ground=bone([x,0,z],angles(yaw));
  const stretch=step(.034,.338,dive)*(1-step(.67,1,dive));
  const jumpHeight=jump>=0?Math.max(0,3*jump*(1-jump)):0;
  const tuck=step(.02,.49,jump)*(1-step(.57,1,jump));
  const landing=step(.79,.99,jump)*(1-step(1,1.31,jump));
  const air=step(.028,.322,dive)*(1-step(.39,.684,dive));
  const grab=ready?0:step(.45,.052,state.toCatch)*(since!==null&&!caught?1-settle:1);
  const run=state.run*(1-settle)*(1-stretch)*(1-.73*tuck);
  const phase=(distance+Math.min(.26,done)*state.run*3.9)*1.93;
  const stride=Math.sin(phase)*run;
  const crouch=step(1.39,.2,ball[1])*grab*(1-settle)*(1-stretch);
  const rise=.805-.018*Math.abs(stride)+.053*run*Math.abs(Math.cos(phase))
    +jumpHeight-.077*landing-.223*crouch;
  const root=at(ground,0,lerp(rise,.164+.406*air,stretch),.061*grab);
  const belt=bone(root,angles(yaw+.144*stride,.083+stretch*1.422));
  const lean=.21+run*.124+crouch*.563+stretch*1.345;
  const chest=torso(belt,angles(yaw,lean).y,yaw-.32*stride+.149*grab,-.12*stride-.08*stretch);
  const gaze=ready?-.065:-Math.atan2(ball[1]-chest.p[1],Math.max(.82,Math.hypot(ball[0]-x,ball[2]-z)));
  const turn=Math.atan2(ball[0]-x,ball[2]-z)-yaw;
  const head=look(chest,yaw+clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-.882,.882)*(1-settle),
    clamp(gaze,-.842,.614)*(1-settle)+.186*stretch,.046*stride);
  const foot=(side:number)=>{
    const forward=stride*side;
    const heel=run*Math.max(0,Math.cos(phase)*side);
    const support=at(ground,side*(.225-.124*run),jumpHeight+tuck*(side===1 ? .163 : .071)+
      .183*heel+.092*Math.abs(stride),.156+.445*forward+tuck*side*.176);
    const prone=at(ground,side*.175,air*(side===1 ? .421 : .305)+.088*stretch,-.93+.08*side);
    return cleat(mix(support,prone,stretch),yaw+.136*side,
      lerp(.62*heel+.43*Math.max(0,-forward)+.433*tuck,1.443,stretch));
  };
  const shoes:Pair<Bone>=[foot(1),foot(-1)];
  const knee=(s:number):V=>move(move(ground.z,ground.x,.382*s),ground.y,-1.58*stretch);
  const knees=legs(belt,shoes,[knee(1),knee(-1)]);
  const [right,left]=shoulders(chest);
  const swing=(side:number)=>at(chest,side*(.237+.059*run),-.443+.27*run-.151*side*stride,.212-.343*side*stride);
  const hand=reachable(right,mix(swing(1),at(ground,.22,root[1]+.127,.532),stretch));
  const catchAt=at(ground,-.124,root[1]+1.16,.329);
  const track=mix(catchAt,ball,step(1.52,.072,state.toCatch));
  const reach=reachable(left,mix(mix(swing(-1),at(ground,-.228,root[1]+.109,1.176),stretch),track,
    Math.max(grab,tuck)));
  const pocket=reachable(left,mix(reach,at(chest,-.09,-.08,.339),settle*(caught?1:0)));
  const arm=(s:number):V=>move(move(mul(ground.x,.614*s),[0,-1,0],.941),ground.z,-.578);
  const elbows:Pair<V>=[hinge(right,hand,arm(1),.313,.359),hinge(left,pocket,arm(-1),.313,.359)];
  const close=caught?step(0,.128,done):0;
  const hands:Pair<Bone>=[
    bone(hand,angles(yaw,.19)),
    bone(pocket,angles(yaw+.11,-.329-.633*grab+.774*close,.378-.507*grab)),
  ];
  return articulate({belt,chest,head,shoes,knees,elbows,hands,thumb:closeThumb(hands[1],.144+close*.943)});
}

export function outfieldStage(w:number,h:number,view:OutfieldView,state:Chase,uniform:UniformId,reduced:boolean):Stage {
  const lens=state.ready
    ? camera(w,h,[state.x,2.817,state.z+6.27],[0,0,-1],1.514*h,w/2,h*.182)
    : camera(w,h,[-view.x,view.y,view.z],[0,0,-1],view.focal,w/2,view.horizon);
  const rig=chasePose(state);
  const actors:Player[]=[{rig,role:'fielder',uniform,number:8,detailed:true,shadow:0}];
  for(const [i,spot] of DEFENSE.entries()){
    if(i===6)continue;
    const project=lens.project([spot.x,0,spot.z]);
    if(project.depth<1.8||project.x<-22||project.x>w+22||project.y>h+48)continue;
    const route={x:spot.x,z:spot.z,distance:0,dx:-spot.x,dz:-spot.z,moving:false,reach:0};
    actors.push({role:'fielder',rig:running(route,false),uniform,number:0});
  }
  const stage:Stage={camera:lens,actors,field:true,outfield:true};
  const done=state.since??0;
  if(!state.ready && (!state.caught || done<.082)) {
    const meet=state.caught?step(0,.082,done):0;
    const point=mix(state.ball,rig.bones[J.PalmL].p,meet);
    const {scale,depth}=lens.project(point);
    if(depth>1.2) {
      const radius=lerp(clamp(3.16/scale+.043,.057,1.69),.037,meet);
      point[1]=Math.max(point[1],radius*.77);
      const spin=reduced ? 0 : (state.time+done)*11;
      stage.ball={point,rotation:angles(spin,.41,spin*.46),radius};
    }
  }
  return stage;
}
