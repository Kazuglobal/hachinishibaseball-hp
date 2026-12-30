import { Ground as G } from './park-mesh';
import { SIGN, signUV } from './koshien-signs';
import { type V, mix, move, Y } from './space';
import { VenueMesh } from './venue-mesh';

const steel:V=[.47,.53,.57],black:V=[.055,.082,.12],silver:V=[.81,.84,.86];
const bottle:V=[.046,.172,.151],teal:V=[.096,.32,.27];
const white:V=[1,1,1];

/** Face in local XY, viewed from -Z. */
function panel(m:VenueMesh,x:number,y:number,z:number,w:number,h:number,id:number){
  m.quad([x-w/2,y+h,z],[x+w/2,y+h,z],[x+w/2,y,z],[x-w/2,y,z],G.Fascia,white,...signUV(id));
}

function flag(m:VenueMesh,x:number,y:number,z:number,id:number){
  const size=x===0?1:.74;
  m.beam([x,y,z],[x,y+7.1*size,z],.056,silver);
  const edge=(i:number,dy:number):V=>[x+i*.59*size,y+size*(6.98-.08*i+.12*Math.sin(i)+dy),z+.28*Math.sin(1.4*i)];
  for(let i=0;i<6;i++){
    m.quad(edge(i,0),edge(i+1,0),edge(i+1,-2.24),edge(i,-2.24),G.Fascia,white,...signUV(id,i/6,(i+1)/6));
  }
}

/** Centre-field batter's eye, video screen, clock tower and flagstaffs. */
export function scoreboard(m:VenueMesh) {
  m.box(0,0,124,19.6,7.85,9.9,bottle);
  m.box(0,7.8,123.7,20.7,.55,10.85,teal);
  m.box(0,8.35,124,20.1,.1,10.2,[.25,.52,.4]);
  for(const d of [-1,1]){
    panel(m,8.72*d,3.23,119,1.7,4.27,SIGN.eye);
    m.beam([d*10,8.1,119],[d*12.8,13.1,138.8],.16,steel);
    m.box(d*14.85,5.5,143,2.2,11,5,black);
  }
  m.box(0,8.6,142,32.6,17.85,5.5,black);
  m.box(0,26.45,142,33.2,.37,6,steel);
  m.box(0,8.69,136.75,23,4.32,5.6,bottle);
  panel(m,0,9.46,133.90,14.86,3.22,SIGN.stadium);
  m.box(0,13,139,31.6,13,.67,[.024,.047,.078]);
  // The live score strip reuses the match canvas, not a baked image.
  panel(m,0,20.35,138.595,20,4.37,SIGN.headline);
  m.quad([-14,19.7,138.58],[14,19.7,138.58],[14,15.4,138.58],[-14,15.4,138.58],G.Board);
  m.box(0,26.82,142,6.3,5.65,4.6,black);
  m.box(0,32.45,142,6.98,.38,5,black);
  panel(m,0,26.85,139.62,5.5,5.5,SIGN.clock);
  flag(m,0,32.82,142,SIGN.flag);
  for(const d of [-1,1]){
    flag(m,9.5*d,26.8,142,SIGN.crest);
    m.beam([15.7*d,26.8,142],[15.7*d,30.8,142],.055,steel);
  }
}

/** Open lattice masts outside the stands. The reverse side of the lamp
 * array has its own catwalk, visible from the high outfield camera. */
export function tower(m:VenueMesh,ad:number,roof=false){
  const top=roof?34:44;
  if(roof){
    for(const s of [-1,1]){
      m.box(s*8,20,0,.45,11,.56,steel);
      m.beam([s*8,30,0],[s*8,21.5,4],.3,silver);
    }
  }else{
    const leg=(i:number,h:number):V=>[(i<2?-1:1)*(3-h*.029),h,(i%2?-1:1)*(2.7-h*.027)];
    for(let i=0;i<4;i++){
      const next=i^((i===0||i===3)?1:2);
      m.beam(leg(i,3),leg(i,39),.245,steel);
      for(let h=13;h<39;h+=5){
        m.beam(leg(i,h),leg(next,h),.105,silver);
        m.beam(leg(i,h),leg(next,h+5),.092,steel);
        m.beam(leg(next,h),leg(i,h+5),.092,steel);
      }
    }
    m.box(0,20,-2.25,5.15,11.1,.43,steel);
    panel(m,0,20.06,-2.51,5,11,ad);
  }
  const width=roof?23:16.8,h=roof?3.1:5.6,r=width/2;
  m.box(0,top-h,0,width,h,1.24,[.21,.26,.3]);
  m.quad([-r,top,-.67],[r,top,-.67],[r,top-h,-.67],[-r,top-h,-.67],G.Lamps,white,0,0,roof?32:22,roof?4:7);
  m.box(0,top-h-.38,.2,width+.7,.38,2.3,steel);
  for(let i=-4;i<=4;i++){
    m.box(i*width/8,top-h,.77,.13,h,.2,steel);
    m.box(i*width/8,top-h,.88,.1,1,.95,steel);
  }
  m.box(0,top-h+1,1.35,width,.11,.11,silver);
  m.box(0,top,-.12,width+.2,.18,1.6,silver);
}

/** The folded silver canopy over the infield stands. Follow angular
 * eaves on both edges so that the overhang is open towards home. */
export function canopy(m:VenueMesh,side:number){
  const edge:V[]=[[0,26,-25],[12.3,26,-25],[57.4,26,23],[61.5,26,30]];
  const back:V[]=[[0,22,-57],[23,22,-57],[80.8,22,4.6],[87,22,18]];
  const dark:V=[.15,.22,.226];
  for(let j=0;j<3;j++){
    const spans=[3,13,2][j];
    for(let i=0;i<spans;i++){
      const at=(t:number,v:number,y=0):V=>{
        const a=mix(edge[j],edge[j+1],(i+t)/spans),b=mix(back[j],back[j+1],(i+t)/spans);
        const p=mix(a,b,v);
        return [side*p[0],p[1]+y,p[2]];
      };
      m.quad(at(0,0),at(1,0),at(1,1),at(0,1),G.Roof,silver);
      m.quad(at(0,0,-.22),at(1,0,-.22),at(1,1,-.22),at(0,1,-.22),G.Roof,[.32,.39,.43]);
      const sheet=(j!==1||i>1&&i<11);
      if(sheet)m.quad(at(.05,.46,.05),at(.95,.46,.05),at(.95,.9,.05),at(.05,.9,.05),G.Solar);
      m.quad(at(0,0),at(1,0),at(1,0,-1.23),at(0,0,-1.23),G.Tier,steel);
      m.quad(at(0,1),at(1,1),at(1,1,-5.4),at(0,1,-5.4),G.Tier,steel);
      m.beam(at(0,0,-1.44),at(0,1,-1.44),.17,dark);
      m.beam(at(0,0,-1.44),at(1,0,-1.44),.14,silver);
      for(let k=0;k<5;k++){
        const t=k*.2;
        m.beam(at(0,t,k%2?-.24:-1.43),at(0,t+.2,k%2?-1.43:-.24),.106,steel);
      }
      const pillar=at(0,.93,-1.3);
      m.beam([pillar[0],0,pillar[2]],pillar,.48,steel);
      m.beam(move(pillar,Y,-4.3),at(0,.61,-1.4),.29,steel);
      // Glazed press tier, with an open gap below the cantilever.
      m.quad(at(0,.63,-4.85),at(1,.63,-4.85),at(1,.63,-7.75),at(0,.63,-7.75),G.Tier,dark,0,0,3,1);
      m.quad(at(0,.6,-4.8),at(1,.6,-4.8),at(1,1,-4.8),at(0,1,-4.8),G.Building,steel);
    }
  }
}
