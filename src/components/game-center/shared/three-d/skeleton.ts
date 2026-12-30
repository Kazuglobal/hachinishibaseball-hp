import { type V, type Bone, at, angles, axis, add, bone, cross, hinge, len, mirror, mix, move, mul, segment, sub, unit } from './space';
import { curve } from '../motion-curve';

/** Paired bones are ordered throwing/trail side, then glove/lead side. */
export const enum Joint {
  Hip, Chest, Head, Neck,
  ThighR, ShinR, ShoeR, ThighL, ShinL, ShoeL,
  UpperR, LowerR, PalmR, UpperL, LowerL, PalmL, Bat, Fingers, Thumb, PocketR, PocketL,
}
export type Pair<T> = [T,T];
export interface Body {
  belt:Bone;
  chest:Bone;
  head:Bone;
  shoes:Pair<Bone>;
  knees:Pair<V>;
  elbows:Pair<V>;
  hands:Pair<Bone>;
  bat?:Bone;
  fingers?:Bone;
  thumb?:Bone;
}
export interface Rig {
  bones:Bone[];
  shoulders:Pair<V>;
  knees:Pair<V>;
  elbows:Pair<V>;
  hips:Pair<V>;
}
export const shoulders=(chest:Bone):Pair<V>=>[at(chest,.192,0,.012),at(chest,-.192,0,.012)];
export const hips=(belt:Bone):Pair<V>=>[at(belt,.098,0,0),at(belt,-.098,0,0)];

export function arc(...keys:[t:number,x:number,y:number,z:number][]) {
  const xy=curve(...keys.map(([t,x,y]):V=>[t,x,y]));
  const depth=curve(...keys.map(([t,,,z]):V=>[t,z,0]));
  return (t:number):V=>{const [x,y]=xy(t);return [x,y,depth(t)[0]];};
}

export function torso(belt:Bone,lean:V,yaw:number,roll:number,stretch=.505) {
  const up=unit(lean);
  const z=unit(cross(angles(yaw).x,up));
  const right=cross(up,z);
  const c=Math.cos(roll),s=Math.sin(roll);
  return {p:move(belt.p,up,stretch),x:move(mul(right,c),up,s),y:move(mul(up,c),right,-s),z};
}

export function look(chest:Bone,yaw:number,pitch:number,roll:number,lean:V=[0,0,0]) {
  const skull=angles(yaw,pitch,roll);
  const base=at(chest,0,.076,.012);
  return bone(add(add(move(base,skull.y,.135),mul(skull.z,.03)),lean),skull);
}

/** The boot is authored at the ankle. Roll over the sole's front stud
 * without sliding the point of support on the surface. */
export const stud:V=[0,-.089,.166];
export function cleat(anchor:V,yaw:number,lift:number):Bone {
  const b=bone([0,0,0],angles(yaw,lift));
  b.p=sub(anchor,at(b,...stud));
  return b;
}

export function legs(belt:Bone,feet:Pair<Bone>,poles:Pair<V>):Pair<V> {
  const roots=hips(belt);
  const knee=(i:0|1)=>hinge(roots[i],feet[i].p,poles[i],.438,.435);
  return [knee(0),knee(1)];
}

/** Build the palette once per pose. Local +Y spans a bone, the transverse
 * axes have unit length so cuffs and seams never stretch in the long axis. */
export function articulate(body:Body,hand=1):Rig {
  const {belt,chest,head,shoes,knees,elbows,hands}=body;
  const shoulder=shoulders(chest), hip=hips(belt);
  const neck=segment(at(chest,0,.012,0),at(head,0,-.026,-.024),head.z);
  const bones:Bone[]=[belt,chest,head,neck];
  for(const i of [0,1] as const) {
    const foot=shoes[i],knee=knees[i];
    const pole=mix(belt.z,foot.z,.58);
    bones.push(segment(knee,hip[i],pole),segment(foot.p,knee,foot.z),foot);
  }
  for(const i of [0,1] as const) {
    const palm=hands[i],elbow=elbows[i],root=shoulder[i];
    const bend=sub(elbow,mix(root,palm.p,.5));
    const guide=len(bend)>.015 ? unit(bend) : chest.z;
    bones.push(segment(elbow,root,guide),segment(palm.p,elbow,guide),palm);
  }
  bones.push(body.bat??chest,body.fingers??hands[0],body.thumb??hands[1]);
  // Hip sockets let each leg blend into one continuous waistband. These
  // two local frames follow the legs when mirrored, unlike the shirt print.
  bones.push(bone(hip[0],belt),bone(hip[1],belt));
  const reflectPair=(pair:Pair<V>):Pair<V>=>[[pair[0][0]*hand,pair[0][1],pair[0][2]],[pair[1][0]*hand,pair[1][1],pair[1][2]]];
  return {
    bones:hand===1 ? bones : bones.map((b,i)=>mirror(b,hand,i<=Joint.Neck)),
    shoulders:reflectPair(shoulder),knees:reflectPair(knees),elbows:reflectPair(elbows),hips:reflectPair(hip),
  };
}

/** Keep the eyes on the ball without rotating the skull past the shoulder.
 * Retain the authored head tilt and pivot at the base of the neck. */
export function trackBall(rig:Rig,target:V,weight:number) {
  if(weight<=0)return;
  const b=rig.bones,head=b[Joint.Head];
  const aim=unit(sub(target,head.p),head.z);
  const delta=sub(aim,head.z);
  const z=unit(move(head.z,delta,weight*Math.min(.8,.52/Math.max(.001,len(delta)))));
  const x=unit(cross(head.y,z)),y=cross(z,x);
  const center=move(move(head.p,sub(y,head.y),.126),sub(z,head.z),.028);
  b[Joint.Head]=bone(center,{x,y,z});
  b[Joint.Neck]=segment(at(b[Joint.Chest],0,.012,0),at(b[Joint.Head],0,-.026,-.024),z);
}

/** Frame a fist around a rigid handle. The cuff faces the elbow even when
 * the back of the hand rotates over the front after extension. */
export function fist(point:V,handle:V,elbow:V,twist:number) {
  const b=axis(handle,sub(elbow,point));
  const c=Math.cos(twist), s=Math.sin(twist);
  return {p:point,x:move(mul(b.x,c),b.z,-s),y:b.y,z:move(mul(b.z,c),b.x,s)};
}

/** Rotate the thumb about its hinge, never about the centre of a mitt. */
export function closeThumb(mitt:Bone,angle:number) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return {p:at(mitt,-.044,-.047,0),x:move(mul(mitt.x,c),mitt.z,-s),y:mitt.y,z:move(mul(mitt.z,c),mitt.x,s)};
}
