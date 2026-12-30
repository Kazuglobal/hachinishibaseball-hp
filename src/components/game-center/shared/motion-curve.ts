import { clamp, lerp } from './baseball-physics';

export type Point = [number, number];
export type Pair = [Point, Point];
export const step = (from:number, to:number, time:number) => {
  const u = clamp((time-from)/(to-from),0,1);
  return u*u*(3-2*u);
};
export const offset = ([x,y]:Point, dx:number, dy:number):Point => [x+dx,y+dy];

/** Shape-preserving cubic Hermite. The slope on either side of a key is
 * shared. Constant intervals (especially planted cleats) stay exactly still.
 * Compile the non-uniform keys once, outside the animation loop. */
export function curve(...keys:[time:number,x:number,y:number][]) {
  const last=keys.length-1;
  function slope(i:number,d:1|2) {
    if (!i || i===last) return 0;
    const a=keys[i-1], b=keys[i], c=keys[i+1];
    const left=b[0]-a[0], right=c[0]-b[0];
    const v0=(b[d]-a[d])/left, v1=(c[d]-b[d])/right;
    return v0*v1<=0 ? 0 : 3*(left+right)/((left+2*right)/v0+(right+2*left)/v1);
  }
  const velocity=keys.map((_,i):Point=>[slope(i,1),slope(i,2)]);
  return (t:number):Point=>{
    if (t<=keys[0][0]) return [keys[0][1],keys[0][2]];
    if (t>=keys[last][0]) return [keys[last][1],keys[last][2]];
    let k=0;
    while(t>keys[k+1][0]) ++k;
    const a=keys[k], b=keys[k+1], span=b[0]-a[0];
    const u=(t-a[0])/span, f=u*u*(3-2*u);
    const first=span*u*(1-u)*(1-u), second=span*u*u*(1-u);
    return [
      lerp(a[1],b[1],f)+first*velocity[k][0]-second*velocity[k+1][0],
      lerp(a[2],b[2],f)+first*velocity[k][1]-second*velocity[k+1][1],
    ];
  };
}

/** Allow foreshortening, but not an elbow floating beyond either arm segment. */
export function elbow(shoulder: Point, hand: Point, hint: Point, radius: number): Point {
  const center:Point = [(shoulder[0]+hand[0])*.5,(shoulder[1]+hand[1])*.5];
  const dx = hint[0]-center[0], dy = hint[1]-center[1];
  const ax = center[0]-shoulder[0], ay = center[1]-shoulder[1];
  const dot = Math.abs(dx*ax + dy*ay), length2 = dx*dx + dy*dy;
  const room = Math.max(0, radius*radius - ax*ax - ay*ay);
  if (length2 < .0001 || !room) return center;
  // A hard min at the reach limit introduced a crease in the elbow path.
  // Roll into the bound before the arm becomes fully extended.
  const extent = (Math.sqrt(dot*dot + room*length2) - dot) / length2;
  const f = extent / Math.pow(1 + extent**8, 1/8);
  return offset(center, dx*f, dy*f);
}
