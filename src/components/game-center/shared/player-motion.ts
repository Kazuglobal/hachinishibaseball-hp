import { clamp, lerp } from './baseball-physics';
import { SWING_MS, WINDUP_MS } from '../games/strike-pitching/pitch-model';

/** Canvas-space landmarks. [0] is always the trail / throwing side. */
export type Point = [number, number];
type Pair = [Point, Point];
interface Athlete {
  hip: Point; neck: Point; head: Point;
  elbows: Pair; knees: Pair; feet: Pair; shoulders: Pair;
  toes: [number, number];
  torso: number; turn: number; headTilt: number;
}
export interface BatPose extends Athlete {
  grip: Point; tip: Point; bat: number;
  /** Render-only cues for the near, player-controlled batter. */
  detail?: { gaze: number; coil: number; brace: number; headPitch: number };
}

export interface PitchPose extends Athlete {
  hand: Point; glove: Point; gloveTilt: number; armDepth?: number; gloveDepth?: number; gloveFace?: number;
  /** Radians in each camera's view. Positive yaw shifts face/nape landmarks right. */
  headYaw?: number; chestYaw?: number; hipYaw?: number;
  leadGround?: number;
  /** Render-only. Cues follow anatomical events, not game result or ball speed. */
  delivery?: { brace: number; drive: number; layback: number; pronation: number; gloveClose: number; trailLoad: number };

}

const step = (a: number, b: number, t: number) => {
  const u = clamp((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const offset = ([x,y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];
const blend = (a: Point, b: Point, t: number): Point => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** Nonuniform cubic pose track. No stops between keys, no overshoot at a planted foot. */
type Key = [time: number, x: number, y: number];
function track(t: number, ...keys: Key[]): Point {
  const last = keys.length - 1;
  if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
  if (t >= keys[last][0]) return [keys[last][1], keys[last][2]];
  let k = 0;
  while (k < last - 1 && t > keys[k+1][0]) ++k;
  const a = keys[k], b = keys[k+1], span = b[0] - a[0];
  const f = (t - a[0]) / span, smooth = f * f * (3 - 2*f);
  function tangent(i: number, d: number) {
    if (i === 0 || i === last) return 0;
    const [p,q,r] = [keys[i-1], keys[i], keys[i+1]];
    const l = (q[d] - p[d]) / (q[0] - p[0]);
    const h = (r[d] - q[d]) / (r[0] - q[0]);
    return l * h <= 0 ? 0 : 2*l*h / (l+h);
  }
  const value = (d: number) => lerp(a[d], b[d], smooth) +
    span * f * (1-f) * ((1-f)*tangent(k,d) - f*tangent(k+1,d));
  return [value(1), value(2)];
}

/** Allow foreshortening, but not an elbow floating beyond either arm segment. */
function elbow(shoulder: Point, hand: Point, hint: Point, radius: number): Point {
  const center = blend(shoulder, hand, .5);
  const dx = hint[0]-center[0], dy = hint[1]-center[1];
  const ax = center[0]-shoulder[0], ay = center[1]-shoulder[1];
  const dot = Math.abs(dx*ax + dy*ay), length2 = dx*dx + dy*dy;
  const room = Math.max(0, radius*radius - ax*ax - ay*ay);
  const f = length2 < .0001 ? 0 : Math.min(1, (Math.sqrt(dot*dot + room*length2) - dot) / length2);
  return offset(center, dx*f, dy*f);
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

/** Catcher's projection of a right-handed swing. X is *across* the plate:
 * the stride goes mostly into depth. Distances are in centimetres. */
export function batterPose(load: number, swing: number, aimX: number, aimHeight: number, idle = 0, homeView = false): BatPose {
  const s = swing;
  const take = step(1,2,load);
  const prep = (1-take)*step(.05,.83,load)*(1-step(0,.59,s));
  const gather = step(.09,.59,load)*(1-step(.59,.98,load))*(1-step(0,homeView ? .19 : .3,s));
  const landing = step(0,homeView ? .22 : .28,s);
  const plant = (1-take)*step(.55,1,load)*(1-landing)+landing*(1-step(2.42,2.94,s));
  // The visual-only home rig moves the pelvis after the front foot accepts
  // weight, with the upper trunk and barrel following on separate curves.
  const hips = step(homeView ? .24 : .015,.69,s)*(1-step(2.34,2.96,s));
  const chest = step(homeView ? .36 : .24,1.12,s)*(1-step(2.24,2.91,s));
  const extend = step(.82,1.37,s)*(1-step(2.13,2.8,s));
  const wrap = step(1.32,1.92,s)*(1-step(2.26,2.8,s));
  const breath = idle*(1-step(0,.34,s)+step(2.58,3,s));
  const low = clamp((81-aimHeight)/50,-.8,1), reach = clamp((aimX-85)/46,-1,1);
  const zone = step(.13,.97,s)*(1-step(1.12,1.83,s));
  const down = low*zone, out = reach*zone;
  // The knee folds toward the back hip, then the toe lands away from the
  // camera. The back heel turns around one contact point on the dirt.
  const pivot = .95*step(.18,1.37,s)*(1-step(2.28,2.87,s));
  const reset = s>0 ? step(2.42,2.94,s) : take;
  const lift = reset===1 ? 0 : Math.sin(Math.PI*reset);
  const heel = .48*gather+.18*lift;
  const brace = homeView ? step(.26,.77,s)*(1-step(2.09,2.75,s)) : 0;
  const hinge = homeView ? .8*prep+1.2*gather : 0;
  const feet: Pair = [
    [-17-15*Math.cos(pivot),-3-15*Math.sin(pivot)],
    [13-8*gather+15*plant,-9-15*Math.sin(heel)-11*gather-2*plant-6*lift],
  ];
  const hip: Point = [-10-5*prep-2*gather+7*hips+2*extend+4*out+2.5*brace,
    -79-2*prep+1.5*gather+2*hips-5*extend-2*wrap+9*down+.8*breath+hinge-3.1*brace];
  const knees: Pair = [
    [-11-3*prep+10*hips+2*extend+3*out,-42+5*hips+5*down-2*wrap],
    [17-10*gather-4*prep+12*plant-4*chest-6*lift-1.3*brace,-49-18*gather+2*down-6*lift-3*brace],
  ];
  // Keep the eyes level while coiling. The back shoulder then drops below
  // the lead shoulder, passing it rather than sliding across a static torso.
  const lean = 17+3*prep+2*gather+2*chest-12*wrap+8*out+8*down;
  const neck = offset(hip,lean,-Math.sqrt(55*55-lean*lean)+.5*breath);
  // The eyes do not rotate rigidly with the rib cage. Cancel a portion of
  // the forward/vertical torso travel around contact, then release the gaze.
  const sight = homeView ? step(.37,.90,s)*(1-step(1.15,1.54,s)) : 0;
  const head = offset(neck,5+prep-4*hips+2*wrap-2*out-1.2*sight,
    -17-hips+2*extend+down+1.4*sight);
  const width = 14-20*chest-11*wrap+5*Math.max(0,out)+3*Math.max(0,down);
  const tilt = 4+2*prep-14*chest+7*wrap-2*down;
  const shoulders: Pair = [offset(neck,-width,9-tilt),offset(neck,width,9+tilt)];
  // Two hands beside the back ear, knob down the inside track, then
  // extension *after* the ball. Constrain the 85% mark to the actual aim.
  const dx = Math.max(19,aimX-(48+19*reach)), dy = -aimHeight+103-24*low;
  const factor = Math.min(1,68/Math.hypot(dx,dy));
  const gx = aimX-dx*factor, gy = -aimHeight-dy*factor;
  const grip = homeView
    ? track(s,
      // Quiet hands at the back ear, then a short path below the chest.
      // Bringing the grip in front of the face early gave the old pose a
      // boxing stance; pulling it behind the lead shoulder finishes the turn.
      [0,5-10*prep,-131-5*prep+breath*1.25], [.2,5,-135], [.43,11,-125+3*low],
      [.68,lerp(16,gx,.34),lerp(-115,gy,.49)], [.88,gx*.78+2,gy+1.5],
      [1,gx,gy], [1.24,62+11*reach,-109+17*low], [1.46,53+8*reach,-137+7*low],
      [1.70,35,-139], [1.91,19,-137], [2.18,8,-137], [2.47,12,-122],
      [2.74,19,-119], [3,5,-131+breath*1.25])
    : track(s,
      [0,27-10*prep,-136-6*prep+breath*1.6], [.2,17,-140], [.43,19,-128+3*low],
      [.68,lerp(17,gx,.35),lerp(-118,gy,.53)], [.88,gx*.78+2,gy+1.5],
      [1,gx,gy], [1.24,61+12*reach,-109+17*low], [1.46,57+8*reach,-133+7*low],
      [1.72,45,-143], [1.97,25,-138], [2.18,17,-141], [2.47,14,-128],
      [2.74,33,-119], [3,27,-136+breath*1.6]);
  // Separate angular travel from foreshortening. A lagging barrel sweeps
  // below the hands, rises through the plate and rolls over the lead shoulder.
  const tiltAtPlate = Math.atan2(dy,dx), radius = Math.hypot(dx,dy)*factor/BARREL;
  const circle = Math.PI*2, ready = (homeView ? -1.95 : -2.14)+.31*prep+.08*breath;
  const [angle,length] = track(s,
    [0,ready,77+2*prep], [.24,-1.89,77], [.48,-2.44+.11*low,72],
    [.63,-3.36+.2*tiltAtPlate,48], [.78,-4.88+.58*tiltAtPlate,24+radius*.21],
    [1,tiltAtPlate-circle,radius], [1.21,.64*tiltAtPlate-.31-circle,57+11*reach],
    [1.47,-.94+.21*tiltAtPlate-circle,47], [1.73,(homeView ? -2.63 : -2.32)-circle,51],
    [1.99,(homeView ? -3.45 : -3.32)-circle,74], [2.21,-3.66-circle,71],
    [2.53,-3.33-circle,61], [2.76,-2.49-circle,66], [3,ready-circle,77]);
  const bat = s === 3 ? ready : angle;
  const onHandle = (d:number) => offset(grip,d*Math.cos(bat),d*Math.sin(bat));
  const tip = onHandle(length);
  const hands = battingGripPoints(grip,bat);
  // Keep the lead arm long through contact. Slot the rear elbow to the ribs
  // before extension, then fold both arms only as the barrel wraps behind.
  const back = track(s,[0,4-6*prep,-110-3*prep],[.36,1,-108],[.71,12,-94+8*low],
    [1,26+13*reach,-91+17*low],[1.31,45+10*reach,-101+13*low],
    [1.62,54,-128],[1.91,46,-130],[2.18,39,-125],[2.52,26,-107],[3,4,-110]);
  const front = track(s,[0,41-6*prep,-113-3*prep],[.48,42,-114],[.76,43+9*reach,-111+14*low],
    [1,gx*.59-2,gy*.54-63+6*low],[1.28,27+11*reach,-120+12*low],
    [1.63,12,-116],[1.93,-7,-123],[2.19,-11,-116],[2.63,29,-104],[3,41,-113]);
  return { hip,neck,head,shoulders,knees,feet,grip,tip,bat,
    elbows:[elbow(shoulders[0],hands.trail,back,31),elbow(shoulders[1],hands.lead,front,32)],
    torso: .95-.2*chest+.19*extend, turn: .22*hips+.58*chest+.2*extend-.16*prep,
    headTilt: .11-.04*prep+.21*down+.17*chest-.38*wrap-(homeView ? .11*chest+.07*wrap : 0),
    toes:[pivot,heel],
    ...(homeView ? {detail:{gaze:.24+.24*prep+.19*sight-.17*wrap,
      coil:prep+hips-chest, brace, headPitch:.12*down+.06*prep-.12*wrap}} : {}),
  };
}

/** Player-controlled home-run view; shares the exact contact path and time. */
export function homerunBatterPose(load:number, swing:number, aimX:number, aimHeight:number, idle=0) {
  return batterPose(load,swing,aimX,aimHeight,idle,true);
}

/** Pitcher's view. The ball crossing and the swing use the same time origin. */
export function awayBatterPose(t:number, tx:number, ty:number, swing:boolean, missed:boolean, idle:number): BatPose {
  const x = 328, y = 278, s = 1.14;
  const load = battingLoad(t);
  const phase = swing ? swingPhase(t,SWING_MS) : 0;
  const p = batterPose(load,phase,(x-tx)/s,(y-ty)/s,idle);
  // Result is known only after contact. Never warp the bat on that frame.
  const miss = swing && missed ? step(0,142,t)*(1-step(210,560,t)) : 0;
  const project = ([a,b]:Point):Point => [x-a*s, y+b*s];
  const upper = (pt:Point):Point => offset(project(pt),-5*miss,7*miss);
  return {
    hip: project(p.hip), neck: upper(p.neck), head: upper(p.head), headTilt: -p.headTilt-.1*miss,
    elbows: [upper(p.elbows[0]),upper(p.elbows[1])], shoulders: [upper(p.shoulders[0]),upper(p.shoulders[1])],
    feet:[project(p.feet[0]), project(p.feet[1])], knees:[project(p.knees[0]),project(p.knees[1])],
    toes:[-p.toes[0],-p.toes[1]], turn:p.turn, torso:p.torso, grip:upper(p.grip), tip:upper(p.tip),
    bat: Math.atan2(Math.sin(p.bat),-Math.cos(p.bat)),
  };
}

/** Front and rear camera poses keep a common rhythm, but distinct gaze
 * curves. Yaw is true foreshortening, not a blend between a side sprite
 * and a front sprite; the eye line stays on the target as the shirt turns. */
type YawKey = [t: number, chest: number, head: number];
function pitchYaws(t:number,...keys:YawKey[]) {
  const [chestYaw,headYaw] = track(t,...keys);
  return { chestYaw,headYaw };
}

/** Five authored events on each camera clock. Motion from the grounded
 * leg reaches the torso before layback and palm turnover. Nothing here
 * changes the simulation or depends on the result of a pitch. */
function deliveryCues(t:number, lift:number, plant:number, cock:number, release:number, follow:number, recover:number) {
  const half=(plant+cock)*.5;
  const drive=step(lift,plant,t)*(1-step(release,follow,t));
  const brace=step(plant,release,t)*(1-step(follow,recover,t));
  const layback=step(half,cock,t)*(1-step(cock,release,t));
  const pronation=step(cock,follow,t)*(1-step(follow,recover,t));
  const gloveClose=1-.79*step(lift,plant,t)+.61*step(plant,release,t)+.18*step(follow,recover,t);
  const trailLoad=1-step(plant,follow,t)+step(follow,recover,t);
  return {brace,drive,layback,pronation,gloveClose,trailLoad};
}

/** Viewed from home. One continuous delivery in the existing release
 * clock: gather → stride/plant → load the arm → throw → decelerate.
 * These are screen projections, not measured joint angles. */
export function pitcherPose(t:number, idle=0):PitchPose {
  if(t>=1.98) return pitcherPose(0,idle);
  const delivery=deliveryCues(t,.44,.80,.932,1,1.27,1.80);
  const breath=idle*(1-step(.04,.32,t)+step(1.72,1.98,t));
  const yaw=pitchYaws(t,[0,1.53,.11],[.15,1.53,.11],[.40,1.52,.16],[.66,1.49,.18],
    [.80,1.32,.15],[.865,1.01,.12],[.94,.53,.10],[1,.17,.08],[1.20,-.31,.10],
    [1.42,-.46,.13],[1.70,.78,.18],[1.98,1.53,.11]);
  // Pelvis starts opening on the stride; shoulders lag until the lead cleat is down.
  const hipYaw=track(t,[0,1.45,0],[.42,1.44,0],[.64,1.15,0],[.80,.67,0],
    [.91,.25,0],[1,.02,0],[1.22,-.25,0],[1.55,.05,0],[1.98,1.45,0])[0];
  const hip=track(t,[0,-13,-90+breath*.5],[.37,-17,-91],[.52,-15,-92],
    [.67,-9,-87],[.8,1,-82],[.92,7,-86],[1,12,-89],
    [1.21,22,-87],[1.43,25,-87],[1.65,6,-88],[1.98,-13,-90+breath*.5]);
  const neck=track(t,[0,-14,-149+breath*.75],[.42,-18,-149],[.59,-17,-145],
    [.8,-4,-139],[.89,3,-140],[1,13,-135],[1.12,25,-129],
    [1.30,32,-126],[1.42,33,-127],[1.65,10,-135],[1.98,-14,-149+breath*.75]);
  const head=offset(neck,track(t,[0,3,0],[.57,4,0],[.91,7,0],[1.10,8,0],[1.55,5,0],[1.98,3,0])[0],
    -20+4*step(1,1.27,t)*(1-step(1.40,1.71,t)));
  const half=3+25*Math.cos(yaw.chestYaw);
  // Trail shoulder is down in the set. Once the lead foot braces, upper
  // trunk tilt lifts it while the wrist is still laid back.
  const slant=track(t,[0,5,0],[.46,5,0],[.72,3,0],[.80,2,0],[.916,-10,0],
    [1,-8,0],[1.24,8,0],[1.44,5,0],[1.98,5,0])[0];
  const shoulders:Pair=[offset(neck,-half,10+slant),offset(neck,half,10-slant)];
  const feet:Pair=[
    track(t,[0,-24,-3],[.82,-24,-3],[1.02,-28,-10],[1.16,-27,-24],
      [1.36,-10,-46],[1.51,-4,-48],[1.66,2,-24],[1.79,-4,-1],[1.98,-24,-3]),
    track(t,[0,-7,0],[.11,-7,0],[.28,-7,-39],[.43,-1,-53],[.51,10,-51],
      [.64,27,-36],[.741,35,-15],[.80,35,-2],[1.57,35,-2],[1.75,17,-10],[1.98,-7,0]),
  ];
  const knees:Pair=[
    track(t,[0,-23,-48],[.43,-23,-50],[.62,-29,-47],[.80,-35,-47],[.93,-25,-44],
      [1.07,-18,-43],[1.24,-14,-52],[1.42,-11,-55],[1.60,-5,-47],[1.98,-23,-48]),
    track(t,[0,-7,-46],[.29,0,-74],[.43,9,-91],[.53,15,-79],[.66,33,-61],
      [.80,45,-42],[.92,40,-44],[1.04,37,-49],[1.32,37,-50],[1.56,32,-47],
      [1.77,17,-54],[1.98,-7,-46]),
  ];
  // Elbow rises ahead of the wrist. Hand is behind the shoulder before it
  // accelerates forward and continues across the lead thigh after release.
  const hand=track(t,[0,-31,-127+breath],[.13,-31,-127+breath],[.40,-30,-136],[.49,-28,-134],
    [.57,-17,-108],[.67,-42,-102],[.76,-58,-113],[.80,-60,-123],[.84,-55,-144],
    [.901,-47,-152],[.932,-43,-160],[.965,-40,-172],[.988,-37,-185.6],[1,-35,-185],
    [1.045,-23,-173],[1.095,-9,-149],[1.16,12,-117],[1.24,28,-97],
    [1.36,38,-77],[1.49,32,-84],[1.69,8,-112],[1.98,-31,-127+breath]);
  const arm=track(t,[0,-20,-105],[.43,-16,-109],[.49,-30,-111],[.535,-40,-116],[.57,-37,-124],[.63,-42,-125],[.70,-41,-135],
    [.80,-43,-137],[.844,-46,-127],[.89,-54,-137],[.938,-54,-143],[1,-41,-154],
    [1.06,-34,-157],[1.14,-15,-133],[1.24,-7,-88],[1.39,13,-89],
    [1.56,9,-97],[1.98,-20,-105]);
  const glove=track(t,[0,-29,-128+breath],[.13,-29,-128+breath],[.42,-28,-136],[.52,1,-133],[.66,35,-128],
    [.72,44,-126],[.80,39,-111],[.89,36,-107],[.94,36,-109],[1,36,-108],[1.17,38,-106],
    [1.39,44,-105],[1.63,23,-112],[1.98,-29,-128+breath]);
  const tuck=track(t,[0,-9,-109],[.46,-3,-110],[.59,20,-111],[.67,23,-125],[.75,28,-136],
    [.82,31,-132],[.90,40,-130],[.943,49,-129],[1.02,54,-120],[1.08,55,-121],[1.34,62,-115],
    [1.48,49,-107],[1.61,35,-101],[1.98,-9,-109]);
  return {hip,neck,head,knees,feet,shoulders,hand,glove,
    elbows:[elbow(shoulders[0],hand,arm,34),elbow(shoulders[1],glove,tuck,32)],
    toes:[track(t,[0,.08,0],[.78,.08,0],[.96,.68,0],[1.08,.62,0],[1.36,-.92,0],
        [1.52,-.78,0],[1.78,-.07,0],[1.98,.08,0])[0],
      track(t,[0,.07,0],[.44,-.24,0],[.69,-.09,0],[.8,.10,0],[1.57,.10,0],[1.98,.07,0])[0]],
    torso:.97, turn:-.13*step(.12,.42,t)+.13*step(.56,.8,t)+.21*step(1,1.3,t)*(1-step(1.52,1.98,t)),
    headTilt:track(t,[0,-.06,0],[.45,-.08,0],[.8,-.045,0],[1,.045,0],[1.30,.12,0],[1.98,-.06,0])[0],
    gloveTilt:.31-.87*step(.53,.77,t)+1.05*step(.81,1.12,t)-.18*step(1.5,1.98,t),
    armDepth:1-.79*step(.79,.91,t)*(1-step(.939,.998,t)),
    gloveDepth:1-.64*step(1.04,1.23,t)*(1-step(1.52,1.83,t)),
    gloveFace:.68+.23*step(.52,.74,t)-.41*step(.79,1.09,t)+.18*step(1.43,1.98,t),
    delivery,...yaw,hipYaw};
}

/** Rear three-quarter projection. All joints use one clock; no second set of
 * still poses blended over the delivery. Zero is always the live ball origin. */
export function homePitcherPose(t:number, releaseX:number, releaseY:number, idle:number):PitchPose {
  const w=WINDUP_MS;
  if(t>=914) return homePitcherPose(-w,releaseX,releaseY,idle);
  const delivery=deliveryCues(t,-.52*w,-.22*w,-.065*w,0,224,700);
  const rest=idle*(1-step(-w,-.56*w,t)+step(704,914,t));
  const folded=step(0,210,t)*(1-step(345,716,t));
  const yaw=pitchYaws(t,[-w,1.53,.43],[-.82*w,1.53,.46],[-.62*w,1.52,.48],[-.34*w,1.50,.45],
    [-.22*w,1.34,.40],[-.15*w,1.08,.385],[-.07*w,.75,.36],[0,.46,.35],[35,.25,.36],
    [125,-.16,.37],[276,-.39,.45],[525,.29,.46],[914,1.53,.43]);
  const hipYaw=track(t,[-w,1.41,0],[-.59*w,1.41,0],[-.36*w,1.12,0],
    [-.22*w,.62,0],[-.10*w,.31,0],[0,.12,0],[200,-.26,0],[590,.43,0],[914,1.41,0])[0];
  const hip=track(t,[-w,52,296+rest],[-.60*w,43,286],[-.44*w,47,288],
    [-.22*w,76,303],[-.10*w,93,296],[0,101,290],[175,128,291],
    [292,135,288],[470,111,288],[700,70,292],[914,52,296+rest]);
  const neck=track(t,[-w,51,171+2*rest],[-.62*w,42,160],[-.43*w,47,162],
    [-.22*w,71,176],[-.10*w,77,173],[0,91,182],[78,113,209],
    [175,146,232],[285,153,231],[437,126,199],[639,71,173],[914,51,171+2*rest]);
  const head=offset(neck,7+9*folded,-39+9*folded);
  const half=7+31*Math.cos(yaw.chestYaw)-4*folded;
  const slope=track(t,[-w,-8,0],[-.45*w,-6,0],[-.22*w,0,0],[-.07*w,16,0],[0,12,0],[156,-13,0],
    [315,-15,0],[914,-8,0])[0];
  const shoulders:Pair=[offset(neck,half,16-slope),offset(neck,-half,16+slope)];
  const feet:Pair=[
    track(t,[-w,44,487],[-.115*w,44,487],[0,49,477],[78,58,430],[177,70,370],
      [263,58,356],[322,47,366],[449,65,416],[570,102,467],[686,84,480],[914,44,487]),
    track(t,[-w,71,474],[-.92*w,71,474],[-.64*w,63,358],[-.52*w,73,354],
      [-.39*w,104,365],[-.30*w,129,406],[-.22*w,143,441],
      [536,143,441],[704,114,425],[914,71,474]),
  ];
  const knees:Pair=[
    track(t,[-w,42,390],[-.57*w,35,385],[-.27*w,43,397],[-.08*w,54,390],
      [75,68,381],[174,78,352],[285,79,337],[402,76,348],[625,81,377],[914,42,390]),
    track(t,[-w,77,380],[-.92*w,77,380],[-.62*w,94,274],[-.52*w,108,273],
      [-.39*w,123,289],[-.28*w,135,342],[-.22*w,146,364],
      [0,143,350],[176,146,342],[432,144,350],[704,111,340],[914,77,380]),
  ];
  const hand=track(t,[-w,84,181+2*rest],[-.61*w,82,163],[-.52*w,88,168],
    [-.43*w,98,210],[-.36*w,136,236],[-.29*w,184,225],[-.22*w,190,192],
    [-.155*w,175,152],[-.106*w,154,119],[-.052*w,releaseX-4,releaseY-11],
    [-.028*w,releaseX-2,releaseY-8],[0,releaseX,releaseY],[39,161,159],[78,139,215],[129,98,261],
    [199,72,295],[292,83,300],[451,83,290],[627,107,270],[768,105,217],[914,84,181+2*rest]);
  const arm=track(t,[-w,106,237],[-.62*w,93,218],[-.50*w,95,215],
    [-.44*w,75,227],[-.39*w,85,236],[-.30*w,126,202],[-.22*w,141,179],
    [-.13*w,152,164],[-.06*w,155,151],[0,149,145],[41,173,187],
    [84,188,257],[118,156,276],[148,135,286],[242,113,289],[430,121,284],[659,133,249],[914,106,237]);
  const glove=track(t,[-w,86,179+2*rest],[-.62*w,84,160],[-.50*w,78,167],
    [-.41*w,60,175],[-.33*w,27,186],[-.26*w,12,188],[-.20*w,15,201],
    [-.12*w,26,222],[0,48,237],[143,79,252],[283,104,255],
    [497,74,244],[757,88,204],[914,86,179+2*rest]);
  const tuck=track(t,[-w,40,240],[-.58*w,38,214],[-.43*w,26,202],
    [-.33*w,-5,157],[-.23*w,-15,172],[-.12*w,0,221],[0,23,241],
    [168,48,272],[292,69,277],[579,60,246],[914,40,240]);
  return {hip,neck,head,shoulders,knees,feet,hand,glove,
    elbows:[elbow(shoulders[0],hand,arm,74),elbow(shoulders[1],glove,tuck,69)],
    toes:[track(t,[-w,0,0],[-.13*w,0,0],[0,.34,0],[145,1.0,0],[266,1.18,0],
      [367,.64,0],[554,.16,0],[914,0,0])[0],
      track(t,[-w,.08,0],[-.60*w,.43,0],[-.34*w,.29,0],[-.22*w,.11,0],[536,.11,0],[914,.08,0])[0]],
    torso:.88-.10*step(-w,-.54*w,t)+.10*step(-.38*w,-.18*w,t)-.11*folded,
    turn:Math.sin(yaw.chestYaw)*.65-.13*folded,
    headTilt:.015-.04*step(-w,-.60*w,t)+.04*step(-.4*w,-.19*w,t)+.14*folded,
    gloveTilt:.31-.81*step(-.47*w,-.26*w,t)+1.02*step(-.21*w,30,t)-.21*step(520,914,t),
    leadGround:481-36*step(-.44*w,-.22*w,t)+36*step(536,914,t),
    armDepth:1-.80*step(-.18*w,-.065*w,t)*(1-step(-.038*w,0,t))-.91*step(0,105,t)*(1-step(572,804,t)),
    delivery,...yaw,hipYaw};
}
