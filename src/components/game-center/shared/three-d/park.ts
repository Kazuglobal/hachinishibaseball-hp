import { FIELD, fenceDistanceAt } from '../baseball-physics';
import { step } from '../motion-curve';
import { BAGS } from '../field-defense';
import type { V } from './space';
import { moundHeight } from './windup';
import type { Venue } from '../game-settings';
import { schoolyard } from './schoolyard';
import { Ground } from './park-mesh';

type UV=[number,number];
const white:V=[1,1,1];

/** The whole field shares one depth buffer, including the footprint of
 * the sloped mound and the elevated rubber. Texture coordinates on the
 * curved stand stay in world space when the replay camera moves. */
export function buildPark(venue:Venue='night') {
  const data:number[]=[];
  const vertex=(p:V,id:Ground,color:V,uv:UV)=>data.push(...p,id,...color,...uv);
  function quad(a:V,b:V,c:V,d:V,id:Ground,color=white,u=0,v=0,U=1,V=1){
    vertex(a,id,color,[u,v]);vertex(b,id,color,[U,v]);vertex(c,id,color,[U,V]);
    vertex(a,id,color,[u,v]);vertex(c,id,color,[U,V]);vertex(d,id,color,[u,V]);
  }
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
  rectangle(-194,-194,388,393,-.001,Ground.Dirt);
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
    const end=venue==='school'?fenceDistanceAt(45,venue)*Math.SQRT1_2-.9:72;
    painted(s*.95,.837,end*s,end,.078);
    for (const d of [14,20]) painted(s*(d+6),d-6,-1.35*s,1.35,.074);
    painted(s*18.65,9.35,6*s,6,.074);
  }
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
  if(venue==='school') {
    schoolyard(quad);
    return new Float32Array(data);
  }
  const wall=(a:number,y:number,offset=0):V=>{
    const r=fenceDistanceAt(a)+offset,t=a*Math.PI/180;
    return [Math.sin(t)*r,y,Math.cos(t)*r];
  };
  for(let a=-90;a<90;a+=2) {
    const top=FIELD.FENCE_HEIGHT;
    quad(wall(a,0,-5.2),wall(a+2,0,-5.2),wall(a+2,.01),wall(a,.01),Ground.Track);
    quad(wall(a,0),wall(a+2,0),wall(a+2,top),wall(a,top),Ground.Fence);
    quad(wall(a,top),wall(a+2,top),wall(a+2,top+.125),wall(a,top+.125),Ground.Solid,[.988,.805,.338]);
    // Continue the panorama around both wings at a constant texel density.
    const wing=a<-14||a>=14;
    const ua=.5+a/28;
    quad(wall(a,13.92,1),wall(a+2,13.92,1),wall(a+2,2.84,1),wall(a,2.84,1),
      wing?Ground.Wing:Ground.Stands,white,ua,0,ua+2/28,.816);
  }
  // Metal canopy, service rail and floodlights. These stand apart from
  // the spectator tiers so the roof has parallax when orbiting a player.
  const canopy=(edge:(y:number,depth:number)=>V,other:(y:number,depth:number)=>V)=>{
    const band=(bottom:number,top:number,depth:number,c:V)=>
      quad(edge(bottom,depth),other(bottom,depth),other(top,depth),edge(top,depth),Ground.Roof,c);
    quad(edge(.022,-1.36),other(.022,-1.36),other(.419,2),edge(.419,2),Ground.Roof,[.108,.152,.228]);
    band(.005,.307,-1.36,[.077,.134,.201]);
    band(.289,.348,-1.36,[.491,.563,.627]);
    band(-.17,-.013,-.13,[.175,.241,.282]);
    band(-.054,-.011,-.15,[.694,.744,.716]);
  };
  const floodlights=(center:V,side:V,width:number,height:number)=>{
    const p=(x:number,y:number):V=>[center[0]+side[0]*x,center[1]+y,center[2]+side[2]*x];
    const steel:V=[.305,.375,.455];
    const bar=(x:number,z:number,y:number,Y:number,r=.05)=>
      quad(p(x-r,y),p(x+r,y),p(z+r,Y),p(z-r,Y),Ground.Roof,steel);
    for(const s of [-1,1]){
      bar(s*.615,s*.615,-4.87,-.09,.068);
      for(let j=0;j<4;j++)bar(s*.591,-s*.591,-4.8+j*1.19,-3.63+j*1.19,.038);
    }
    const a=width/2;
    quad(p(-a,-.1),p(a,-.1),p(a,height+.12),p(-a,height+.12),Ground.Roof,[.219,.284,.381]);
    quad(p(-a+.071,0),p(a-.071,0),p(a-.071,height),p(-a+.071,height),Ground.Lamps);
  };
  // Second tier behind home plate and around the dugouts.
  for(let i=-24;i<24;i++) {
    const a=i*Math.PI/48,b=(i+1)*Math.PI/48;
    const rear=(t:number,y:number,r=17.6):V=>[-r*Math.sin(t),y,-r*Math.cos(t)];
    canopy((y,r)=>rear(a,9+y,18.1+r),(y,r)=>rear(b,9+y,18.1+r));
    const u=.5+a*1.736;
    const dv=(b-a)*1.736;
    quad(rear(a,4.44),rear(b,4.44),rear(b,0),rear(a,0),Ground.Rear,[.96,1,.96],u,0,u+dv,1);
    quad(rear(a,9,18.1),rear(b,9,18.1),rear(b,4.4,18.1),rear(a,4.4,18.1),Ground.Tier,[.64,.74,.85],u,.04,u+dv,.66);
    quad(rear(a,4.38),rear(b,4.38),rear(b,4.54),rear(a,4.54),Ground.Tier,[.28,.38,.42],.12,.64,.39,.66);
  }
  for(const s of [-1,1]){
    const pole=wall(45*s,0,-.15);
    box(pole[0],pole[2],.112,.112,0,21,[.99,.812,.126]);
    floodlights([s*13.82,11.4,-15.12],[.965,0,.261*s],5.56,1.643);
    floodlights([s*68.15,9.65,49.1],[-s*.381,0,.924],6.43,1.92);
    // The upper deck descends as it approaches the foul pole.
    const side=(t:number,y:number,r=0):V=>[s*(17.6+t+.707*r),y,t-.707*r];
    const low=(t:number)=>5.81-2.19*step(24,57.6,t);
    const high=(t:number)=>9.51-5.74*step(27,57.6,t);
    for(let i=0;i<7;i++){
      const a=i*9.6,b=a+9.6;
      quad(side(a,low(a)),side(b,low(b)),side(b,0),side(a,0),Ground.Rear,[1,.97,.95],.064,0,.87,1);
      quad(side(a,high(a)),side(b,high(b)),side(b,low(b)),side(a,low(a)),Ground.Tier,[.78,.82,.866],.52,.06,.936,.673);
      canopy((y,r)=>side(a,high(a)+y,r),(y,r)=>side(b,high(b)+y,r));
    }
  }
  // Centre-field display is a separate surface. Score updates only change its texture.
  quad([-8.62,5.61,114.94],[8.62,5.61,114.94],[8.62,3.61,114.94],[-8.62,3.61,114.94],Ground.Board);
  quad([-4.44,7.01,115.1],[4.44,7.01,115.1],[4.44,5.61,115.1],[-4.44,5.61,115.1],Ground.Fascia);
  for(const side of [-1,1]) {
    box(side*8.68,115,.069,.084,3.59,2.06,[.054,.126,.168]);
    box(side*5.92,116.1,.03,.03,3.2,4.85,[.644,.689,.705]);
    const start=side*5.92;
    for(let i=0;i<8;i++){
      const flag=(t:number,y:number):V=>[start+t*.18,y+.071*Math.sin(1.106*t),116.1+.143*Math.sin(.731*t)];
      const piece=(top:number,bottom:number,color:V)=>
        quad(flag(i,top),flag(i+1,top),flag(i+1,bottom),flag(i,bottom),Ground.Fascia,color,-1,0,-1,0);
      const color:V=side<0?[.824,.814,.776]:[.694,.143,.189];
      piece(7.99,7.712,color);
      piece(7.712,7.531,side<0?[.122,.19,.362]:[.918,.878,.857]);
      piece(7.531,7.265,color);
    }
  }
  return new Float32Array(data);
}
