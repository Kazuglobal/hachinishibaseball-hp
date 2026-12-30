import { curve, elbow, offset, step, type Pair } from './motion-curve';
import type { PitchPose } from './player-motion';
import { WINDUP_MS } from '../games/strike-pitching/pitch-model';

export const DELIVERY_RECOVERY_MS=914;

// Both views share a delivery clock. Longer windups add time to the gather,
// not the acceleration of the forearm. The curve is continuous at release.
const timing=curve(
  [-WINDUP_MS,0,0],[-.52*WINDUP_MS,.44,0],[-.32*WINDUP_MS,.68,0],
  [-.22*WINDUP_MS,.80,0],[-.065*WINDUP_MS,.932,0],[0,1,0],
  [110,1.14,0],[224,1.27,0],[500,1.56,0],[695,1.76,0],[DELIVERY_RECOVERY_MS,1.98,0]);

export function deliveryPhase(ms:number,windupMs=WINDUP_MS) {
  if(ms<=-windupMs) return 0;
  if(ms < -260 && windupMs!==WINDUP_MS) {
    const u=(ms+windupMs)/(windupMs-260);
    const rate=(WINDUP_MS-260)/(windupMs-260);
    // Match the normal clock's unit velocity at the hand separation.
    ms=-WINDUP_MS+(WINDUP_MS-260)*rate*u/(1+(rate-1)*u);
  }
  return timing(ms)[0];
}

// A key records one event seen by two cameras. The box uses centimetres
// around the rubber. The reverse angle projects the stride diagonally onto
// the 480 x 360 mound scene, before the framing transform in PitchScene.
function views(...keys:[phase:number,x:number,y:number,rearX:number,rearY:number][]) {
  return [
    curve(...keys.map(([t,x,y]):[number,number,number]=>[t,x,y])),
    curve(...keys.map(([t,,,x,y]):[number,number,number]=>[t,x,y])),
  ];
}

const pelvis=views(
  [0,-13,-90,52,296],[.14,-15,-89,48,297],[.39,-19,-92,43,286],
  [.49,-18,-92,45,287],[.63,-12,-88,58,294],[.8,-2,-81,78,304],
  [.87,2,-82,88,302],[1,9,-87,104,291],[1.16,16,-85,124,289],
  [1.29,19,-84,132,286],[1.43,20,-85,131,287],[1.61,10,-89,108,294],
  [1.78,-3,-87,77,298],[1.98,-13,-90,52,296]);
const spine=views(
  [0,-14,-149,53,171],[.13,-16,-148,50,173],[.4,-21,-151,40,159],
  [.54,-21,-148,44,162],[.69,-16,-142,53,172],[.8,-10,-139,64,181],
  [.89,-1,-141,65,177],[.97,9,-140,70,180],[1,14,-137,76,187],
  [1.08,22,-129,105,213],[1.19,26,-123,138,231],[1.29,28,-123,154,232],
  [1.42,27,-126,151,220],[1.62,12,-141,103,184],[1.79,-3,-144,75,178],
  [1.98,-14,-149,53,171]);
// Pelvis unwinds first. The lead shoulder stays closed through the stride,
// then the throwing shoulder rotates up and over the front leg.
const rotation=views(
  [0,1.52,1.44,1.52,1.42],[.26,1.53,1.45,1.53,1.43],[.44,1.55,1.49,1.55,1.47],
  [.63,1.52,1.24,1.51,1.21],[.8,1.31,.68,1.33,.65],[.89,.90,.31,.99,.35],
  [.96,.45,.12,.61,.17],[1,.17,.02,.38,.08],[1.12,-.34,-.23,-.14,-.18],
  [1.3,-.75,-.36,-.76,-.36],[1.49,-.45,-.17,-.41,-.12],
  [1.68,.65,.71,.63,.68],[1.98,1.52,1.44,1.52,1.42]);
const slope=curve(
  [0,4,-9],[.44,5,-9],[.7,4,-6],[.8,1,0],[.876,-6,12],[.942,-11,22],
  [1,-10,20],[1.1,1,-1],[1.24,9,-20],[1.41,7,-14],[1.67,2,-5],[1.98,4,-9]);
const gaze=views(
  [0,.12,-.05,.46,.025],[.43,.17,-.08,.51,-.035],[.73,.15,-.06,.45,-.052],
  [.91,.1,-.02,.37,-.026],[1,.06,.055,.32,.012],[1.16,.04,.13,.33,.11],
  [1.33,.08,.105,.43,.14],[1.6,.17,.035,.53,.074],[1.98,.12,-.05,.46,.025]);

// The lift coils across the belt; stride starts with the pelvis, then the
// knee opens and the cleat lands. Its anchor does not follow the rising hip.
const strideKnee=views(
  [0,-5,-46,81,380],[.1,-5,-46,81,380],[.27,-18,-73,114,305],
  [.435,-43,-97,127,260],[.51,-36,-93,129,266],[.61,-12,-80,137,287],
  [.705,18,-62,146,322],[.8,30,-44,153,364],[.855,31,-42,155,368],
  [1.04,24,-49,148,347],[1.29,22,-50,146,344],[1.52,23,-47,145,353],
  [1.74,11,-54,115,338],[1.98,-5,-46,81,380]);
const strideFoot=views(
  [0,-5,-3,72,475],[.1,-5,-3,72,475],[.255,-11,-30,78,396],
  [.43,-25,-57,88,343],[.51,-22,-54,97,347],[.625,-5,-40,119,377],
  [.728,18,-19,139,418],[.8,23,-3,143,441],[1.575,23,-3,143,441],
  [1.755,13,-13,119,425],[1.98,-5,-3,72,475]);
const driveKnee=views(
  [0,-23,-47,44,392],[.38,-23,-49,35,384],[.56,-25,-48,36,389],
  [.72,-27,-45,41,397],[.8,-27,-44,46,396],[.945,-18,-46,57,385],
  [1.08,-10,-43,76,376],[1.26,-2,-46,84,353],[1.42,1,-49,84,342],
  [1.59,-2,-44,96,367],[1.78,-10,-46,79,385],[1.98,-23,-47,44,392]);
const driveFoot=views(
  [0,-24,-3,44,487],[.82,-24,-3,44,487],[.965,-26,-8,45,481],
  [1.028,-28,-12,46,469],[1.13,-33,-25,30,422],[1.255,-37,-53,10,331],
  [1.37,-34,-65,16,285],[1.46,-28,-62,27,307],[1.58,-13,-30,58,412],
  [1.69,-6,-4,93,481],[1.8,-11,-6,80,477],[1.98,-24,-3,44,487]);
const cleatAngles=views(
  [0,.08,.04,0,.06],[.44,.08,.36,0,.55],[.71,.08,.22,0,.22],
  [.8,.08,.015,0,.045],[.95,.61,.015,.26,.045],[1.05,.91,.015,.72,.045],
  [1.26,1.34,.015,1.33,.045],[1.43,1.16,.015,1.19,.045],
  [1.575,.74,.015,.63,.045],[1.7,.12,.08,.12,.1],[1.98,.08,.04,0,.06]);

// Long arc out of the glove, compact layback, then uninterrupted travel
// through the exact ball origin. The hand leads the elbow past the knee.
const fingers=views(
  [0,-34,-128,105,198],[.13,-35,-130,102,193],[.39,-37,-138,99,166],
  [.47,-33,-134,98,176],[.55,-26,-112,114,215],[.615,-36,-94,135,240],
  [.68,-55,-104,164,239],[.744,-66,-125,180,197],[.8,-63,-147,179,151],
  [.857,-58,-155,174,131],[.905,-54,-159,167,122],
  [.944,-46,-166,153,111],[.975,-39,-183,132,91],[.989,-37,-186.3,133,93],
  [1,-35,-185,136,98],[1.027,-28,-171,159,121],[1.061,-12,-143,176,178],
  [1.094,2,-116,151,235],[1.14,18,-86,125,293],[1.215,34,-70,130,327],
  [1.302,38,-68,134,339],[1.43,32,-74,128,315],[1.57,9,-85,110,280],
  [1.72,-12,-96,127,250],[1.84,-32,-105,110,220],[1.98,-34,-128,105,198]);
const throwingElbow=views(
  [0,-14,-105,115,249],[.39,-32,-112,108,219],[.49,-43,-112,97,228],
  [.557,-49,-115,82,237],[.625,-48,-118,101,231],[.68,-45,-123,128,212],
  [.744,-42,-127,132,189],[.8,-43,-129,143,186],[.882,-50,-134,151,178],[.94,-42,-144,147,163],
  [.981,-30,-155,132,147],[1,-24,-157,133,141],[1.031,-25,-147,161,169],
  [1.07,-25,-121,199,226],[1.108,-19,-106,192,271],[1.158,-10,-96,178,291],
  [1.235,5,-88,171,305],[1.32,12,-91,163,301],[1.46,6,-99,153,286],
  [1.6,-19,-112,150,246],[1.755,-23,-125,151,218],
  [1.85,-12,-115,138,222],[1.92,-11,-107,126,246],[1.98,-14,-105,115,249]);
const glovePath=views(
  [0,-32,-129,107,196],[.13,-33,-131,104,191],[.39,-35,-139,101,165],
  [.47,-32,-136,96,171],[.57,-13,-125,55,190],[.68,17,-134,18,188],
  [.76,28,-131,7,197],[.817,32,-125,11,205],[.905,30,-113,29,222],
  [1,25,-112,53,241],[1.14,27,-109,89,256],[1.29,35,-106,110,257],
  [1.45,37,-107,99,249],[1.62,20,-112,82,236],
  [1.79,-9,-120,88,228],[1.98,-32,-129,107,196]);
const gloveElbow=views(
  [0,-7,-107,62,244],[.43,-10,-111,51,211],[.55,0,-105,25,222],
  [.69,9,-108,-14,171],[.8,14,-109,-10,162],[.89,28,-97,-1,206],
  [1,45,-98,23,252],[1.16,53,-91,58,288],[1.33,57,-93,78,287],
  [1.5,52,-102,67,279],[1.68,25,-99,44,259],[1.98,-7,-107,62,244]);

function deliveryCues(t:number, lift:number, plant:number, cock:number, release:number, follow:number, recover:number) {
  const half=(plant+cock)*.5;
  const drive=step(lift,plant,t)*(1-step(release,follow,t));
  const brace=step(plant,release,t)*(1-step(follow,recover,t));
  const layback=step(half,cock,t)*(1-step(cock,release,t));
  const pronation=step(cock,1.132,t)*(1-step(follow,recover,t));
  const gloveClose=1-.79*step(lift,plant,t)+.61*step(plant,release,t)+.18*step(follow,recover,t);
  const trailLoad=1-step(plant,follow,t)+step(follow,recover,t);
  // Fingers start leaving the seams just before release. The palm turns
  // over after the ball is gone, then softens beside the opposite thigh.
  const extendFingers=step(.975,1.032,t)*(1-step(1.06,1.35,t));
  const gather=1-step(.5,.575,t)+step(1.78,1.96,t);
  return {brace,drive,layback,pronation,gloveClose,trailLoad,extendFingers,gather};
}

function delivery(t:number,view:0|1,idle:number,releaseX=136,releaseY=98):PitchPose {
  const rear=view===1;
  if(t>=1.98) t=0;
  const rest=idle*(1-step(.03,.36,t)+step(1.69,1.98,t));
  const breath=rest*(rear?2:1);
  const fold=step(.96,1.26,t)*(1-step(1.36,1.73,t));
  const sway=rest*(rear?2.4:-1);
  const hip=offset(pelvis[view](t),sway*.5,breath*.49);
  const neck=offset(spine[view](t),sway,breath*.95);
  const [turn,hipYaw]=rotation[view](t);
  const chestYaw=turn-.036*rest;
  const [headYaw,headTilt]=gaze[view](t);
  const head=rear ? offset(neck,8+10*fold,-40+12*fold) :
    offset(neck,3+3*step(.54,.93,t)*(1-step(1.35,1.8,t)),-19+5*fold);
  const half=(rear?6:2)+(rear?36:19)*Math.cos(chestYaw);
  const slant=slope(t)[view];
  const shoulders:Pair=rear
    ? [offset(neck,half,16-slant),offset(neck,-half,16+slant)]
    : [offset(neck,-half,8+slant),offset(neck,half,8-slant)];
  // The hands move together while taking the sign. Settle that movement
  // into the leg lift before either hand leaves the glove.
  const hand=offset(fingers[view](t),sway*1.7,breath*2.6);
  const glove=offset(glovePath[view](t),sway*1.7,breath*2.6);
  if(rear) {
    const pin=step(.84,.97,t)*(1-step(1.04,1.16,t));
    hand[0]+=(releaseX-136)*pin;
    hand[1]+=(releaseY-98)*pin;
  }
  const feet:Pair=[driveFoot[view](t),strideFoot[view](t)];
  const toes=cleatAngles[view](t);
  if(rear) {
    // Rotate the back heel about the last stud on the rubber.
    const lock=1-step(.99,1.075,t);
    feet[0][0]+=(44+26*(1-Math.cos(toes[0]))-feet[0][0])*lock;
    feet[0][1]+=(487-26*Math.sin(toes[0])-feet[0][1])*lock;
  }
  const cues=deliveryCues(t,.44,.8,.932,1,1.27,1.8);
  const recovery=step(1.55,1.94,t);
  const hide=step(.79,.925,t)*(1-step(.943,.994,t));
  return {
    hip,neck,head,shoulders,feet,hand,glove,toes,
    knees:[driveKnee[view](t),strideKnee[view](t)],
    elbows:[
      elbow(shoulders[0],hand,throwingElbow[view](t),rear?74:34),
      elbow(shoulders[1],glove,gloveElbow[view](t),rear?69:32),
    ],
    delivery:cues,chestYaw,hipYaw,headYaw:headYaw+.042*rest,headTilt:headTilt+.028*rest,
    torso:rear ? .95-.06*fold : .96-.05*fold,
    turn:rear ? .63*Math.sin(chestYaw)-.11*fold : -.12*Math.sin(chestYaw)+.12*fold,
    gloveTilt:.27+.046*rest-.93*step(.46,.76,t)+1.13*step(.78,1.13,t)-.2*recovery,
    gloveFace:.64+.29*step(.48,.76,t)-.54*step(.78,1.08,t)+.25*recovery,
    leadGround:rear ? 481-36*step(.55,.8,t)+36*step(1.58,1.98,t) : undefined,
    armDepth:rear ? 1-.81*hide-.97*step(1,1.078,t)*(1-step(1.59,1.87,t)) :
      .18+.82*step(.53,.75,t)-.7*hide-.82*step(1.68,1.98,t),
    plant:step(.53,.8,t)*(1-step(1.575,1.92,t)),
  };
}

export function pitcherPose(phase:number,idle=0):PitchPose {
  return delivery(phase,0,idle);
}
export function homePitcherPose(ms:number,releaseX:number,releaseY:number,idle:number):PitchPose {
  return delivery(deliveryPhase(ms),1,idle,releaseX,releaseY);
}
