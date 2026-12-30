import { FIELD } from '../baseball-physics';
import { handSign, type Hand } from '../handedness';
import { deliveryPhase } from '../pitcher-motion';
import { curve, step } from '../motion-curve';
import { type V, add, angles, at, axis, bone, hinge, mix, move, mul, sub, unit } from './space';
import { arc, articulate, cleat, closeThumb, legs, look, shoulders, torso } from './skeleton';

/** Preserve every event through release and the first 330 ms of follow-
 * through. Ease into the two recovery steps, keeping the plant until the
 * drive foot supports the body again. The scoring clock never changes. */
export function delivery3D(ms:number,windupMs?:number) {
  const after=Math.max(0,ms-330);
  const ease=Math.min(after,208);
  const recovery=after-ease+ease*ease/416;
  return deliveryPhase(ms-.399*recovery,windupMs);
}

const R=FIELD.MOUND_TO_PLATE;
export const RELEASE_3D:V=[-.35,1.85,R-1.96];
export const moundHeight=(x:number,z:number)=>.185*(1-step(.59,2.67,Math.hypot(x,z-R+.35)));
const fromRubber=([x,height,stride]:V):V=>[x,height,R-stride];
const direction=([x,y,stride]:V):V=>[x,y,-stride];
const ground=(x:number,lift:number,stride:number):V=>[x,lift+moundHeight(x,R-stride),R-stride];

// Local depth runs from the rubber towards home. 0.44 = balance, 0.8 =
// plant, 0.93 = maximum external rotation, 1 = ball off the fingertips.
const weight=arc(
  [0,-.055,1.091,.165],[.15,-.074,1.083,.123],[.41,-.1,1.126,.077],
  [.51,-.092,1.114,.137],[.65,-.059,1.026,.39],[.8,-.022,.856,.818],
  [.9,.012,.921,.993],[1,.055,.959,1.214],[1.15,.117,.939,1.411],
  [1.32,.127,.946,1.487],[1.48,.094,.957,1.422],[1.64,.047,1.015,1.15],
  [1.8,-.02,1.043,.603],[1.98,-.055,1.091,.165]);
const lean=arc(
  [0,-.034,.5,-.01],[.44,-.057,.5,-.026],[.7,-.105,.48,-.076],
  [.81,-.089,.48,-.05],[.9,.014,.49,.051],[1,.074,.45,.237],
  [1.17,.085,.295,.414],[1.32,.045,.268,.456],[1.53,-.018,.427,.27],
  [1.78,-.016,.49,.035],[1.98,-.034,.5,-.01]);
const turns=arc(
  // Belt, shoulder line and scapular elevation, radians.
  [0,-1.97,-2.148,-.055],[.42,-1.34,-1.41,-.09],[.62,-1.64,-1.442,-.124],
  [.8,-2.52,-1.847,-.07],[.89,-2.92,-2.264,.125],[.96,-3.152,-2.738,.24],
  [1,-3.26,-2.974,.26],[1.12,-3.46,-3.61,.176],[1.28,-3.54,-4.06,.08],
  [1.48,-3.28,-3.91,.022],[1.73,-2.34,-2.583,-.073],[1.98,-1.97,-2.148,-.055]);
const stride=arc(
  [0,-.004,0,.473],[.095,-.004,0,.473],[.25,-.25,.205,.402],
  [.436,-.267,.501,.294],[.503,-.217,.48,.328],[.628,-.116,.297,.721],
  [.722,.066,.138,1.221],[.8,.138,0,1.583],[1.63,.138,0,1.583],
  [1.732,.075,.115,1.275],[1.98,-.004,0,.473]);
const strideAngle=curve(
  [0,-2.255,0],[.441,-1.794,.882],[.659,-2.042,.538],[.8,-2.985,0],
  [1.63,-2.985,0],[1.76,-2.69,.29],[1.98,-2.255,0]);
const drive=arc(
  [0,-.23,0,.036],[.756,-.23,0,.036],[.837,-.225,0,.166],[.944,-.197,.018,.46],
  [1.04,-.2,.091,.745],[1.169,-.213,.325,.916],[1.31,-.331,.631,.928],
  [1.402,-.466,.654,.873],[1.533,-.433,.197,1.035],[1.604,-.354,0,.993],[1.72,-.354,0,.993],
  [1.853,-.297,.097,.442],[1.98,-.23,0,.036]);
const driveAngle=curve(
  [0,-1.49,0],[.57,-1.49,0],[.78,-1.711,.526],[.92,-2.492,1.088],
  [1.09,-2.84,1.373],[1.34,-2.823,1.954],[1.49,-2.732,1.527],
  [1.604,-2.55,0],[1.72,-2.55,0],[1.837,-1.85,.257],[1.98,-1.49,0]);
const glovePath=arc(
  [0,-.391,1.512,.282],[.18,-.394,1.536,.213],[.412,-.436,1.639,.109],
  [.512,-.437,1.589,.176],[.64,-.261,1.524,.847],[.747,-.154,1.501,1.382],
  [.822,-.018,1.416,1.532],[.919,.232,1.271,1.402],[1,.268,1.264,1.616],
  [1.115,.314,1.187,1.933],[1.297,.371,1.146,1.963],[1.426,.374,1.185,1.913],
  [1.628,.117,1.262,1.548],[1.814,-.279,1.286,.857],[1.98,-.391,1.512,.282]);

function trunk(t:number,idle:number) {
  const [hip,shoulder,roll]=turns(t);
  const p=fromRubber(weight(t));
  // Fold at the hips as the chest comes over the stride leg. Holding the
  // belt vertical here would put the entire bend in the lumbar spine.
  const hingeAtHip=step(.891,1.226,t)*(1-step(1.364,1.647,t));
  const belt=bone(add(p,[-.004*idle,.004*idle,0]),angles(hip,.074+.433*hingeAtHip,-.028));
  const chest=torso(belt,direction(lean(t)),shoulder+idle*.022,roll,.505+.004*idle);
  const [arm]=shoulders(chest);
  return {belt,chest,arm};
}
const upper=.318, lower=.383;
const socket=trunk(1,0).arm;
const joint=hinge(socket,RELEASE_3D,[-1,.15,-.28],upper,lower,false);

// Forward kinematics through layback. A wrist-target-only IK solve is
// singular as the arm straightens, exactly when it moves the fastest.
const humerus=arc(
  [0,-.1,-.295,.036],[.45,-.155,-.275,-.033],[.57,-.18,-.233,-.16],
  [.641,-.251,-.171,-.171],[.704,-.203,-.111,-.221],[.791,-.18,-.032,-.265],[.873,-.237,-.016,-.21],
  [.934,-.304,.036,-.024],[.97,-.26,.082,.144],[1,...direction(sub(joint,socket))],
  [1.04,-.071,.043,.324],[1.088,.045,-.13,.281],[1.17,.164,-.24,.126],
  [1.31,.192,-.249,-.064],[1.484,.119,-.273,-.15],[1.704,-.093,-.244,-.205],
  [1.853,-.185,-.24,-.08],[1.98,-.1,-.295,.036]);
const forearm=arc(
  [0,-.19,.236,.192],[.449,-.189,.254,.174],[.522,-.17,.056,.342],
  [.602,-.137,-.281,.018],[.672,-.183,-.092,-.316],[.731,-.196,.159,-.302],
  [.802,-.067,.367,-.09],[.871,-.018,.25,-.298],[.92,.057,.136,-.36],
  [.953,.053,.225,-.31],[.976,-.019,.38,-.101],[1,...direction(sub(RELEASE_3D,joint))],
  [1.025,.075,.016,.383],[1.06,.136,-.22,.278],[1.118,.235,-.299,.046],
  // Wrap outside the planted knee, then swing forward as the body rises.
  [1.211,.245,-.228,-.183],[1.319,.231,-.193,-.236],[1.393,.245,-.272,-.116],
  [1.461,.165,-.328,.113],[1.524,.043,-.308,.223],
  [1.621,.048,-.323,.198],[1.779,-.15,-.085,.337],[1.926,-.232,.174,.263],
  [1.98,-.19,.236,.192]);

export function windup(t:number,idle=0,hand:Hand='right') {
  const breath=idle*(1-step(.025,.38,t)+step(1.74,1.98,t));
  const {belt,chest,arm}=trunk(t,breath);
  const [driveYaw,driveLift]=driveAngle(t);
  const [leadYaw,leadLift]=strideAngle(t);
  const back=cleat(ground(...drive(t)),driveYaw,driveLift);
  const front=cleat(ground(...stride(t)),leadYaw,leadLift);
  const brace=step(.6,.862,t)*(1-step(1.58,1.913,t));
  const kick=step(.927,1.258,t)*(1-step(1.465,1.709,t));
  const knees=legs(belt,[back,front],[
    [-1+.895*brace,-.19-1.57*kick,-.32-1.06*brace],
    [-1+1.21*brace,-.05,-.285-.77*brace],
  ]);
  const nod=step(.882,1.165,t)*(1-step(1.49,1.728,t));
  const head=look(chest,-2.948-.207*brace,.079+.276*nod-.034*breath,-.012+.11*nod,[0,0,-.038*nod]);
  const elbow=move(arm,unit(direction(humerus(t))),upper);
  const reach=unit(direction(forearm(t)));
  const freeHand=move(elbow,reach,lower);
  const mitt=add(fromRubber(glovePath(t)),[-.018*breath,.025*breath,0]);
  const gather=1-step(.458,.574,t)+step(1.805,1.98,t);
  const ball=mix(freeHand,add(mitt,[.015,.004,.086]),gather);
  // Blend the bend direction, not two elbow positions. Interpolating
  // solved positions noticeably shortened the forearm on the way back.
  const pole=mix(sub(elbow,arm),[-.109,-.296,.107],gather);
  const throwElbow=gather>0?hinge(arm,ball,pole,upper,lower,false):elbow;
  const guide=step(.51,.768,t)*(1-step(.815,.964,t));
  const tuck=step(.81,1.013,t)*(1-step(1.514,1.857,t));
  const lead=shoulders(chest)[1];
  const leadElbow=hinge(lead,mitt,[.32+tuck*.97,-1+.59*guide,.05+.17*tuck],.315,.354);
  const glove=bone(mitt,angles(.491-2.346*guide-3.418*tuck,.062+.32*guide+.42*tuck,-.32+.7*guide-.37*tuck));
  const snap=step(.945,1.045,t)*(1-step(1.147,1.38,t));
  const turn=step(.96,1.139,t)*(1-step(1.38,1.77,t));
  const wrist=unit(sub(ball,throwElbow));
  const palm=axis(unit(add(wrist,[.12*snap,-.38*snap,-.27*snap])),
    [1-turn*1.8,-.3-.64*turn-.861*snap,-.77+.635*snap]);
  const throwing=bone(ball,palm);
  const open=step(.976,1.04,t)*(1-step(1.17,1.403,t));
  const fingers=bone(at(throwing,0,-.004,-.033),{
    x:palm.x,
    y:move(mul(palm.y,Math.cos(open)),palm.z,-Math.sin(open)),
    z:move(mul(palm.z,Math.cos(open)),palm.y,Math.sin(open)),
  });
  return articulate({belt,chest,head,shoes:[back,front],knees,elbows:[throwElbow,leadElbow],
    hands:[throwing,glove],fingers,thumb:closeThumb(glove,.36+.38*tuck+.22*gather)},handSign(hand));
}
