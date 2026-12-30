import { FIELD, fenceDistanceAt } from '../baseball-physics';
import { koshien, koshienCover } from './koshien';
import { neighbourhood } from './koshien-city';
import { VenueMesh } from './venue-mesh';
import { BAGS } from '../field-defense';
import type { V } from './space';
import { moundHeight } from './windup';
import type { Venue } from '../game-settings';
import { schoolyard } from './schoolyard';
import { Ground } from './park-mesh';

type UV=[number,number];
const white:V=[1,1,1];

function parkBuffer() {
  const data:number[]=[];
  const vertex=(p:V,id:Ground,color:V,uv:UV)=>data.push(...p,id,...color,...uv);
  function quad(a:V,b:V,c:V,d:V,id:Ground,color=white,u=0,v=0,U=1,V=1){
    vertex(a,id,color,[u,v]);vertex(b,id,color,[U,v]);vertex(c,id,color,[U,V]);
    vertex(a,id,color,[u,v]);vertex(c,id,color,[U,V]);vertex(d,id,color,[u,V]);
  }
  return {quad,data};
}

/** Only the aerial tour needs to draw beyond the outside wall. */
export function buildCity(){
  const {quad,data}=parkBuffer();
  neighbourhood(new VenueMesh(quad));
  return new Float32Array(data);
}

/** The whole field shares one depth buffer, including the footprint of
 * the sloped mound and the elevated rubber. Texture coordinates on the
 * curved stand stay in world space when the replay camera moves. */
export function buildPark(venue:Venue='koshien') {
  const {quad,data}=parkBuffer();
  const floor=(x:number,z:number,y=0):V=>[x,y,z];
  const rectangle=(x:number,z:number,dx:number,dz:number,y:number,id:Ground,c=white)=>{
    quad(floor(x,z,y),floor(x+dx,z,y),floor(x+dx,z+dz,y),floor(x,z+dz,y),id,c);
  };
  const painted=(x:number,z:number,dx:number,dz:number,w:number)=>{
    const scale=w*.5/Math.max(.001,Math.hypot(dx,dz));
    const r=-dz*scale,t=dx*scale;
    quad([x-r,.006,z-t],[x+r,.006,z+t],[x+dx+r,.006,z+dz+t],[x+dx-r,.006,z+dz-t],Ground.White);
  };
  const box=(x:number,z:number,rx:number,rz:number,y:number,h:number,tint:V)=>{
    rectangle(x-rx,z-rz,rx*2,rz*2,y+h,Ground.Solid,tint);
    for(const s of [-1,1]) {
      const face:V=[tint[0]*.71,tint[1]*.68,tint[2]*.67];
      quad([x-rx,y,z+s*rz],[x+rx,y,z+s*rz],[x+rx,y+h,z+s*rz],[x-rx,y+h,z+s*rz],Ground.Solid,face);
      quad([x+rx*s,y,z-rz],[x+rx*s,y,z+rz],[x+rx*s,y+h,z+rz],[x+rx*s,y+h,z-rz],Ground.Solid,face);
    }
  };
  // Surround every camera, including a high view over the backstop.
  for(let i=0;i<24;i++){
    const sky=(j:number,y:number):V=>[239*Math.sin(j*Math.PI/12),y,239*Math.cos(j*Math.PI/12)];
    quad(sky(i,-117),sky(i+1,-117),sky(i+1,237),sky(i,237),Ground.Sky);
    // Close the top when the ball camera tilts above the floodlights.
    const zenith:V=[0,237,0];
    quad(sky(i,237),sky(i+1,237),zenith,zenith,Ground.Sky);
  }
  if(venue==='school')rectangle(-194,-194,388,393,-.001,Ground.Dirt);
  else rectangle(-70,-20,140,139,-.001,Ground.Dirt);
  const hill=(a:number,r:number):V=>{
    const x=Math.cos(a)*r,z=FIELD.MOUND_TO_PLATE-.35+Math.sin(a)*r;
    return [x,moundHeight(x,z)+.001,z];
  };
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24,b=a+Math.PI/24;
    for(let k=0;k<14;k++){
      const r=k*.2;
      quad(hill(a,r),hill(b,r),hill(b,r+.2),hill(a,r+.2),Ground.Bank);
    }
  }
  box(0,FIELD.MOUND_TO_PLATE,.305,.076,.186,.008,[.959,.913,.834]);
  const plate=(y:number,k:number,shade:V)=>{
    rectangle(-.216*k,-.13*k,.432*k,.216*k,y,Ground.Solid,shade);
    quad([-.216*k,y,-.13*k],[.216*k,y,-.13*k],[0,y,-.346*k],[0,y,-.346*k],Ground.Solid,shade);
  };
  plate(.008,1.063,[.32,.215,.169]);
  plate(.013,1,[.999,.963,.894]);
  for(const s of [-1,1]) {
    // Home plate, batter's boxes, foul line and coach's boxes.
    for(const x of [.363,1.536]) painted(s*x,-1.02,0,1.857,.034);
    for(const z of [-1.02,.837]) painted(s*.363,z,1.173*s,0,.039);
    if(venue!=='school')painted(s*.55,-1.02,0,-1.55,.04);
    const end=fenceDistanceAt(45,venue)*Math.SQRT1_2-.9;
    painted(s*.95,.837,end*s,end,.078);
    for (const d of [14,20]) painted(s*(d+6),d-6,-1.35*s,1.35,.074);
    painted(s*18.65,9.35,6*s,6,.074);
  }
  if(venue!=='school')painted(-.57,-2.57,1.14,0,.04);
  painted(10.31,9.06,9.67,9.67,.071);
  painted(10.31,9.06,-.63,.63,.071);
  for(const bag of BAGS.slice(1,4)){
    const b=(a:number,y:number):V=>[bag.x+.302*Math.cos(a),y,bag.z+.302*Math.sin(a)];
    for(let j=0;j<4;j++){
      const a=j*Math.PI/2,d=a+Math.PI/2;
      quad(b(a,0),b(d,0),b(d,.098),b(a,.098),Ground.Solid,[.82,.722,.628]);
    }
    quad(b(0,.098),b(Math.PI/2,.098),b(Math.PI,.098),b(Math.PI*1.5,.098),Ground.Solid);
  }
  if(venue==='school') schoolyard(quad);
  else koshien(quad,venue);
  // The tracking lens is inside the press tier. Stop before the roof
  // and its trusses, keeping the entire seating bowl in the same draw.
  const flightCount=data.length/9;
  if(venue!=='school')koshienCover(quad);
  return {vertices:new Float32Array(data),flightCount};
}
