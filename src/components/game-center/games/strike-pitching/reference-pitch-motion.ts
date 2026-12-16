import { clamp } from '../../shared/baseball-physics';
import { homePitcherPose, type PitchPose, type Point } from '../../shared/player-motion';
import { WINDUP_MS } from './pitch-model';

/** Two marked poses are captured in a single delivery, before the actual release. */
export const PHOTO_WINDUP_MS = 760;
export const PHOTO_STRIDE_MS = -245;
export const PHOTO_COCK_MS = -76;
export const PHOTO_PLANT_MS = -145;

const step = (a:number,b:number,t:number) => {
  const x = clamp((t-a)/(b-a),0,1);
  return x*x*(3-2*x);
};
const mix = (a:number,b:number,t:number) => a+(b-a)*t;
const point = (a:Point,b:Point,t:number):Point => [mix(a[0],b[0],t),mix(a[1],b[1],t)];
const add = (p:Point,x:number,y:number):Point => [p[0]+x,p[1]+y];

/** Bound either arm segment throughout the transition, with the elbow choosing
 * the same side of the shoulder-to-wrist line as the photograph. */
function armJoint(shoulder:Point,wrist:Point,hint:Point,max:number):Point {
  const center=point(shoulder,wrist,.5);
  const dx=hint[0]-center[0],dy=hint[1]-center[1];
  const ax=center[0]-shoulder[0],ay=center[1]-shoulder[1];
  const n=dx*dx+dy*dy;
  const dot=Math.abs(dx*ax+dy*ay), room=Math.max(0,max*max-ax*ax-ay*ay);
  const k=n>1e-6 ? Math.min(1,(Math.sqrt(dot*dot+room*n)-dot)/n):0;
  return add(center,dx*k,dy*k);
}

/** The team stays in the existing rear camera. Reproject the references as
 * rear-view landmarks rather than pasting front-view photos into the field.
 * A: wide stride and two-arm separation. B: lead knee takes weight, mitt
 * beside the lead hip, and the throwing hand is above and behind the cap.
 * The hand does not dwell on either key: momentum runs into the release. */
export function referenceRearPitcherPose(ms:number,releaseX:number,releaseY:number,idle:number):PitchPose {
  const p=homePitcherPose(ms<0 ? ms*WINDUP_MS/PHOTO_WINDUP_MS : ms,releaseX,releaseY,idle);
  const a=step(-493,PHOTO_STRIDE_MS,ms)*(1-step(PHOTO_STRIDE_MS,PHOTO_COCK_MS,ms));
  const b=step(PHOTO_STRIDE_MS,PHOTO_COCK_MS,ms)*(1-step(PHOTO_COCK_MS,0,ms));
  const fixed=step(PHOTO_STRIDE_MS,PHOTO_PLANT_MS,ms)*(1-step(526,732,ms));
  const through=step(PHOTO_COCK_MS,0,ms)*(1-step(148,385,ms));
  if(!a && !b && !fixed) return p;
  const da=clamp(ms-PHOTO_STRIDE_MS,-64,92),db=clamp(ms-PHOTO_COCK_MS,-63,37);
  const k=(base:number,A:number,B:number)=>base+(A-base)*a+(B-base)*b;
  const q=(base:Point,A:Point,B:Point):Point=>[k(base[0],A[0],B[0]),k(base[1],A[1],B[1])];

  const hip=q(p.hip,[77+.13*da,290+.03*da],[92+.08*db,292-.04*db]);
  const neck=q(p.neck,[70+.12*da,165+.06*da],[80-.12*db,172+.06*db]);
  const head=q(p.head,[77+.07*da,128+.035*da],[87-.13*db,133+.06*db]);
  const shoulders:[Point,Point]=[
    q(p.shoulders[0],[99+.12*da,184-.045*da],[111-.16*db,185-.19*db]),
    q(p.shoulders[1],[41+.07*da,170+.06*da],[51-.08*db,190+.18*db]),
  ];
  const hand=q(p.hand,[203+.10*da,224-.54*da],[91+.46*db,94-.08*db]);
  // Keep the mitt by the belt through release rather than snapping it
  // back to the chest after the photo's cocked-arm position.
  const g=(base:Point,A:Point,B:Point,R:Point):Point=>{
    const v=q(base,A,B);
    return add(v,(R[0]-base[0])*through,(R[1]-base[1])*through);
  };
  const glove=g(p.glove,[-39+.17*da,209+.14*da],[35+.14*db,294+.07*db],
    add(hip,-49,-7));
  const arm=q(p.elbows[0],[154+.10*da,215-.65*da],[147+.02*db,158+.06*db]);
  const tuck=g(p.elbows[1],[-14+.26*da,163+.47*da],[25+.26*db,246+.18*db],
    add(hip,-65,-38));
  const frontWind=q(p.feet[1],[140+.18*da,411+.40*da],[145,441]);
  const front=point(frontWind,[145,441],fixed);
  const feet:[Point,Point]=[
    q(p.feet[0],[34-.08*da,490],[32+.1*db,482-.14*db]),
    front,
  ];
  const knees:[Point,Point]=[
    q(p.knees[0],[52-.03*da,386+.1*da],[47+.13*db,394-.13*db]),
    q(add(p.knees[1],fixed*13,0),[119+.10*da,367+.2*da],[132+.09*db,349-.14*db]),
  ];
  return {
    ...p,hip,neck,head,shoulders,hand,glove,feet,knees,
    elbows:[armJoint(shoulders[0],hand,arm,74),armJoint(shoulders[1],glove,tuck,69)],
    toes:[k(p.toes[0],.09,.58+.003*db),k(p.toes[1],.16,0)],
    torso:k(p.torso,.88,.90),turn:k(p.turn,.59,.27),headTilt:k(p.headTilt,-.04,.09),
    headYaw:k(p.headYaw??.46,.52,.45),chestYaw:k(p.chestYaw??.75,1.19,.89),
    hipYaw:k(p.hipYaw??.5,.73,.47),
    gloveTilt:k(p.gloveTilt,-.76,1.03)+(1.04-p.gloveTilt)*through,
    armDepth:k(p.armDepth??1,.99,.17)+(.24-(p.armDepth??1))*through,
  };
}
