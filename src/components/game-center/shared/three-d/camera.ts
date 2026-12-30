import { clamp, breakOffsetAt, type Delivery, type PitchType, type PlayResult, type ZonePoint } from '../baseball-physics';
import { handSign, type Handedness, type Hand } from '../handedness';
import { plateTarget } from '../delivery';
import { step } from '../motion-curve';
import { ballWorld, travelAt, travelTime } from '../field-defense';
import { type V, cross, dot, mul, sub, unit, Y, Z } from './space';
import { RELEASE_3D } from './windup';

export type Angle='game'|'pitcher'|'batter';
export interface Camera {
  matrix:Float32Array;
  eye:V;
  focalRatio:number;
  width:number;
  height:number;
  right:V;
  forward:V;
  project(point:V):{x:number;y:number;scale:number;depth:number};
}

/** Off-axis perspective keeps the plate fixed under the touchscreen while
 * the reverse camera looks over (and to one side of) the pitcher's shoulder. */
export function camera(w:number,h:number,eye:V,forward:V,lens:number,ox=w/2,oy=h/2):Camera {
  const right=unit(cross(Y,forward));
  const up=cross(forward,right);
  const project=(p:V)=>{
    const relative=sub(p,eye),depth=dot(relative,forward);
    const scale=lens/Math.max(.02,depth);
    return {x:ox+scale*dot(relative,right),y:oy-scale*dot(relative,up),scale,depth};
  };
  const near=.19,far=470;
  const x=(ox*2/w-1),y=(1-oy*2/h);
  const matrix=new Float32Array(16);
  for(let i=0;i<3;i++) {
    matrix[i*4]=right[i]*lens*2/w+x*forward[i];
    matrix[i*4+1]=up[i]*lens*2/h+y*forward[i];
    matrix[i*4+2]=forward[i]*(far+near)/(far-near);
    matrix[i*4+3]=forward[i];
  }
  for(let i=0;i<4;i++) matrix[12+i]=-dot(eye,[matrix[i],matrix[i+4],matrix[i+8]]);
  matrix[14]-=2*far*near/(far-near);
  return {matrix,eye,right,forward,project,focalRatio:lens/h,width:w,height:h};
}

export const wrapDegrees=(value:number)=>value-360*Math.floor((value+180)/360);

// Extremities of the entire right-handed motion, in metres. Include
// cleat studs, the ball at separation and extension, and the bat tip on
// both sides of the arc. Framing the whole path prevents zoom pumping.
const deliveryBounds:V[]=[
  [-.23,.15,18.46],[.15,.04,16.84],[-.61,1.12,18.79],
  [-.22,1.97,18.48],[-.5,1.71,18.41],[.36,.69,16.33],
  [-.44,2.03,16.69],[-.29,1.82,16.37],[.28,.92,16.16],
];
const swingBounds:V[]=[
  [-1.21,.01,-.9],[-.75,0,-.04],[-1.04,2.1,-.76],
  [.14,.56,-.93],[.34,.53,-.17],[.31,.68,.37],[-.11,1.3,.84],
  [-.76,1.7,.84],[-1.35,1.84,.62],[-1.71,1.91,.35],[-1.69,2.13,.06],[-1.58,2.21,-.15],
];

/** The game's fixed lenses never use replay offsets. */
export function plateLens(view:Delivery['view'],hands:Handedness,w:number,h:number,angle:Angle='game',orbit=0,elevation=0) {
  const b=handSign(hands.batter), p=handSign(hands.pitcher);
  const follow=(eye:V,target:V,focal:number)=>{
    const [x,y,z]=sub(eye,target);
    const c=Math.cos(orbit),s=Math.sin(orbit),r=Math.hypot(x,z);
    const dx=(c*x+s*z)/r,dz=(c*z-s*x)/r;
    // Rise over the plate crew when the line of sight crosses their masks.
    const clearance=angle==='batter' ? .369*step(.956,.996,.303*b*dx-.953*dz) : 0;
    const tilt=clamp(elevation,0,Math.PI/3);
    const lift=tilt+clearance*(1-step(0,.62,tilt));
    const span=r*Math.cos(lift)-y*Math.sin(lift);
    const rotated:V=[target[0]+dx*span,target[1]+y*Math.cos(lift)+r*Math.sin(lift),target[2]+dz*span];
    const forward=unit(sub(target,rotated));
    const right=unit(cross(Y,forward)),up=cross(forward,right);
    const arm=angle==='batter'?b:p;
    let top=0,bottom=0,side=0;
    for(const point of angle==='batter'?swingBounds:deliveryBounds){
      const q=sub([point[0]*arm,point[1],point[2]],rotated);
      const depth=dot(q,forward),rise=dot(q,up);
      top=Math.max(top,(rise+.086)/depth);
      bottom=Math.max(bottom,(.086-rise)/depth);
      side=Math.max(side,(Math.abs(dot(q,right))+.086)/depth);
    }
    const lens=Math.min(focal*h,.875*h/(top+bottom),.46*w/side);
    const oy=clamp(.5*h,top*lens+.075*h,.95*h-bottom*lens);
    return camera(w,h,rotated,forward,lens,w/2,oy);
  };
  if(angle==='pitcher') {
    const eye:V=[-6.55*p,1.365,15.88];
    return follow(eye,[0,1.126,17.47],2.56);
  }
  if(angle==='batter') {
    const eye:V=[3.38*b,1.51,4.68];
    return follow(eye,[-.616*b,1.05,-.298],2.619);
  }
  if(view==='box'){
    const offset=.38*b;
    const depth=11.7;
    return camera(w,h,[offset,1.7,-depth],Z,h*.36*depth,w/2+offset*.36*h,h*.3);
  }
  const offset=-3.44*p;
  return camera(w,h,[offset,2.1,70],mul(Z,-1),h*70/3,w/2-offset*h/3,h/15);
}

export function fieldTarget(view:Delivery['view'],point:{x:number;y:number}):V {
  return [view==='box'?point.x:-point.x,point.y,0];
}

/** Both angles use the same release point and gravity. Aiming remains in
 * the user's left/right coordinates in either mode. */
export function incoming3D(view:Delivery['view'],pitch:PitchType,actual:ZonePoint,hand:Hand,ms:number,progress:number):V {
  const p=clamp(progress,0,1.2);
  const [x,y]=fieldTarget(view,plateTarget(actual));
  const curve=breakOffsetAt(pitch,Math.min(1,p)),s=handSign(hand);
  return [RELEASE_3D[0]*s*(1-p)+x*p-curve.x*s,
    RELEASE_3D[1]*(1-p)+y*p+curve.y+4.905*(ms/1000)**2*p*(1-p),
    RELEASE_3D[2]*(1-p)];
}

export function outgoing3D(view:Delivery['view'],play:PlayResult,actual:ZonePoint,t:number):V {
  const [x,y]=fieldTarget(view,plateTarget(actual));
  const f=Math.min(.85,t/Math.max(.001,travelTime(play)));
  const point=travelAt(play,f);
  const ground=ballWorld(point.d,play.sprayAngleDeg);
  const fade=clamp(1-t/.24,0,1);
  return [x*fade+ground.x, Math.max(.0366,point.h+(y-(play.trajectory?.path[0].h??y))*fade),ground.z];
}
