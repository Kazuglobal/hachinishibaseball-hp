import { clamp, lerp } from './baseball-physics';
import { curve, elbow, offset, step, type Pair, type Point } from './motion-curve';
export type { Point } from './motion-curve';
export { deliveryPhase, homePitcherPose, pitcherPose, DELIVERY_RECOVERY_MS } from './pitcher-motion';
import { SWING_MS } from '../games/strike-pitching/pitch-model';

/** Canvas-space landmarks. [0] is always the trail / throwing side. */
interface Athlete {
  hip: Point; neck: Point; head: Point;
  elbows: Pair; knees: Pair; feet: Pair; shoulders: Pair;
  toes: [number, number];
  /** Rotation of the stride shoe toward its target, locked on landing. */
  plant: number;
  torso: number; turn: number; headTilt: number;
}
export interface BatPose extends Athlete {
  grip: Point; tip: Point; bat: number;
  depth: { shoulder:number; elbows:[number,number]; grip:number; roll:number };
  /** Turn from the mound to the contact point independently of the chest. */
  headYaw: number;
  shutter?: { grip:Point; tip:Point };
  /** Render-only cues for the near, player-controlled batter. */
  detail?: { gaze: number; coil: number; brace: number; headPitch: number };
}

export interface PitchPose extends Athlete {
  hand: Point; glove: Point; gloveTilt: number; armDepth?: number; gloveFace?: number;
  /** Radians in each camera's view. Positive yaw shifts face/nape landmarks right. */
  headYaw?: number; chestYaw?: number; hipYaw?: number;
  leadGround?: number;
  /** Render-only. Cues follow anatomical events, not game result or ball speed. */
  delivery?: {
    brace:number; drive:number; layback:number; pronation:number; gloveClose:number; trailLoad:number;
    extendFingers:number; gather:number;
  };
}

export const FOLLOW_MS = 220;
/** The trailing hand is up the handle, the leading hand sits by the
 * knob. Both rendering and elbow solving use exactly these bat-local anchors.
 * Handedness mirrors the whole rig, not the slot order. */
export function battingGripPoints(grip:Point,angle:number,scale=1) {
  const dx=Math.cos(angle)*scale,dy=Math.sin(angle)*scale;
  return {trail:offset(grip,4.7*dx,4.7*dy),lead:offset(grip,-4.8*dx,-4.8*dy)};
}
export const BARREL = .85;
/** 0 = waiting, 1 = contact, 2 = finish, 3 = back to ready. */
export function swingPhase(ms: number, contactMs: number) {
  if (ms < 0) return clamp(1 + ms / contactMs, 0, 1);
  const recoveryMs = 795 - FOLLOW_MS;
  if (ms >= FOLLOW_MS) return 2 + clamp((ms - FOLLOW_MS) / recoveryMs, 0, 1);
  // Match velocity on both sides of impact. A linear switch from the short
  // attack to the longer follow-through used to brake the barrel on the ball.
  const u = ms / FOLLOW_MS;
  const enter = FOLLOW_MS / contactMs, leave = FOLLOW_MS / recoveryMs;
  return 1 + u + u * (1-u) * ((1-u) * (enter-1) + u * (1-leave));
}

/** Read the pitch, not the windup. A take settles the front foot without
 * rewinding the leg kick. Both cameras cue this from time to plate in ms. */
export function battingLoad(t: number) {
  return clamp((t+635)/490,0,1) + clamp((t-52)/428,0,1);
}

export interface BattingFrame { load:number; swing:number; landing:number }

/** A premature swing may start with the lead foot still high. Use the
 * load at the instant of input to allow a longer step, even in a replay. */
export function battingFrame(plateMs:number,contactMs:number|null,lag:number):BattingFrame {
  const load=battingLoad(plateMs);
  if(contactMs===null) return {load,swing:0,landing:0};
  const gathered=battingLoad(plateMs-contactMs-lag);
  const swing=swingPhase(contactMs,lag);
  const duration=.22+.55*(1-step(.49,.99,gathered));
  return {load,swing,landing:step(0,duration,swing)};
}

// Body coordinates in centimetres. +x goes across the plate, +y down,
// +z towards the mound. Mirror only after solving both arms.
const handlePath=curve(
  [0,4,-136],[.18,4,-136],[.4,8,-130],[.62,17,-115],
  [.82,29,-106],[1,44,-103],[1.18,54,-106],[1.39,53,-118],
  [1.57,35,-134],[1.73,12,-146],[1.91,-17,-151],[2.08,-25,-149],
  [2.25,-19,-144],[2.43,9,-132],[2.61,36,-115],[2.77,25,-123],[3,4,-136]);
const handDepth=curve(
  // Centre of the hands, then the depth component of the handle axis.
  [0,-20,-.29],[.35,-19,-.55],[.66,-10,-.86],[.87,15,-.54],
  [1,31,-.13],[1.19,43,.46],[1.5,51,.7],[1.79,40,.21],
  [2,24,-.74],[2.26,28,-.61],[2.57,13,-.21],[2.8,-18,.08],[3,-20,-.29]);
const barrelPath=curve(
  // Project the barrel vector, not a rotation around a screen-space pivot.
  // On the way in it foreshortens towards the catcher, then extends through
  // the ball and travels around the other side of the hitter.
  [0,-22,-70],[.15,-31,-65],[.30,-42,-50],[.46,-44,-25],
  [.59,-32,8],[.71,-8,26],[.86,25,29],[1,55,27],[1.19,67,4],
  [1.4,53,-26],[1.61,20,-53],[1.77,-17,-55],[1.93,-40,-21],
  [2.12,-43,-4],[2.28,-43,-19],[2.42,-21,-60],[2.56,22,-62],
  [2.69,36,-52],[2.86,10,-66],[3,-22,-70]);

// The trail elbow tucks alongside the ribs. The lead arm lengthens across
// the front of the chest. The two then fold on opposite sides of the head.
// These are bend guides relative to each upper arm's shoulder-hand midpoint.
const trailBend=curve(
  [0,-29,22],[.27,-26,21],[.57,-16,21],[.79,-11,17],[1,-9,18],
  [1.24,-3,15],[1.47,10,10],[1.7,18,-1],[1.96,15,0],[2.29,9,16],
  [2.42,4,23],[2.59,-3,25],[2.73,-12,22],[2.91,-25,27],[3,-29,22]);
const leadBend=curve(
  [0,19,27],[.27,20,24],[.56,17,11],[.79,15,-2],[1,1,-4],
  [1.28,-2,-3],[1.54,-9,10],[1.78,-16,14],[2,-20,7],[2.32,-18,12],
  [2.51,-9,10],[2.59,1,-8],[2.69,21,-2],[2.78,23,13],[3,19,27]);

/** Orthogonal projection of the elbow onto the plane between two equal
 * links. Use a depth-weighted correction to preserve the silhouette when
 * the arm points into the camera. In a tight fold the drawing guide takes
 * over continuously, avoiding an unstable rotation about a zero-length axis. */
function bentArm(shoulder:Point,z0:number,hand:Point,z1:number,bend:Point) {
  const dx=hand[0]-shoulder[0],dy=hand[1]-shoulder[1];
  const arm=31.9, span2=dx*dx+dy*dy;
  const room=Math.sqrt(Math.max(1,4*arm*arm-span2-64));
  const dz=room*Math.tanh((z1-z0)/room);
  const along=(dx*bend[0]+dy*bend[1])/(span2+4*dz*dz+180);
  const x=bend[0]-dx*along,y=bend[1]-dy*along,z=-4*dz*along;
  const radius=Math.sqrt(Math.max(.5,arm*arm-(span2+dz*dz)*.25));
  const fold=1/Math.pow(1+((x*x+y*y+z*z)/(radius*radius))**3,1/6);
  const hint=offset(shoulder,dx*.5+x*fold,dy*.5+y*fold);
  return {elbow:elbow(shoulder,hand,hint,arm),depth:z0+dz*.5+z*fold};
}

/** One right-handed swing. The two cameras share the torso, arm
 * poles and bat axis. The close view adds facial and uniform detail. */
export function batterPose(load:number, swing:number, aimX:number, aimHeight:number, idle=0, homeView=false, landing=step(0,.22,swing)):BatPose {
  const s=clamp(swing,0,3);
  const take=step(1,2,load);
  const gathered=(1-take)*step(.03,.9,load);
  const prep=gathered*(1-step(.02,.56,s));
  const lift=(step(.08,.55,load)*(1-step(.55,.98,load)) + landing*(1-step(.13,.45,load)))*(1-landing);
  const returnStep=step(2.36,2.94,s);
  const reset=s===0 ? take : returnStep;
  const settle=reset===1 ? 0 : Math.sin(Math.PI*reset);
  const plant=lerp((1-take)*step(.51,1,load),1,landing)*(1-returnStep);
  const hips=step(.16,.82,s)*(1-step(2.32,2.96,s));
  const chest=step(.32,1.21,s)*(1-step(2.26,2.91,s));
  const extend=step(.81,1.46,s)*(1-step(2.18,2.80,s));
  const wrap=step(1.34,1.97,s)*(1-step(2.18,2.71,s));
  const brace=step(.26,.8,s)*(1-step(2.16,2.75,s));
  const breath=idle*(1-step(0,.42,s)+step(2.56,3,s));
  const waggle=breath*(1-.68*prep);
  const low=clamp((81-aimHeight)/50,-.99,1);
  const reach=clamp((aimX-85)/46,-1,1);
  const target=step(.08,.99,s)*(1-step(1.14,1.94,s));
  const down=target*low, out=target*reach;
  const chase=step(50,8,aimHeight)*target;
  const wide=step(114,147,aimX)*target;
  const crowd=step(47,7,aimX)*step(.01,.93,s)*(1-step(1.03,1.59,s));
  const pivot=1.03*step(.2,1.39,s)*(1-step(2.31,2.91,s));
  const heel=.42*lift+.13*settle;
  const feet:Pair=[
    [-17-15*Math.cos(pivot),-3-15*Math.sin(pivot)],
    [14-9*lift+14*plant,-9-15*Math.sin(heel)-10*lift-2*plant-6*settle],
  ];
  const hip:Point=[-10-5*prep-2*lift+7*hips+2*extend+6*out+2*brace+6*wide-15*crowd+.85*waggle,
    -82+2*lift+2*prep+3*hips-4*extend-2*wrap+8*down+.8*breath-4*brace+9*chase];
  const knees:Pair=[
    [-12-4*prep+12*hips+2*extend+4*out+3*wide,-43+6*hips+5*down-2*wrap+7*chase],
    [17-12*lift-3*prep+12*plant-4*chest-6*settle-1.3*brace+5*wide,-49-18*lift+3*down-6*settle-4*brace+5*chase],
  ];
  const lean=16+4*prep+2*lift+2*chest-12*wrap+10*out+9*down+5*wide+5*chase-14*crowd;
  const neck=offset(hip,lean,-Math.sqrt(55*55-lean*lean)+.5*breath);
  const read=step(.62,1,load)*(1-step(1.05,1.7,load))*(1-step(.45,1.25,s));
  const track=step(.19,.84,s)*(1-step(1.19,1.61,s));
  const sight=track+(1-track)*.35*read;
  const head=offset(neck,5+prep-5*hips+2*wrap-3*out-2*sight,-17-hips+2*extend+down+1.4*sight);
  const shoulderAngle=.95+.08*gathered*(1-step(.32,.76,s))+.87*chest+.72*extend+.034*waggle;
  const tilt=3-13*chest+7*wrap-2*down;
  const span=Math.sqrt(19*19-tilt*tilt);
  const width=span*Math.cos(shoulderAngle), depth=span*Math.sin(shoulderAngle);
  const shoulders:Pair=[offset(neck,-width,8-tilt),offset(neck,width,8+tilt)];

  // Compute the contact vector first. Its sweet spot must pass the target,
  // even on a high inside pitch or an assisted reach outside the zone.
  const dx=Math.max(21,aimX-(44+16*reach)),dy=103-aimHeight-23*low;
  const factor=Math.min(1,68/Math.hypot(dx,dy));
  const gx=aimX-dx*factor, gy=-aimHeight-dy*factor;
  function batAt(t:number) {
    const guide=step(.19,1,t)*(1-step(1,1.68,t));
    const grip=offset(handlePath(t),(gx-44)*guide-2*prep+waggle*1.46,(gy+103)*guide-3*prep+breath*1.75);
    const [bx,by]=barrelPath(t);
    const vx=bx+12*prep+7*waggle, vy=by-2*prep-1.8*waggle;
    const slope=step(.64,1,t)*(1-step(1,1.49,t));
    const bat=Math.atan2(vy,vx)+(Math.atan2(dy,dx)-Math.atan2(27,55))*slope;
    const length=lerp(Math.hypot(vx,vy),Math.min(68,Math.hypot(dx,dy))/BARREL,
      step(.62,1,t)*(1-step(1,1.42,t)));
    return {grip,bat,tip:offset(grip,length*Math.cos(bat),length*Math.sin(bat))};
  }
  const {grip,bat,tip}=batAt(s);
  // A short exposure on the fast-moving wood only. Re-sample the same
  // swing so scrubbing a replay never leaves a trail from another frame.
  const shutter=s>.12 && s<1.69 ? batAt(s-.078*(1-step(1.05,1.69,s))) : undefined;
  const hands=battingGripPoints(grip,bat);
  const [z,axis]=handDepth(s);
  const roll=step(1.07,1.96,s)*(1-step(2.13,2.76,s));
  // Keep the throwing-side elbow tucked on a ball at the hands. The
  // opposite elbow rises with the pitch and clears the top of the handle.
  const tuck=6*chase*(1-step(1.06,1.4,s))+25*crowd*(1-step(.35,.6,s));
  const trail=bentArm(shoulders[0],-depth,hands.trail,z+4.7*axis,offset(trailBend(s),-tuck,0));
  const high=step(99,149,aimHeight)*step(.34,.7,s)*(1-step(.78,1.15,s));
  const lead=bentArm(shoulders[1],depth,hands.lead,z-4.8*axis,offset(leadBend(s),0,-high*16));
  return {
    hip,neck,head,shoulders,knees,feet,plant,grip,tip,bat,shutter,elbows:[trail.elbow,lead.elbow],
    torso:.76+.17*Math.cos(shoulderAngle)**2,turn:.19+.09*hips+.45*chest+.21*extend+.035*prep,
    headTilt:.045-.05*prep+.16*down+.22*sight+.06*chest-.29*wrap,toes:[pivot,heel],
    headYaw:.29+.37*sight+.1*out-.19*wrap-.045*waggle,
    depth:{shoulder:depth,elbows:[trail.depth,lead.depth],grip:z,roll},
    ...(homeView ? {detail:{gaze:.55+.14*prep-.39*sight+.34*wrap,
      coil:prep+hips-chest,brace,headPitch:.12*down+.06*prep-.12*wrap}} : {}),
  };
}

/** Player-controlled home-run view; shares the exact contact path and time. */
export function homerunBatterPose(load:number, swing:number, aimX:number, aimHeight:number, idle=0, landing?:number) {
  return batterPose(load,swing,aimX,aimHeight,idle,true,landing);
}

/** Pitcher's view. The ball crossing and the swing use the same time origin. */
export function awayBatterPose(t:number, tx:number, ty:number, swing:boolean, missed:boolean, idle:number): BatPose {
  const x = 328, y = 278, s = 1.14;
  const frame=battingFrame(t,swing?t:null,SWING_MS);
  const p=batterPose(frame.load,frame.swing,(x-tx)/s,(y-ty)/s,idle,false,frame.landing);
  // Result is known only after contact. Never warp the bat on that frame.
  const miss = swing && missed ? step(0,142,t)*(1-step(210,560,t)) : 0;
  const project = ([a,b]:Point):Point => [x-a*s, y+b*s];
  const upper = (pt:Point):Point => offset(project(pt),-5*miss,7*miss);
  // Reverse the depth of the two batter's-box footprints as well as
  // their horizontal coordinates. The lead foot is closer to the mound.
  const legs=(pair:Pair,amount:number):Pair=>[
    offset(project(pair[0]),0,-6*s*amount),offset(project(pair[1]),0,8*s*amount),
  ];
  return {
    hip: project(p.hip), neck: upper(p.neck), head: upper(p.head),
    headTilt: -p.headTilt-.1*miss, headYaw:p.headYaw+.08*miss,
    elbows: [upper(p.elbows[0]),upper(p.elbows[1])], shoulders: [upper(p.shoulders[0]),upper(p.shoulders[1])],
    feet:legs(p.feet,1), knees:legs(p.knees,.48),
    toes:[-p.toes[0],-p.toes[1]], plant:p.plant, turn:p.turn, torso:p.torso, grip:upper(p.grip), tip:upper(p.tip),
    bat: Math.atan2(Math.sin(p.bat),-Math.cos(p.bat)), depth:p.depth,
    shutter:p.shutter && {grip:upper(p.shutter.grip),tip:upper(p.shutter.tip)},
  };
}
