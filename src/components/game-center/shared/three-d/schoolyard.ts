import { SCHOOL_FIELD, fenceDistanceAt } from '../baseball-physics';
import { Ground as G, type Quad } from './park-mesh';
import { SchoolMesh } from './school-mesh';
import { neighbourhood } from './school-buildings';
import { MOTTO } from './school-signs';
import { type V, move, unit } from './space';

const grass:V=[.097,.263,.209],metal:V=[.365,.428,.407];
const silver:V=[.899,.918,.895],black:V=[.059,.093,.099];
const rad=Math.PI/180;
const at=(a:number,height:number,delta=0):V=>{
  const r=fenceDistanceAt(a,'school')+delta;
  return [Math.sin(a*rad)*r,height,Math.cos(a*rad)*r];
};

function landscape(quad:Quad) {
  // The panorama joins across the backstop. Each bend in the UV path
  // falls behind a foreground building, hedge or the school's poplars.
  const stops=[
    [-180,.663],[-147,.028],[-92,.979],[-91,.025],[-69,.065],[-17,.823],
    [-12,.884],[0,.064],[12,.01],[51,.836],[61,.985],[109,.215],
    [129,.036],[156,.264],[180,.663],
  ];
  const point=(t:number,y:number):V=>[184*Math.sin(t*rad),y,184*Math.cos(t*rad)];
  for(let i=1;i<stops.length;i++) {
    const [a,u]=stops[i-1],[b,v]=stops[i];
    const n=Math.ceil((b-a)/2);
    for(let j=0;j<n;j++){
      const from=a+(b-a)*j/n,to=a+(b-a)*(j+1)/n;
      quad(point(from,55),point(to,55),point(to,-1),point(from,-1),G.Landscape,
        [a>=-91 && a<0?0:1,1,1],u+(v-u)*j/n,0,u+(v-u)*(j+1)/n,1);
    }
  }
}

function sign(m:SchoolMesh,a:number,y:number,width:number,height:number,u:number,v:number,w:number,h:number,offset=-.115) {
  const center=at(a,y,offset);
  const facing:V=[Math.cos(a*rad),0,-Math.sin(a*rad)];
  const p=(x:number,H:number):V=>move([center[0],H,center[2]],facing,x);
  m.quad(p(-width/2,y+height),p(width/2,y+height),p(width/2,y),p(-width/2,y),
    G.Sign,[1,1,1],u/1024,v/512,(u+w)/1024,(v+h)/512);
}

function boundary(m:SchoolMesh) {
  // Low dark rails, fine mesh above. The top of the net is also the
  // clearance height used in the ball-flight calculation.
  for(let j=-45;j<45;j+=2.5) {
    const a=j,b=j+2.5,top=SCHOOL_FIELD.FENCE_HEIGHT;
    m.beam(at(a,0),at(a,1.52),.051,metal);
    m.beam(at(a,1.49),at(b,1.49),.037,black);
    m.beam(at(a,.12),at(b,.12),.028,metal);
    m.net(at(a,0),at(b,0),1.46,0,.056,0,black);
    m.net(at(a,0),at(b,0),top,1.46,.14,0,metal);
    m.shadow(at(a,1.48),at(b,1.48),0,.036);
  }
  for(let i=-45;i<=45;i+=7.5){
    const top=i>3?9.15:6.52;
    m.beam(at(i,0,.56),at(i,top,.56),.102,metal,7,.068);
    if(i<45){
      const next=i+7.5>3?9.15:6.52;
      m.beam(at(i,top,.56),at(i+7.5,next,.56),.018,metal);
    }
  }
  const board=-4.18;
  sign(m,board,1.23,5.67,1.72,3,1,760,224,1.8);
  for(const d of [-1.21,-.42,.42,1.21])m.beam(at(board+d,0,2.04),at(board+d,3.03,2.04),.06,grass);
  m.beam(at(board-1.45,3.02,1.94),at(board+1.45,3.02,1.94),.07,grass);
  // One panel clear of the upright on the center line.
  sign(m,.98,.044,1.24,.723,772,3,248,108);
  let angle=6.39,i=0;
  for(const phrase of MOTTO) {
    for(const _ of phrase) {
      const width=1.12;
      sign(m,angle,.084,width,1.26,(i%8)*128+1,257+128*Math.floor(i/8),126,126,-.32);
      angle+=((width+.102)/fenceDistanceAt(angle,'school'))/rad;
      i++;
    }
    angle+=.926;
  }
  for(const side of [-1,1]){
    const a=45*side;
    const base=at(a,0),top=at(a,10.23);
    m.beam(base,top,.113,[1.22,.639,.045],8,.08);
    m.shadow(base,top,-.038,.054);
    sign(m,44.46*side,.055,1.23,.764,772,116,248,111);
  }
}

function post(m:SchoolMesh,p:V,h:number,lamp:boolean) {
  const [x,,z]=p;
  const top:V=[x,h,z];
  m.beam(p,top,.145,metal,8,.101);
  m.shadow(p,top,-.074,.095);
  for(const y of [1,h*.41,h*.74,h-.18])
    m.beam([x,y,z],[x,y+.085,z],.148,silver,6);
  if(!lamp)return;
  const dir=unit([-Math.sign(x),-.45,.53]);
  const back=move([x,h+.48,z],dir,.29);
  const rim=move(back,dir,.56);
  m.beam([x,h-.3,z],back,.055,black);
  m.beam(back,rim,.157,silver,10,.345);
  m.beam(rim,move(rim,dir,.025),.356,equalGrey,10,.36);
  m.beam(move(rim,dir,.027),move(rim,dir,.034),.333,[.68,.69,.66],12,0);
}
const equalGrey:V=[.36,.422,.446];

function screen(m:SchoolMesh,side:number) {
  // Movable batting screen with outriggers and shallow footings.
  const ends:V[]=[];
  for(const t of [-1,1]){
    const x=(24+t*4.54)*side,z=10-t*2.13;
    ends.push([x,0,z]);
    m.beam([x,.075,z],[x,5.3,z],.05,grass);
    m.beam([x-.48*side,.091,z-1.14],[x+.48*side,.091,z+1.14],.043,metal);
    m.beam([x,.94,z],[x+.48*side,.091,z+1.14],.028,metal);
    for(const k of [-1,1])m.box(x+k*.441*side,0,z+k*1.06,.135,.15,.23,black);
  }
  for(const h of [.13,5.3]){
    const edge=(p:V):V=>[p[0],h,p[2]];
    m.beam(edge(ends[0]),edge(ends[1]),.048,grass);
  }
  m.net(ends[0],ends[1],5.28,.12,.046);
}

function surround(m:SchoolMesh) {
  for(const side of [-1,1]){
    screen(m,side);
    // Concrete benches along the foul territory and a folded blue tarp.
    for(let i=0;i<4;i++) {
      const x=side*(14.9+i*1.44),z=-4.2;
      m.box(x,.438,z,1.41,.107,.66,[.753,.731,.69]);
      for(const k of [-1,1])m.box(x+k*.6,0,z,.109,.469,.66,[.616,.617,.61]);
      m.shadow([x-.68,.4,z],[x+.69,.4,z],0,.33,.49);
    }
    if(side===1) for(let i=0;i<3;i++)
      m.box(23+i*.38,.06+i*.042,4.57+.24*i,3.87-i*.53,.132,2.17-i*.33,[.055,.355+i*.04,.657]);
    const points:V[]=[];
    // Fine sag between poles and individual unlit conical floodlights.
    for(let i=0;i<=8;i++){
      const p:V=[side*(14.65+7.985*i),0,-10.8+i*9.18];
      points.push(p);
      post(m,p,15.65,i<7);
      if(i===0)continue;
      const a=points[i-1];
      m.net(a,p,15.62,0,.087,.46);
      for(const y of [4.53,9.34]) {
        const mid:V=[(a[0]+p[0])/2,y-.24,(a[2]+p[2])/2];
        m.beam([a[0],y,a[2]],mid,.02,black);
        m.beam(mid,[p[0],y,p[2]],.02,black);
      }
      if(i%2===1)m.beam([p[0],15.3,p[2]],[p[0]+side*2.5,.07,p[2]-1.93],.079,metal);
    }
    const corner:V=[side*8.64,0,-17.2];
    post(m,corner,15.65,false);
    m.net(corner,points[0],15.65,0,.079,.46);
  }
  // The backstop rises behind the catcher and sits outside both play lenses.
  for(let i=-3;i<3;i++){
    const x=i*2.88;
    const p:V=[x,0,-17.2],q:V=[x+2.88,0,-17.2];
    m.box(x+1.44,0,-17.22,2.882,.91,.245,[.085,.296,.238]);
    m.box(x+1.44,.91,-17.22,2.884,.055,.28,[.3,.463,.386]);
    const u=(i+3)%5*.2;
    m.quad([x,.91,-17.092],[x+2.88,.91,-17.092],[x+2.88,0,-17.092],[x,0,-17.092],
      G.Padding,[.088,.245,.219],u+.015,.46,u+.185,.517);
    if(i!==0) m.beam(p,[x,4.4,-17.2],.051,grass);
    m.net(p,q,4.41,.96,.089,0,[.094,.206,.162]);
    m.net(p,q,15.65,4.4,.114,0,metal);
  }
  for(const y of [4.4,9.34,15.65])m.beam([-8.64,y,-17.2],[8.64,y,-17.2],.048,grass);
}

/** The school has daylight, a clay diamond and no spectator tiers. */
export function schoolyard(quad:Quad) {
  const m=new SchoolMesh(quad);
  landscape(quad);
  neighbourhood(m);
  boundary(m);
  surround(m);
  m.finish();
}
