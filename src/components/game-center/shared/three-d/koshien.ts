import { fenceDistanceAt, fenceHeight } from '../baseball-physics';
import type { Venue } from '../game-settings';
import { Ground as G, type Quad } from './park-mesh';
import { SIGN, signUV } from './koshien-signs';
import { type V, len, mix, move, sub, unit } from './space';
import { VenueMesh } from './venue-mesh';
import { canopy, scoreboard, tower } from './koshien-landmarks';

const green:V=[.034,.196,.153],teal:V=[.117,.352,.297],gold:V=[1,.762,.152];
const grey:V=[.56,.59,.59],pale:V=[.76,.77,.75],white:V=[1,1,1];
const pole=24;

/** One half of the fence from centre to the backstop. The exact wall
 * intersections used in play are also vertices in the rendered bowl. */
function contour(venue:Venue) {
  const points:V[]=[];
  for(let i=0;i<=pole;i++) {
    const angle=i*45/pole,a=angle*Math.PI/180,r=fenceDistanceAt(angle,venue);
    points.push([r*Math.sin(a),0,r*Math.cos(a)]);
  }
  const curve=(b:V,c:V,d:V,n:number)=>{
    const a=points[points.length-1];
    for(let i=1;i<=n;i++){
      const t=i/n,A=mix(a,b,t),B=mix(b,c,t),C=mix(c,d,t);
      points.push(mix(mix(A,B,t),mix(B,C,t),t));
    }
  };
  const p=points[pole][0];
  curve([p-.35,0,p-9],[62,0,51],[55,0,43],7);
  curve([49,0,36],[20,0,-5],[10,0,-15.3],16);
  curve([7,0,-18.28],[4,0,-18.29],[0,0,-18.29],4);
  return points;
}

function stands(m:VenueMesh,venue:Venue,side:number){
  const points=contour(venue),last=points.length-1,H=fenceHeight(venue);
  const normals=points.map((_,i):V=>{
    if(!i||i===last)return [0,0,i?-1:1];
    const d=sub(points[Math.min(last,i+2)],points[Math.max(0,i-2)]);
    return unit([-d[2],0,d[0]]);
  });
  const pos=(i:number,y:number,out:number):V=>{
    const [x,,z]=move(points[i],normals[i],out);
    return [side*x,y,z];
  };
  const arc=[0,0,0];
  for(let i=0;i<last;i++){
    const a=(y:number,out=0)=>pos(i,y,out),b=(y:number,out=0)=>pos(i+1,y,out);
    const face=(y:number,h:number,offset:number,tint:V,id=G.Building)=>{
      m.quad(a(y+h,offset),b(y+h,offset),b(y,offset),a(y,offset),id,tint);
    };
    function plaque(id:number,y:number,h:number,out:number,material=G.Fascia,from=0,to=1){
      const uv=side>0?signUV(id,from,to):signUV(id,1-from,1-to);
      m.quad(a(y+h,out),b(y+h,out),b(y,out),a(y,out),material,white,...uv);
    }
    const fair=i<pole,plate=i>=last-4,dugout=i>=38&&i<43;
    const top=fair?H:plate?1.62:1.42;
    if(fair){
      // Three to four metre padded sections share the same lettering.
      const id=i===0?SIGN.centre:i>=pole-2&&venue!=='night'?SIGN.foul:
        (Math.floor((i-1)/3)+(side>0?5:0))%10;
      const n=i===0?2:i>=pole-2?2:3,k=i===0?1:(i-1)%3;
      plaque(id,0,H,0,G.Fence,k/n,(k+1)/n);
      m.quad(a(.008,-4.78),b(.008,-4.78),b(.008),a(.008),G.Track);
      m.net(a(0,.15),b(0,.15),H+1.33,H,.091,0,green);
      m.beam(a(H+1.33,.15),b(H+1.33,.15),.064,teal);
      m.beam(a(H,.15),a(H+1.33,.15),.063,teal);
    }else{
      face(0,top,0,green,plate?G.Rear:G.Building);
      if(dugout){
        face(1.4,1.72,.47,[.032,.085,.091]);
        m.quad(a(3.14,-.36),b(3.14,-.36),b(3.14,3.08),a(3.14,3.08),G.Building,teal);
        face(2.81,.38,-.36,teal);
        m.beam(a(1.37,.08),a(3.12,.08),.081,teal);
      }
      if(plate){
        // Leave a quiet area behind the strike zone on the mound camera.
        if(i<=last-3)plaque(SIGN.press,.57,.88,-.055,G.Fascia,i===last-3?.5:0,i===last-3?1:.5);
        m.net(a(top),b(top),14.6,top,.049,0,[.09,.14,.15]);
      }
    }
    m.beam(a(top),b(top),.119,teal);
    m.quad(a(top),b(top),b(top,1.59),a(top,1.59),G.Building,green);
    const firstRow=plate?1.64:3.46;
    face(top,firstRow-top,1.58,green);

    // Contiguous runs of seating and two open cross aisles. Keep the
    // horizontal texture pitch constant as the bowl widens round the bends.
    for(let j=0;j<3;j++){
      const near=1.6+11.4*j,far=near+10.38,y=j===0?firstRow:3.46+4.97*j,hi=7.9+4.97*j;
      const u=arc[j],U=u+.5*(len(sub(b(hi,far),a(hi,far)))+len(sub(b(y,near),a(y,near))))/19;
      arc[j]=U;
      const shade=plate&&j===0?.49:i>34&&j===2?.53:i>34&&j===1?.75:1;
      const alps=i>=24&&i<35;
      const tint:V=alps?(side>0?[.98,.77,.79]:[.73,.84,1]):[shade,shade,shade];
      if(i<3&&j<=1) {
        m.quad(a(hi,far),b(hi,far),b(y,near),a(y,near),G.Building,green);
      } else {
        m.quad(a(hi,far),b(hi,far),b(y,near),a(y,near),G.Stands,tint,u,0,U,1);
      }
      if(i===last-5&&j===0)m.quad(b(y,near),b(hi,far),b(hi,far),b(1.64,near),G.Building,green);
      m.quad(a(hi,far),b(hi,far),b(hi,far+1.02),a(hi,far+1.02),G.Building,grey);
      face(hi,.56,far+1.01,green);
      face(hi,.42,far,teal);
      if(j<2&&i%4===2){
        face(hi,1.78,far+.99,[.077,.14,.15]);
        face(hi+1.7,.36,far+.94,grey);
      }
      if(j===0&&alps){
        plaque(side>0?SIGN.ribbon:SIGN.school,hi-.53,1.22,far-1.38,G.Fascia,(i%2)*.5,(i%2+1)*.5);
      }
    }
    m.quad(a(.022,1.6),b(.022,1.6),b(.022,39.2),a(.022,39.2),G.Street);
    face(0,18.36,35.82,grey,G.Terrace);
    face(0,15.4,35.91,teal,G.Ivy);
    m.quad(a(18.36,34.8),b(18.36,34.8),b(18.36,35.86),a(18.36,35.86),G.Building,pale);
    if(i>=3&&i<33){
      const j=i-3;
      const id=10+(Math.floor(j/2)+(side>0?4:0))%10;
      const h=[2.22,2.32,2.22,2.65,2.3][Math.floor(j/2)%5];
      plaque(id,18.84,h,35.25,G.Fascia,(j%2)*.5,(j%2+1)*.5);
      face(18.84,h,35.38,grey);
      m.beam(a(18.3,35.4),a(18.9+h,35.4),.103,grey);
    }
  }
  const post=(y:number)=>pos(pole,y,0);
  m.beam(post(H),post(18.47),.165,gold,8,.12);
  const wing=(y:number)=>move(post(y),[-side,0,1],.89);
  m.net(post(0),wing(0),18.35,4.27,.1,0,gold);
  m.beam(wing(4.27),wing(18.37),.057,gold);
  for(let i=0;i<9;i++)m.beam(post(4.27+1.76*i),wing(4.27+1.76*i),.052,gold);
}

/** All static geometry shares the park's single buffer and draw call. */
export function koshien(quad:Quad,venue:Venue){
  const m=new VenueMesh(quad);
  for(const side of [-1,1]){
    stands(m,venue,side);
    const ad=side<0?SIGN.towerLeft:SIGN.towerRight;
    tower(m.rotated(side*53.5,138,-side*.38),ad);
    tower(m.rotated(side*97.5,59,-side*1.12),ad);
  }
  scoreboard(m);
  m.finish();
}

export function koshienCover(quad:Quad){
  const m=new VenueMesh(quad);
  for(const side of [-1,1]){
    canopy(m,side);
    const ad=side<0?SIGN.towerLeft:SIGN.towerRight;
    tower(m.rotated(side*53.3,-14,-side*2.31),ad,true);
  }
  m.finish();
}
