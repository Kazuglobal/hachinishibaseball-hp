import { clamp, type PlayResult } from '../baseball-physics';
import { handSign, type Hand } from '../handedness';
import { fielderRoute } from '../broadcast-camera';
import { positionNumbers } from '../diamond-poses';
import { BAGS, DEFENSE } from '../field-defense';
import { relayLegs, runnerRoute } from '../relay';
import { step } from '../motion-curve';
import { type V, type Bone, angles, at, bone, hinge, mix, move, mul, Y } from './space';
import { articulate, cleat, closeThumb, legs, look, shoulders, torso, type Pair } from './skeleton';
import { moundHeight, RELEASE_3D } from './windup';

export interface Receive { aim:V; close:number; recoil:number; call:number }

// The batter's contact plane is in front of the plate. Even the end of
// a sweeping barrel must clear the pocket while the catcher is reaching.
export const POCKET_DEPTH=1.414;
export const timeToMitt=(flightMs:number)=>POCKET_DEPTH*flightMs/RELEASE_3D[2];

/** Elapsed is measured from crossing the plate. Absorb the pitch only
 * once it has travelled the remaining distance into the pocket. */
export function catchMotion(aim:V,flightMs:number,elapsed:number,call:number,reduced:boolean):Receive {
  const since=Math.max(0,elapsed-timeToMitt(flightMs));
  const u=since/39;
  const recoil=reduced?0:u*Math.exp(1-u);
  return {aim,recoil,call,close:step(0,113,since)};
}

export function receivePocket({aim,recoil}:Receive):V {
  return [clamp(aim[0],-.656,.656),clamp(aim[1]-.046*recoil,.18,1.432),-POCKET_DEPTH-.104*recoil];
}

export function receiver(state:Receive,breathing:number,umpire:boolean,batter:Hand='right') {
  const {close,recoil}=state,call=step(0,1,state.call);
  const pocket=receivePocket(state);
  const [side,level]=pocket;
  const low=step(.766,.184,level),high=step(.824,1.42,level);
  const slot=-.159*handSign(batter);
  const reach=side*.39;
  const x=umpire ? slot+reach*.18 : .032+reach;
  const y=umpire ? .713+.169*call : .466+.214*high-.227*low-.038*recoil;
  const z=umpire ? -2.634 : -1.977;
  const belt=bone([x,y+.008*breathing,z],angles(.136*side,.097));
  // Shift the breastbone toward the pitch before reaching with the mitt.
  // A low receive sits deeper, a high one comes up out of the squat.
  const lean:V=umpire ? [.044*side,.475,.377-.254*call] :
    [.294*side+.036,.478,.212+.108*low-.027*high];
  const chest=torso(belt,lean,.47*side-.037,-.144*side);
  const head=look(chest,-.06*side,.155-.116*level+.146*low,-.055*side);
  const foot=(s:number)=>cleat([(umpire?slot:0)+s*(umpire ? .379 : .346),0,z+.232],s*.613,0);
  const shoes:Pair<Bone>=[foot(1),foot(-1)];
  const knees=legs(belt,shoes,[[.763,0,1],[-.763,0,1]]);
  const [r,l]=shoulders(chest);
  const throwing:V=umpire ? [x+.286+.069*call,y-.144+.807*call,z+.253] : at(chest,.183,-.408,-.104);
  const weakHand:V=umpire ? [x-.36,y-.101+.093*call,z+.357] : pocket;
  const strong=hinge(r,throwing,umpire?[.47,-.6,-.87]:[.45,-.596,-.27],.309,.357);
  const weak=hinge(l,weakHand,umpire?[-.56,-.69,-.88]:[-.94,-.68,-.11],.32,.36);
  const hands:Pair<Bone>=[bone(throwing,angles(0,0,-.63*call)),
    bone(weakHand,angles(-.13+.138*side,-.103-.378*close-.213*low,-.21+.386*side+.414*close))];
  return articulate({belt,chest,head,shoes,knees,elbows:[strong,weak],hands,thumb:closeThumb(hands[1],.04+close*1.12)});
}

interface Running {
  x:number; z:number; distance:number; dx:number; dz:number; moving:boolean;
  reach:number; ready?:number;
}

/** Plant each stride from distance travelled. The knees, opposing arms,
 * spine and gaze respond to the same running cycle, including in a replay. */
export function running(route:Running,runner:boolean,reachTo?:V,throwing=0) {
  const {x,z,distance,dx,dz,moving,reach,ready=0}=route;
  const run=moving?step(0,.65,distance)*(1-.73*reach):0;
  const pace=distance*1.87;
  const wave=Math.sin(pace)*run;
  const yaw=Math.atan2(dx,dz||1e-6);
  const root=angles(yaw);
  const y=moundHeight(x,z);
  const ground=reachTo?step(1.15,.16,reachTo[1])*reach:.405*ready;
  const jump=reachTo?step(1.95,2.87,reachTo[1])*reach:0;
  const lift=.68*jump;
  const base=bone([x,y+lift,z],root);
  const belt=bone(at(base,0,.85+.075*Math.abs(wave)-.224*ground,0),angles(yaw+.189*wave));
  const chest=torso(belt,move(mul(Y,1-.522*ground),root.z,.236+.17*run+.49*ground),
    yaw-.302*wave+.24*throwing,.068*wave);
  const head=look(chest,yaw,.098-.23*jump+.38*ground-.155*ready,.053*wave);
  const foot=(side:number)=>{
    const drive=side*wave;
    const back=Math.max(0,Math.cos(pace)*side)*run;
    const pos=at(base,side*(.24-.12*run),.264*back+.117*Math.abs(drive),.148+.518*drive);
    return cleat(pos,yaw+side*.13,.82*back+.51*Math.max(0,-drive));
  };
  const shoes:Pair<Bone>=[foot(1),foot(-1)];
  const knees=legs(belt,shoes,[move(root.z,root.x,.366),move(root.z,root.x,-.366)]);
  const roots=shoulders(chest);
  const hand=(side:number)=>at(chest,side*(.216+.089*run+.096*ready),-.453+.289*run-.176*side*wave,.226-.297*side*wave+.107*ready);
  const dominant=mix(hand(1),at(chest,.3,.196,-.269),throwing);
  const target=reachTo?mix(hand(-1),reachTo,reach):hand(-1);
  const elbows:Pair<V>=[hinge(roots[0],dominant,at(anglesAtOrigin(root),.31,-.792,-.6),.313,.359),
    hinge(roots[1],target,at(anglesAtOrigin(root),-.31,-.792,-.6),.313,.359)];
  const hands:Pair<Bone>=[bone(dominant,root),bone(target,angles(yaw,0,runner?-.32:.38))];
  return articulate({belt,chest,head,shoes,knees,elbows,hands,thumb:closeThumb(hands[1],.62*reach)});
}

function anglesAtOrigin(b:ReturnType<typeof angles>) {return bone([0,0,0],b);}

export function fieldingPoses(play:PlayResult,time:number) {
  const passes=relayLegs(play);
  const field=DEFENSE.map((_,i)=>{
    const route=fielderRoute(i,play,time);
    const covering=passes.find(p=>p.catcher===i && !p.carry);
    const picking=play.fielding?.index===i && play.outcome==='out';
    const pass=passes.find((p,j)=>!p.carry && (j ? passes[j-1].catcher : play.fielding?.index)===i);
    const throwing=pass?step(-.258,-.102,time-pass.start)*(1-step(-.08,.064,time-pass.start)):0;
    const height=picking && play.fielding ? play.fielding.point.h : 1.26;
    const glove:V=covering ? [BAGS[covering.bag].x,1.24,BAGS[covering.bag].z]:
      [route.x,clamp(height,.131,2.8),route.z];
    return {route,runner:false,glove,throwing,number:Number(positionNumbers[i])};
  });
  for(let i=0;i<4;i++){
    if(i>0 && !play.basesBefore?.[i-1])continue;
    const r=runnerRoute(play,i,time);
    if(!r.retired) field.push({route:{...r,reach:0},runner:true,number:play.runnerNumbers?.[i]??8,glove:[0,0,0],throwing:0});
  }
  return field;
}
