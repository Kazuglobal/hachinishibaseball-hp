import { Ground as G } from './park-mesh';
import type { V } from './space';
import type { VenueMesh } from './venue-mesh';

/** A low, sunlit city beyond the stands. Keep the expressway and city
 * blocks fixed in world space so the aerial view can orbit the stadium. */
export function neighbourhood(m:VenueMesh){
  const paint:V=[.66,.68,.69],shade:V=[.3,.35,.38];
  const lane=(z:number,y:number,depth:number)=>{
    m.quad([-186,y,z],[186,y,z],[186,y,z+depth],[-186,y,z+depth],G.Street);
  };
  // The envelope of the urban block is outside the playing surface.
  m.quad([-475,-.041,-465],[475,-.041,-465],[475,-.041,470],[-475,-.041,470],G.Street);
  for(const z of [-81,-72]){
    m.box(0,8,z,370,1.8,8.8,paint);
    lane(z-4.1,9.82,8.2);
    for(const t of [-1,1])m.box(0,9.8,z+t*4.25,370,.95,.25,paint);
    for(let i=-9;i<=9;i++)m.box(i*19,0,z,2.4,8,3.9,shade);
  }
  let seed=114;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(let row=-10;row<=13;row++){
    for(let col=-13;col<=13;col++){
      const x=col*20,z=row*21;
      if(Math.abs(x)<112 && z<167 && z>-100 && Math.abs(x)<z+98 && Math.abs(x)+z<225)continue;
      if(Math.abs(z+76)<20||random()<.186)continue;
      const w=8+8*random(),d=9+8*random(),h=4+Math.floor(6*random())*2.8;
      const tint=.47+random()*.44, cool=random();
      const roof:V=random()<.28?[.31,.395,.44]:[tint+.03,tint,tint*.93];
      m.box(x,h,z,w+.34,.76,d+.3,roof);
      const shadow:V=[.227,.258,.281];
      const a:V=[x-w*.5,.06,z+d*.5],b:V=[x+w*.5,.06,z+d*.5],e:V=[x+w*.5,.06,z-d*.5];
      const project=([x,y,z]:V):V=>[x+.61*h,y,z+.466*h];
      m.quad(a,b,project(b),project(a),G.Building,shadow);
      m.quad(b,e,project(e),project(b),G.Building,shadow);
      for(const s of [-1,1]){
        const X=x+s*w/2,Z=z+s*d/2;
        m.quad([x-w/2,h,Z],[x+w/2,h,Z],[x+w/2,0,Z],[x-w/2,0,Z],G.City,[tint,tint*.96,(.79+cool*.22)*tint],0,0,Math.round(w/2.16),Math.round(h/3));
        m.quad([X,h,z-d/2],[X,h,z+d/2],[X,0,z+d/2],[X,0,z-d/2],G.City,[.61*tint,.65*tint,.67*tint],0,0,Math.round(d/2.25),Math.round(h/3));
      }
      if(cool>.41)m.box(x+1,h+.76,z-2,w*.28,1.6,3.5,cool>.65?paint:shade);
    }
  }
}
