/** Metres. X heads towards first base, Y points up, Z goes from home to centre. */
export type V = [x:number, y:number, z:number];
export interface Basis { x:V; y:V; z:V }
export interface Bone extends Basis { p:V }
export const X:V=[1,0,0], Y:V=[0,1,0], Z:V=[0,0,1];
export const ID:Basis={x:X,y:Y,z:Z};
export const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const mul=(a:V,s:number):V=>[a[0]*s,a[1]*s,a[2]*s];
export const move=(a:V,b:V,s:number):V=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
export const mix=(a:V,b:V,t:number):V=>move(a,sub(b,a),t);
export const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const len=(a:V)=>Math.sqrt(dot(a,a));
export const unit=(a:V,fallback=Y):V=>{const m=len(a); return m<1e-7?fallback:mul(a,1/m);};
export const reflect=(a:V,h:number):V=>[h*a[0],a[1],a[2]];
export const rotate=(b:Basis,v:V):V=>move(move(mul(b.x,v[0]),b.y,v[1]),b.z,v[2]);
export const at=(b:Bone,x:number,y:number,z:number):V=>move(move(move(b.p,b.x,x),b.y,y),b.z,z);
export const bone=(p:V,b:Basis=ID):Bone=>({p,x:b.x,y:b.y,z:b.z});

/** Pitch inclines the face towards the ground. Roll raises the right shoulder. */
export function angles(yaw:number, pitch=0, roll=0):Basis {
  const a=Math.cos(yaw), b=Math.sin(yaw), c=Math.cos(pitch), d=Math.sin(pitch);
  const x:V=[a,0,-b], y:V=[b*d,c,a*d], z:V=[b*c,-d,a*c];
  if(!roll) return {x,y,z};
  const s=Math.sin(roll), t=Math.cos(roll);
  return {x:move(mul(x,t),y,s), y:move(mul(y,t),x,-s), z};
}

/** Rotate a frame about a fixed world-space axis. The orientation stays
 * orthogonal even for a mirrored throw or an arbitrary point in a replay. */
export function spinAround(b:Basis,axis:V,angle:number):Basis {
  const n=unit(axis),s=Math.sin(angle),c=Math.cos(angle);
  const turn=(v:V)=>move(move(mul(v,c),cross(n,v),s),n,dot(v,n)*(1-c));
  return {x:turn(b.x),y:turn(b.y),z:turn(b.z)};
}

export function axis(up:V,forward:V):Basis {
  const y=unit(up);
  const x=unit(cross(y,forward),Math.abs(y[0])<.8?unit(cross(y,X)):unit(cross(y,Z)));
  return {x,y,z:cross(x,y)};
}

/** Rig a segment along its local Y. The unit interval spans the endpoints. */
export function segment(start:V,end:V,pole:V):Bone {
  const vector=sub(end,start);
  const b=axis(vector,pole);
  return {p:start,x:b.x,y:vector,z:b.z};
}

/** A smooth two-link solve. The upper and lower lengths stay fixed to within
 * a few millimetres near extension. The pole is relative to the shoulder. */
export function hinge(root:V,tip:V,pole:V,upper:number,lower:number,soften=true):V {
  const delta=sub(tip,root), d=Math.max(.001,len(delta)), forward=mul(delta,1/d);
  const perp=move(pole,forward,-dot(pole,forward));
  const bend=unit(perp,unit(cross(forward,Math.abs(forward[2])<.9?Z:X)));
  const length=Math.max(Math.abs(upper-lower)+.005,d);
  const along=.5*(length+(upper*upper-lower*lower)/length);
  const r2=upper*upper-along*along;
  const radius=soften ? Math.sqrt(.5*(r2+Math.sqrt(r2*r2+.000012))) : Math.sqrt(Math.max(0,r2));
  return move(move(root,forward,along),bend,radius);
}

/** Change between right and left hands only after solving the whole figure.
 * Keep a positive basis for the trunk and head so the lettering reads normally. */
export function mirror(b:Bone,h:number,keepText=false):Bone {
  if(h===1) return b;
  return {p:reflect(b.p,h),x:reflect(mul(b.x,keepText?h:1),h),y:reflect(b.y,h),z:reflect(b.z,h)};
}
