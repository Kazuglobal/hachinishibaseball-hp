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
      [1.70,32,-151], [1.91,13,-145], [2.18,8,-137], [2.47,12,-122],
      [2.74,19,-119], [3,5,-131+breath*1.25])
    : track(s,
      [0,27-10*prep,-136-6*prep+breath*1.6], [.2,17,-140], [.43,19,-128+3*low],
      [.68,lerp(17,gx,.35),lerp(-118,gy,.53)], [.88,gx*.78+2,gy+1.5],
      [1,gx,gy], [1.24,61+12*reach,-109+17*low], [1.46,57+8*reach,-133+7*low],
      [1.72,44,-154], [1.97,24,-146], [2.18,17,-141], [2.47,14,-128],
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
  const tip = onHandle(length), hi = onHandle(4), lo = onHandle(-3.4);
  // Keep the lead arm long through contact. Slot the rear elbow to the ribs
  // before extension, then fold both arms only as the barrel wraps behind.
  const back = track(s,[0,4-6*prep,-110-3*prep],[.36,1,-108],[.71,12,-94+8*low],
    [1,26+13*reach,-91+17*low],[1.31,45+10*reach,-101+13*low],
    [1.62,54,-128],[1.91,46,-130],[2.18,39,-125],[2.52,26,-107],[3,4,-110]);
  const front = track(s,[0,41-6*prep,-113-3*prep],[.48,42,-114],[.76,43+9*reach,-111+14*low],
    [1,gx*.59-2,gy*.54-63+6*low],[1.28,27+11*reach,-120+12*low],
    [1.63,12,-116],[1.93,-7,-123],[2.19,-11,-116],[2.63,29,-104],[3,41,-113]);
  return { hip,neck,head,shoulders,knees,feet,grip,tip,bat,
    elbows:[elbow(shoulders[0],hi,back,31),elbow(shoulders[1],lo,front,32)],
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

/** Right-handed delivery viewed from home. Two calibrated reference poses
 * set the silhouette: .76 long stride/hand separation, .942 late cocking.
 * Their shared screen-space landmarks use the belt as the origin; the
 * cleats outside the first photo's crop are posed, not treated as measured.
 * Phase 1 remains the existing ball release, exactly at the ball position. */
export function pitcherPose(phase:number, idle=0):PitchPose {
  const t=phase;
  const gather=step(.10,.43,t)*(1-step(.49,.72,t));
  const breath=idle*(1-step(.04,.4,t)+step(1.72,1.98,t));
  const fold=step(1,1.26,t)*(1-step(1.46,1.85,t));
  const readyHip=-89+breath*.53, readyNeck=-144+breath*.74, readyHands=-130+breath;
  const yaw=pitchYaws(t,[0,.96,.30],[.40,1.08,.36],[.61,.69,.44],[.76,.27,.53],
    [.84,.39,.40],[.942,.60,.08],[1,.28,.025],[1.20,.04,-.015],
    [1.41,-.09,-.05],[1.70,.30,.20],[1.98,.96,.30]);
  const hipYaw=track(t,[0,.89,0],[.45,.98,0],[.66,.66,0],[.76,.30,0],[.80,.26,0],
    [.86,.29,0],[.942,.34,0],[1,.16,0],[1.21,-.06,0],[1.55,.22,0],[1.98,.89,0])[0];
  const hip=track(t,[0,-4,readyHip],[.38,-11,-93],[.54,-11,-91],
    [.67,-6,-86],[.76,-2,-87],[.85,0,-82],[.942,1,-75],[1,6,-81],
    [1.18,11,-84],[1.41,12,-85],[1.60,7,-87],[1.98,-4,readyHip]);
  const neck=track(t,[0,-5,readyNeck],[.43,-12,-148],[.59,-12,-146],
    [.76,-9,-143],[.82,-3,-141],[.942,17,-136],[1,12,-140],
    [1.075,14,-135],[1.22,26,-125],[1.34,33,-123],[1.42,31,-124],[1.57,19,-130],[1.98,-5,readyNeck]);
  const head=track(t,[0,-3,readyNeck-18],[.43,-10,-166],[.59,-10,-164],
    [.76,-8,-162],[.82,1,-159],[.942,18,-154],[1,14,-158],
    [1.14,21,-145],[1.23,29,-139],[1.34,35,-137],[1.42,33,-138],[1.59,18,-146],[1.98,-3,readyNeck-18]);
  const feet:Pair=[
    track(t,[0,-24,-2.5],[.82,-24,-2.5],[.942,-26,-12],
      [1.05,-27,-18],[1.21,-33,-35],[1.38,-34,-57],[1.49,-29,-57],
      [1.65,-18,-32],[1.80,-15,-4],[1.90,-22,-6],[1.98,-24,-2.5]),
    track(t,[0,-12,0],[.12,-12,0],[.30,-4,-37],[.43,-2,-61],
      [.56,11,-49],[.65,31,-31],[.73,39,-19],[.76,38,-12],[.8,29,-3],
      [1.57,29,-3],[1.76,14,-10],[1.98,-12,0]),
  ];
  const knees:Pair=[
    track(t,[0,-23,-43],[.43,-23,-49],[.57,-28,-44],[.76,-43,-45],
      [.85,-35,-49],[.942,-19,-33],[1,-19,-43],[1.17,-13,-48],
      [1.38,-10,-53],[1.54,-11,-51],[1.71,-17,-46],[1.98,-23,-43]),
    track(t,[0,-8,-44],[.28,0,-69],[.43,7,-97],[.55,17,-84],
      [.66,33,-60],[.76,42,-48],[.84,31,-44],[.942,15,-37],
      [1,22,-47],[1.22,24,-49],[1.49,24,-48],[1.78,14,-53],[1.98,-8,-44]),
  ];
  const leadShoulder=track(t,[0,6,readyNeck+7],[.43,0,-140],[.58,8,-137],
    [.76,21,-138],[.82,25,-134],[.942,33,-126],[1,33,-134],
    [1.16,36,-117],[1.26,43,-114],[1.38,47,-113],[1.46,44,-114],[1.63,30,-120],[1.98,6,readyNeck+7]);
  const trailShoulder=track(t,[0,-17,readyNeck+8],[.43,-23,-139],[.58,-31,-134],
    [.76,-31,-129],[.82,-25,-134],[.89,-8,-135],[.942,8,-128],[1,-6,-141],
    [1.075,-3,-131],[1.24,9,-110],[1.34,15,-108],[1.41,14,-109],[1.63,-3,-122],[1.98,-17,readyNeck+8]);
  const hand=track(t,[0,-14,readyHands],[.28,-17,-135],[.46,-21,-138],[.55,-24,-133],
    [.64,-47,-119],[.76,-69,-113],[.79,-67,-112],[.835,-48,-129],
    [.884,-24,-156],[.917,0,-168],[.942,25,-175],[.956,18,-180],
    [.975,-13,-183],[.992,-37.5,-185.8],[1,-35,-185],[1.038,-23,-170],
    [1.078,-11,-143],[1.145,4,-111],[1.22,21,-91],[1.35,30,-79],
    [1.56,21,-89],[1.74,1,-106],[1.98,-14,readyHands]);
  const arm=track(t,[0,-28,-113],[.43,-34,-119],[.57,-42,-121],
    [.62,-47,-140],[.66,-52,-133],[.76,-53,-121],[.815,-48,-111],[.86,-36,-126],
    [.899,-30,-148],[.924,-15,-153],[.942,13,-154],[.955,-1,-151],
    [.977,-21,-151],[1,-29,-157],[1.044,-26,-148],[1.088,-20,-126],
    [1.144,-10,-111],[1.20,0,-94],[1.35,9,-94],[1.58,5,-100],[1.66,-16,-103],[1.76,-9,-96],[1.98,-28,-113]);
  const glove=track(t,[0,-16,readyHands-1],[.43,-22,-139],[.55,-15,-137],
    [.66,18,-118],[.76,45,-111],[.82,38,-103],[.9,25,-92],
    [.942,22,-68],[1,30,-91],[1.11,33,-95],[1.30,35,-96],[1.48,30,-96],
    [1.68,16,-108],[1.98,-16,readyHands-1]);
  const tuck=track(t,[0,9,-119],[.43,-8,-118],[.58,13,-121],
    [.70,38,-139],[.76,43,-135],[.82,47,-122],[.89,42,-109],
    [.942,38,-94],[1,43,-105],[1.18,51,-107],[1.38,51,-110],[1.59,48,-109],
    [1.74,23,-115],[1.98,9,-119]);
  return {hip,neck,head,knees,feet,shoulders:[trailShoulder,leadShoulder],hand,glove,
    elbows:[elbow(trailShoulder,hand,arm,34),elbow(leadShoulder,glove,tuck,32)],
    toes:[track(t,[0,.08,0],[.77,.08,0],[.942,.81,0],[1,.7,0],[1.13,.10,0],
        [1.37,-.88,0],[1.53,-.75,0],[1.72,-.16,0],[1.98,.08,0])[0],
      track(t,[0,.07,0],[.44,-.25,0],[.65,-.03,0],[.8,.08,0],
        [1.58,.08,0],[1.98,.07,0])[0]],
    torso:.96+.24*step(.53,.755,t)*(1-step(.79,.93,t))+.04*fold,
    turn:-.15*gather+.26*fold,
    headTilt:-.03-.06*gather+.055*step(.8,.942,t)*(1-step(1,1.25,t)),
    gloveTilt:.31+(-.89*step(.54,.77,t)+1.26*step(.81,.942,t))*(1-step(1.29,1.98,t)),
    // The throwing hand goes behind the cap at late cocking. Only the
    // ball and knuckles that rise above the crown can be seen there.
    armDepth:.65+.35*step(.26,.64,t)-.98*step(.81,.927,t)*(1-step(.957,.995,t))-.35*step(1.7,1.98,t),
    gloveDepth:1-.88*step(1.03,1.155,t)*(1-step(1.54,1.82,t)),
    gloveFace:.67+.19*step(.55,.76,t)*(1-step(.79,.92,t))-.22*step(.83,.942,t)*(1-step(1.44,1.82,t)),
    ...yaw,hipYaw};
}

/** Centre-field camera, just off the right shoulder. The pitcher looks
 * into the screen (slightly right), not down the horizontal screen axis.
 * Only the preparation is retimed; the hand meets the 3D ball on frame 0. */
export function homePitcherPose(ms:number, releaseX:number, releaseY:number, idle:number):PitchPose {
  const t=ms, w=WINDUP_MS;
  const rest=idle*(1-step(-w,-.58*w,t)+step(704,914,t));
  const coil=step(-.94*w,-.53*w,t)*(1-step(-.37*w,-.09*w,t));
  const open=step(-.22*w,41,t)*(1-step(357,777,t));
  const over=step(-.06*w,179,t)*(1-step(295,691,t));
  const yaw=pitchYaws(t,[-w,.55,.43],[-.73*w,.85,.49],[-.53*w,1.05,.53],
    [-.35*w,1.14,.49],[-.22*w,1.06,.44],[-.12*w,.85,.40],[0,.61,.36],
    [78,.39,.39],[165,.24,.45],[255,.22,.48],[417,.33,.48],
    [619,.49,.46],[914,.55,.43]);
  // Foot contact is -.22w; pelvis is turning while the torso is still
  // closed. The head turns independently, only a little to keep the target.
  const hipYaw=track(t,[-w,.44,0],[-.55*w,.80,0],[-.34*w,.82,0],
    [-.22*w,.67,0],[-.08*w,.49,0],[85,.32,0],[228,.23,0],[469,.38,0],[914,.44,0])[0];
  // Gather over the rubber. The belt moves towards home while both
  // shoulders stay closed; the front foot is braced before arm acceleration.
  const hip=track(t,[-w,55,296+rest],[-.82*w,49,297],[-.59*w,42,286],
    [-.48*w,44,288],[-.23*w,66,302],[-.12*w,76,299],[0,80,292],
    [174,91,300],[284,92,299],[436,86,296],[645,66,294],[914,55,296+rest]);
  // Lateral trunk tilt lifts the throwing shoulder. After release the
  // chest folds over the braced knee; projected spine length shortens.
  const neck=track(t,[-w,59,173+2*rest],[-.6*w,40,163],[-.47*w,41,165],
    [-.22*w,56,182],[-.12*w,57,179],[0,47,186],[85,66,213],
    [196,124,242],[285,131,234],[422,106,202],[620,79,180],[914,59,173+2*rest]);
  const head=offset(neck,7-4*coil-6*open+7*over,-39+9*over);
  const half=4+29*Math.cos(yaw.chestYaw)-4*over;
  const slope=-8*coil+19*open-27*over;
  const shoulders:Pair=[offset(neck,half,17-slope),offset(neck,-half,17+slope)];
  const feet:Pair=[
    track(t,[-w,44,487],[-.11*w,44,487],[35,51,456],[162,66,366],
      [261,6,318],[336,-11,326],[466,18,397],[612,93,478],[741,60,479],[840,49,473],[914,44,487]),
    track(t,[-w,69,474],[-.93*w,69,474],[-.58*w,61,326],[-.49*w,73,329],
      [-.31*w,115,411],[-.22*w,118,441],[528,118,441],[723,91,422],[914,69,474]),
  ];
  const knees:Pair=[
    track(t,[-w,40,390],[-.54*w,29,388],[-.15*w,48,389],[79,65,363],
      [238,55,346],[385,51,352],[622,82,382],[914,40,390]),
    track(t,[-w,78,379],[-.91*w,78,378],[-.58*w,102,246],[-.49*w,115,252],
      [-.22*w,120,358],[0,112,349],[256,117,353],[719,95,336],[914,78,379]),
  ];
  // Hand break below the chest, elbow leads, wrist lays back, then whips
  // through the release. The right hand finishes beyond the LEFT knee.
  const hand=track(t,[-w,103,183+2*rest],[-.63*w,87,159],[-.53*w,88,166],
    [-.44*w,96,205],[-.37*w,118,239],[-.28*w,158,206],[-.22*w,176,156],
    [-.15*w,166,116],[-.08*w,135,87],[-.046*w,125,83],
    [0,releaseX,releaseY],[38,161,163],[77,131,226],[136,54,268],
    [191,27,270],[268,31,277],[402,49,288],[541,80,307],[652,104,295],
    [771,118,232],[914,103,183+2*rest]);
  const arm=track(t,[-w,120,243],[-.64*w,90,218],[-.51*w,81,218],
    [-.41*w,64,225],[-.377*w,76,220],[-.33*w,101,198],[-.22*w,128,184],
    [-.12*w,141,164],[-.05*w,149,151],[0,142,149],[39,130,218],
    [81,142,264],[145,116,282],[239,89,272],[400,108,277],
    [602,141,272],[752,149,245],[825,136,245],[914,120,243]);
  const glove=track(t,[-w,108,181+2*rest],[-.63*w,93,157],[-.53*w,98,161],
    [-.39*w,140,169],[-.32*w,159,171],[-.24*w,121,176],
    [-.11*w,39,193],[22,22,220],[173,58,241],[294,65,250],
    [504,66,237],[757,95,208],[914,108,181+2*rest]);
  const tuck=track(t,[-w,59,242],[-.57*w,58,219],[-.34*w,99,174],
    [-.22*w,61,222],[-.145*w,-8,227],[-.06*w,-4,244],[32,-4,242],[173,27,267],
    [283,35,271],[556,43,251],[766,58,235],[914,59,242]);
  return { hip,neck,head,shoulders,knees,feet,hand,glove,
    elbows:[elbow(shoulders[0],hand,arm,74),elbow(shoulders[1],glove,tuck,69)],
    toes:[t>=612 ? 0 : (.42*step(-.11*w,32,t)+1.14*step(32,247,t))*(1-step(323,612,t)),.45*coil],
    torso:.89-.19*coil+.11*open-.08*over, turn:.33+.57*coil-.42*open-.54*over,
    headTilt:.025-.065*coil-.085*open+.135*over,gloveTilt:.32-.48*coil-.98*open+.24*over,
    // The throwing arm passes IN FRONT of the athlete, not over his back
    // number. It comes back towards the camera only on the return to set.
    armDepth:1-step(-12,114,t)+step(545,794,t), ...yaw, hipYaw };
}
