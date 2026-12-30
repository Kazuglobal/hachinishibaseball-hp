import { clamp, lerp } from '../baseball-physics';
import { handSign, type Hand } from '../handedness';
import { step } from '../motion-curve';
import type { BattingFrame } from '../player-motion';
import { arc, articulate, cleat, fist, legs, look, shoulders, torso } from './skeleton';
import { type V, add, angles, axis, bone, cross, dot, hinge, len, move, mul, reflect, sub, unit, Z } from './space';

export const KNOB=-.123, TIP=.735, GRIP=.047;

// These curves are in the field's coordinates, not the image plane. The bat
// first travels behind the plate, then around, up and over the lead shoulder.
const path=arc(
  [0,-.552,1.383,-.666],[.19,-.546,1.373,-.664],[.41,-.497,1.291,-.586],
  [.615,-.456,1.155,-.445],[.818,-.448,1.075,-.274],[1,-.493,1.084,-.056],
  [1.215,-.527,1.127,.116],[1.41,-.637,1.276,.191],[1.604,-.831,1.421,.168],
  [1.866,-1.075,1.567,.028],[2.051,-1.102,1.571,-.072],
  [2.262,-1.036,1.446,-.022],[2.457,-.754,1.269,.088],
  [2.636,-.482,1.161,-.111],[2.815,-.468,1.206,-.482],[3,-.552,1.383,-.666]);
const barrel=arc(
  [0,-.453,.857,.241],[.184,-.53,.834,.063],[.36,-.539,.735,-.426],
  [.52,-.341,.387,-.857],[.661,-.04,-.076,-.988],[.82,.537,-.377,-.75],
  [1,.876,-.476,.097],[1.115,.835,-.122,.526],[1.27,.627,.146,.761],
  [1.408,.287,.323,.905],[1.578,-.308,.438,.844],[1.761,-.714,.41,.567],
  [1.89,-.706,.626,.338],[2.037,-.571,.813,.086],[2.201,-.724,.627,.289],
  [2.327,-.597,.742,.304],[2.433,-.326,.847,.425],[2.537,.092,.891,.446],
  [2.72,.771,.623,.125],[2.875,.173,.973,.151],[3,-.453,.857,.241]);
const backPole=arc(
  [0,-.03,-.25,-1],[.36,-.077,-.466,-.838],[.706,-.27,-.98,-.4],[1,-.134,-1,-.26],
  [1.16,.372,-.888,-.273],[1.32,.772,-.631,-.072],[1.477,.861,-.404,.324],
  [1.677,.582,-.094,.803],[1.882,.092,.105,.985],[2.041,-.046,.316,.942],
  [2.214,-.103,-.218,.961],[2.325,.332,-.172,.928],[2.423,.794,-.098,.582],
  [2.526,.949,-.309,.024],[2.639,.744,-.553,-.399],[2.809,.307,-.579,-.761],[3,-.03,-.25,-1]);
const frontPole=arc(
  [0,.3,-.88,.67],[.346,.229,-.536,.881],[.657,.124,.06,1],
  [1,-.121,.465,1],[1.281,-.55,.46,.787],[1.552,-.821,.342,.449],
  [1.753,-.924,-.33,.169],[2,-.847,-.55,.115],[2.35,-.726,-.676,.212],
  [2.553,-.602,-.33,.72],[2.762,.092,-.428,.892],[3,.3,-.88,.67]);
// Use a rolling frame carried by the handle, including when it points
// directly at the camera or a forearm aligns with the shaft.
const knuckles=arc(
  [0,-.54,-.13,-.82],[.25,-.49,-.42,-.77],[.44,-.51,-.76,-.44],
  [.62,-.826,-.54,.012],[.785,-.86,-.22,-.44],[1,-.139,-.48,-.87],
  [1.26,.763,-.459,-.476],[1.46,.834,-.396,.386],[1.74,.131,-.461,.874],
  [1.96,-.476,-.609,.58],[2.24,-.113,-.974,.199],[2.402,.332,-.535,.774],
  [2.51,.948,.067,.158],[2.681,.214,-.073,-.973],[2.84,-.09,.047,-.99],[3,-.54,-.13,-.82]);
const lowerHand=arc(
  [0,-.259,-.317,.911],[.27,-.408,.041,.917],[.51,-.751,.37,.571],
  [.603,-.651,.738,.15],[.7,.084,.966,-.12],[.802,.55,.748,.262],
  [1,.194,.518,.814],[1.27,-.687,.665,.277],[1.468,-.915,.201,-.357],
  [1.697,-.598,-.647,-.486],[1.932,-.189,-.961,.107],[2.284,-.228,-.961,.032],
  [2.505,-.97,-.143,-.14],[2.676,-.58,.608,.54],[2.86,-.391,-.046,.917],[3,-.259,-.317,.911]);

const rotation=arc(
  // Pelvis begins to open well before the shoulders catch up.
  [0,1.48,1.61,.008],[.19,1.408,1.645,.002],[.45,1.073,1.548,-.036],
  [.706,.541,1.153,-.145],[1,.073,.353,-.193],[1.29,-.183,-.089,-.154],
  [1.552,-.274,-.536,-.064],[1.954,-.381,-1.02,.053],[2.189,-.334,-.802,.032],
  [2.44,.018,-.214,.009],[2.762,1.075,.995,-.138],[3,1.48,1.61,.008]);

/** Axial stations in metres. The mesh and the contact solver use the
 * same taper so the ball touches the wood even in a close side view. */
export const BARREL_PROFILE:[number,number][]=[
  [.322,.0185],[.432,.024],[.51,.03],[.57,.0325],[.716,.0335],
];
export function barrelRadius(at:number) {
  for(let i=1;i<BARREL_PROFILE.length;i++) {
    const [a,ra]=BARREL_PROFILE[i-1], [b,rb]=BARREL_PROFILE[i];
    if(at<=b)return lerp(ra,rb,clamp((at-a)/(b-a),0,1));
  }
  return .0335;
}

function contact(aim:V,roots:[V,V],offset:V) {
  const outside=clamp(aim[0]/.33,-1.46,1.46);
  const low=step(.889,.38,aim[1]);
  const length=clamp(.562+.128*outside-.026*step(-.21,-.91,outside)+low*(.102-.079*outside)+.047*step(.53,.31,aim[1]),.401,.708);
  const radius=barrelRadius(length)+.0366;
  // Project the intended high/low miss onto the cross-section perpendicular
  // to the bat, then move the barrel behind the approaching baseball.
  const surface=(direction:V)=>{
    const up=unit(cross(Z,direction));
    const height=clamp(dot(up,offset),-.044,.044);
    const face=unit(cross(direction,up));
    return move(mul(up,-height),face,Math.sqrt(radius*radius-height*height));
  };
  const dy=clamp(1.085-aim[1]+(aim[1]-.81)*.449,.036,.76*length);
  const front=-.041-.033*outside-.059*step(-.27,-.89,outside);
  let dir=unit([Math.sqrt(Math.max(.012,length*length-dy*dy-front*front)),-dy,front]);
  // Intersect the contact sphere with the two reach limits. Capping the
  // angle of the barrel keeps the ball still as the wrists turn to meet it.
  for(let k=0;k<3;k++) {
    const center=sub(aim,surface(dir));
    for(const i of [0,1]) {
      const span=length+(i ? GRIP : -GRIP);
      const delta=sub(center,roots[i]), r=len(delta), toward=unit(delta);
      const cone=clamp((r*r+span*span-.638*.638)/(2*r*span),-1,.9998);
      const cosine=dot(toward,dir);
      if(cosine<cone) {
        const radial=unit(move(dir,toward,-cosine));
        dir=move(mul(toward,cone),radial,Math.sqrt(1-cone*cone));
      }
    }
  }
  const normal=surface(dir);
  return {handle:move(sub(aim,normal),dir,-length),dir,length,normal};
}

function bodyAt(s:number,aim:V,coil=0,lift=0,breath=0) {
  const turn=step(.171,1.102,s)*(1-step(2.33,2.945,s));
  const extend=step(.89,1.61,s)*(1-step(2.24,2.83,s));
  const wrap=step(1.355,1.961,s)*(1-step(2.21,2.69,s));
  const chase=step(.101,.923,s)*(1-step(1.11,1.78,s));
  const outside=clamp(aim[0]/.36,-1,1)*chase;
  const drop=clamp((.81-aim[1])/.397,-1,1.4)*chase;
  const reach=step(.252,.48,aim[0])*chase;
  const push=step(.34,1.05,outside)*step(.26,1.25,drop);
  const [hipYaw,yaw,roll]=rotation(s);
  const belt=bone([-1.011-.029*coil+.062*outside+.064*reach-.017*wrap,
    .861-.034*coil-.024*lift-.046*turn+.058*extend-.065*drop-.061*push-.036*step(1.01,1.31,aim[1])*chase+.004*breath,
    -.571-.081*coil+.114*turn+.055*extend-.044*outside+.013*reach],angles(hipYaw+.166*coil,.078,-.032*turn));
  const chest=torso(belt,[.144+.034*coil+.083*outside+.099*reach+.091*drop+.103*push+.029*step(.5,.31,aim[1])*chase-.092*wrap,.48,.047*turn+.072*extend-.031*coil],
    yaw+.229*coil+.024*breath,roll-.057*drop,.502+.005*breath);
  return {belt,chest,wrap,extend,drop};
}

export function swing(frame:BattingFrame,target:V,idle=0,hand:Hand='right',ball?:V) {
  const h=handSign(hand), aim=reflect(ball??target,h);
  const offset=sub(reflect(target,h),aim);
  // A chase out of reach finishes short. Do not stretch a player's arms
  // half a metre to put an empty swing on a pitch in the dirt.
  aim[0]=clamp(aim[0],-.484,.485);
  aim[1]=clamp(aim[1],.303,1.407);
  const s=frame.swing,load=frame.load,land=frame.landing;
  const reset=step(2.28,2.988,s);
  const take=step(1,2,load);
  const loadUp=step(.039,.81,load)*(1-take);
  const coil=loadUp*(1-step(.109,.716,s));
  const lift=(step(.083,.556,load)*(1-step(.556,.99,load))+land*(1-step(.15,.46,load)))*(1-land);
  const recover=Math.sin(Math.PI*(s===0 ? take : reset));
  const planted=lerp((1-take)*step(.555,1,load),1,land)*(1-reset);
  const pivot=step(.144,1.23,s)*(1-step(2.43,2.98,s));
  const breath=idle*(1-step(.044,.46,s)+step(2.61,3,s));
  const back=cleat([-.926,0,-.864],1.65-.974*pivot,.992*pivot);
  const front=cleat([-.684-.04*lift-.089*planted,.163*lift+.069*recover,-.248-.132*lift+.19*planted],
    1.358+.164*lift-.802*planted,.537*lift+.235*recover);

  const {belt,chest,wrap,extend,drop}=bodyAt(s,aim,coil,lift,breath);
  const knees=legs(belt,[back,front],[
    [1-.439*pivot,-.12,.147+.923*pivot],[1-.732*planted,-.05,.233+.76*planted-.645*lift],
  ]);
  const tracking=step(.13,1.06,s)*(1-step(1.1,1.79,s));
  const read=step(.51,1,load)*(1-step(1.04,1.7,load))*(1-step(.2,1,s));
  const head=look(chest,.238+.627*tracking+.061*read-.462*wrap,
    .075+.061*read+.388*tracking+.174*drop-.213*wrap,-.097-.105*coil+.116*extend,[.047-.042*wrap,0,.014]);
  const roots=shoulders(chest);
  // Freeze the intended contact pose. Re-solving against the rotating
  // backswing shoulders makes the grip change direction on outside pitches.
  const hit=contact(aim,shoulders(bodyAt(1,aim).chest),offset);
  const adjust=step(.178,.999,s)*(1-step(1,1.629,s));
  const stance:V=[-.11,0,-.098];
  const reach=step(1,1.297,s)*(1-step(1.297,1.735,s));
  const handOffset=move(stance,sub(hit.handle,add(path(1),stance)),adjust);
  let grip=add(add(path(s),handOffset),[-.037*coil+.008*breath+.016*reach,.031*coil+.014*breath,-.069*coil+.052*reach]);
  const orientation=step(.534,1,s)*(1-step(1,1.513,s));
  const dir=unit(add(add(barrel(s),mul(sub(hit.dir,barrel(1)),orientation)),
    [.106*breath+.049*coil,.06*breath,-.107*breath-.077*coil]));
  // Only the path into and out of the contact pose needs limiting. Both
  // hands move together so the bat is never disconnected from a wrist.
  for(const i of [1,0]) {
    const arm=sub(move(grip,dir,i?-GRIP:GRIP),roots[i]);
    const r=len(arm);
    if(r>.639) {
      const room=.015*Math.tanh((r-.639)/.015);
      grip=move(grip,arm,(.639+room-r)/r);
    }
  }
  const pole=knuckles(s);
  const bat=bone(grip,axis(dir,pole));
  const trail=move(grip,dir,GRIP), lead=move(grip,dir,-GRIP);
  const elbowR=hinge(roots[0],trail,backPole(s),.314,.351);
  const elbowL=hinge(roots[1],lead,frontPole(s),.314,.351);
  const rollOver=step(1.113,1.832,s)*(1-step(2.269,2.774,s));
  const hi=fist(trail,dir,add(trail,pole),-.107*rollOver);
  const lo=fist(lead,dir,add(lead,lowerHand(s)),.09*rollOver);
  const rig=articulate({belt,chest,head,shoes:[back,front],knees,elbows:[elbowR,elbowL],hands:[hi,lo],bat},h);
  const center=move(grip,dir,hit.length);
  return { ...rig, sweetSpot:reflect(add(center,hit.normal),h),barrelCenter:reflect(center,h),station:hit.length };
}
