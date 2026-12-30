import { Ground as G } from './park-mesh';
import { SchoolMesh } from './school-mesh';
import { mul, type V } from './space';

const cream:V=[.951,.927,.841],steel:V=[.71,.75,.743],eaves:V=[.254,.316,.332];
const green:V=[.154,.35,.286];

/** Barrel roof, with the long axis running in Z. The end of each strip is
 * capped separately, so a low angle sees the curved white gable as well. */
function barrel(m:SchoolMesh,x:number,z:number,r:number,depth:number,eave:number,rise:number,tint:V) {
  const near=z-depth/2,far=z+depth/2;
  const point=(t:number,Z:number):V=>[x-r*Math.sin(t),eave+rise*(Math.cos(t)-.5)*2,Z];
  const n=20;
  for(let i=0;i<n;i++){
    const a=(i/n-.5)*2*Math.PI/3,b=((i+1)/n-.5)*2*Math.PI/3;
    const light=.943+.125*Math.sin(a);
    m.quad(point(a,near),point(b,near),point(b,far),point(a,far),G.Tin,mul(tint,light),
      i*r*.7,0,(i+1)*r*.7,depth*4.45);
    for(const end of [near+.13,far-.13]){
      const p=point(a,end),q=point(b,end);
      if(r>10)m.beam(point(a,end-.15),point(b,end-.15),.124,tint);
      m.quad([p[0],eave,end],[q[0],eave,end],q,p,G.Building,mul(cream,end<z?.91:.74));
    }
  }
}

function gym(m:SchoolMesh) {
  const blue:V=[.212,.614,.793],shadow:V=[.407,.473,.483];
  m.box(0,0,0,26,7.82,39,cream);
  barrel(m,0,0,15.56,40,7.8,5.14,blue);
  // The visible side has a glazed gallery over eight rolling shutters.
  m.box(13.13,7.56,0,.63,.36,39.82,eaves);
  m.box(13.16,7.97,0,.76,.12,40.21,blue);
  m.box(13.18,4.3,0,.42,.28,39,steel);
  for(let i=0;i<8;i++){
    const z=-19.34+4.85*i;
    const bay=z+2.425;
    m.box(13.26,0,z,.55,7.75,.37,cream);
    m.box(13.13,.05,bay,.38,3.45,4.34,shadow);
    if(i===0 || i===5) {
      m.box(13.28,.05,bay,.17,3.33,4.18,[.815,.804,.761]);
      for(let j=0;j<9;j++)
        m.box(13.38,.16+.36*j,bay,.034,.029,4.16,steel);
    }else{
      m.quad([13.34,1.86,z+.38],[13.34,1.86,z+4.47],[13.34,3.41,z+4.47],[13.34,3.41,z+.38],
        G.Windows,cream,0,0,5,1);
      m.box(13.31,.05,bay,.088,1.78,4.09,[.645,.702,.701]);
      if(i%2===0)for(const s of [-1,1])
        m.beam([13.47,.09,bay-s*1.94],[13.47,3.39,bay+s*1.94],.064,cream);
    }
    m.quad([13.138,4.59,z+.27],[13.138,4.59,z+4.6],[13.138,7.36,z+4.6],[13.138,7.36,z+.27],
      G.Windows,cream,0,0,7,2);
    m.box(13.16,6.76,bay,.13,.084,4.42,steel);
  }
  // Entrance addition, awning, rain pipes and outdoor staircase.
  m.box(0,0,-19.75,12.46,5.35,1.93,cream);
  m.box(0,5.35,-19.75,13.24,.29,2.44,eaves);
  m.box(0,0,-20.82,5.62,3.77,.34,shadow);
  m.box(0,3.82,-21.27,6.34,.19,1.79,blue);
  for(const side of [-1,1]){
    const x=9.464*side;
    m.box(side*12.84,0,-19.58,.14,7.91,.23,steel);
    m.box(x,0,-19.51,5.7,3.62,.07,steel);
    m.quad([x-2.56,1.9,-19.61],[x+2.56,1.9,-19.61],[x+2.56,3.56,-19.61],[x-2.56,3.56,-19.61],
      G.Windows,cream,0,0,4,1);
  }
  m.quad([-2.71,.9,-21.01],[2.71,.9,-21.01],[2.71,3.45,-21.01],[-2.71,3.45,-21.01],G.Windows,cream,0,0,6,2);
  m.quad([-4.01,7.82,-19.88],[4.01,7.82,-19.88],[4.01,9.46,-19.88],[-4.01,9.46,-19.88],
    G.Windows,cream,0,0,9,1);
  for(let i=0;i<16;i++)m.box(-11.7+i*.372,.264*i,-21.04,.394,.18,1.44,eaves);
  for(const z of [-20.4,-21.72]){
    for(let i=0;i<=5;i++){
      const x=-11.7+i*1.11;
      m.beam([x,.793*i,z],[x,1.18+.793*i,z],.043,eaves);
    }
    m.beam([-11.7,1.18,z],[-6.15,5.145,z],.044,eaves);
    m.beam([-11.7,.018,z],[-6.15,4.031,z],.089,eaves);
  }
}

function classroom(m:SchoolMesh) {
  const brown:V=[.69,.499,.431];
  // Window ribbons between the concrete piers of the classroom wing.
  m.box(-103,0,-3,18,15.3,96,brown);
  for(let i=0;i<=16;i++)m.box(-93.77,0,-51+i*6,.54,15.2,.45,cream);
  for(let i=0;i<4;i++){
    const y=1.02+3.72*i;
    m.box(-93.65,y-.2,-3,.48,.22,96,cream);
    m.quad([-93.88,y,-51],[-93.88,y,45],[-93.88,y+2.01,45],[-93.88,y+2.01,-51],
      G.Windows,cream,0,0,80,1);
  }
  m.box(-103,15.28,-3,18.58,.42,96.48,[.59,.498,.437]);
  m.box(-103,15.7,-3,18.58,.074,96.48,steel);
  // Water tank and cross bracing visible above the school roof.
  for(const s of [-1,1])for(const d of [-1,1]){
    const x=-99+s*1.56,z=14+d*1.9;
    m.box(x,15.7,z,.153,6.33,.153,cream);
    for(const y of [15.7,18.83]){
      m.beam([x,y,z],[x,y+3.13,14-d*1.9],.055,cream);
      m.beam([x,y,z],[-99-s*1.56,y+3.13,z],.055,cream);
    }
  }
  m.box(-99,21.91,14,3.89,.21,4.42,steel);
  m.box(-99,22.12,14,3.12,2.32,3.83,cream);
  m.box(-99,24.44,14,1,.17,1,cream);

}
function school(m:SchoolMesh) {
  classroom(m.rotated(-15,36,0));
  gym(m.rotated(-79,27,.374));
  // The football goal on the next practice court.
  for(const z of [4,11.32]){
    m.beam([-39,0,z],[-39,2.44,z],.06,cream);
    m.beam([-41,0,z],[-39,2.44,z],.047,cream);
  }
  m.beam([-39,2.44,4],[-39,2.44,11.32],.06,cream);
  m.net([-41,0,4],[-41,0,11.32],2.23,0,.161,0,cream);

  // Dark green metal equipment store and the entrance beside the cage.
  m.box(-24,0,-5.6,7,3.67,13,green);
  m.box(-24,3.67,-5.6,7.38,.27,13.33,[.18,.264,.258]);
  m.box(-24,3.94,-5.6,7.5,.063,13.54,[.148,.349,.302]);
  m.box(-24,.01,-5.6,7.28,.29,13.23,[.57,.588,.577]);
  m.quad([-20.49,.24,-12.1],[-20.49,.24,.9],[-20.49,3.67,.9],[-20.49,3.67,-12.1],
    G.Tin,green,0,0,124,1);
  for(const z of [-12.08,-1.59,.87])m.box(-20.432,0,z,.146,3.72,.092,[.218,.384,.344]);
  m.box(-20.458,.27,-.41,.118,3.02,1.48,cream);
  m.box(-20.355,.27,-.41,.123,2.93,1.33,[.164,.292,.25]);
  m.quad([-20.283,1.42,-.982],[-20.283,1.42,.162],[-20.283,2.77,.162],[-20.283,2.77,-.982],
    G.Windows,cream,0,0,2,1);
  m.box(-20.17,.29,.071,.093,1.08,.072,steel);
  m.box(-20.04,.06,-.44,.889,.146,1.719,steel);
  m.box(-20.21,3.32,-.41,1.21,.082,2.23,eaves);
  m.shadow([-20.49,3.67,-12.01],[-20.49,3.67,.819],1.27,.88,.35);
  for(const z of [-10.36,-6.77,-3.18]){
    m.box(-20.48,1.04,z,.127,1.58,2.47,cream);
    m.box(-20.376,.981,z,.249,.08,2.523,steel);
    m.box(-20.403,2.624,z,.17,.06,2.61,eaves);
    m.quad([-20.403,1.12,z-1.16],[-20.403,1.12,z+1.16],[-20.403,2.55,z+1.16],
      [-20.403,2.55,z-1.16],G.Windows,green,0,0,2,1);
  }
}

export function neighbourhood(m:SchoolMesh) {
  school(m);
  // Low translucent farm tunnels beyond center and down the right-field line.
  for(const [x,z,r,d] of [[-6.56,125.4,2.29,8.8],[87,53,3.46,16.8],[93,68,2.87,9.8]]){
    m.box(x,0,z,r*1.726,1.09,d,steel);
    barrel(m,x,z,r,d,1.076,1.28,[.914,.951,.968]);
    m.box(x,0,z-d/2-.02,r*.616,1.65,.126,[.519,.625,.613]);
    for(const side of [-1,1]){
      m.box(x+side*.318*r,0,z-d/2-.056,.08,1.84,.144,steel);
      const X=x+side*r*.87;
      for(let i=0;i<=d;i+=1.2) m.box(X,0,z-d/2+i,.066,1.11,.063,steel);
    }
    m.box(x,1.66,z-d/2-.056,r*.682,.09,.13,steel);
  }
}
