import { type V, angles, unit } from './space';
import { Joint as J } from './skeleton';
import { Surface, Material as M } from './surface';
import type { Role } from './uniform';

const id=J.Head;
const bell=(x:number,y:number)=>Math.exp(-x*x-y*y);

/** Cross sections from chin to crown. Local cheekbones, eye sockets, nose
 * bridge and jaw are continuous with the face under a moving key light. */
export function head(m:Surface,role:Role) {
  const helmet=role==='batter'||role==='runner';
  const mask=role==='catcher'||role==='umpire';
  const full=m.detail;
  m.lathe(id,M.Skin,[
    [-.119,.014,.018,.053,.72],[-.114,.035,.031,.049,.86],[-.106,.044,.047,.039,.97],
    [-.094,.054,.063,.023,.94],[-.081,.066,.075,.011,.98],
    [-.074,.07,.079,.008],[-.067,.071,.08,.007],[-.064,.0715,.081,.006],
    [-.06,.072,.082,.006],[-.056,.073,.083,.005],[-.048,.075,.085,.004],
    [-.042,.077,.087,.003],[-.038,.078,.088,.002],[-.034,.079,.089,.001],
    [-.03,.08,.089,.001],[-.024,.08,.09,0],[-.018,.081,.091,-.002],
    [-.01,.081,.093,-.004],[-.004,.081,.094,-.005],[.001,.081,.095,-.006],[.006,.081,.096,-.006],
    [.015,.081,.097,-.006,.9],[.022,.081,.098,-.005,.96],[.031,.082,.099,-.005,.89],
    [.046,.083,.098,-.006,.77],[.064,.081,.094,-.007,.7],[.091,.069,.079,-.008,.69],[.115,.02,.022],
  ],{count:full?84:16,shape:(s,a,y)=>{
    s.uv=[2+Math.max(0,Math.min(1,.5+a*.083/.19)),.5-y/.238];
    const x=Math.abs(s.p[0]), f=Math.cos(a);
    if(f<=0) return;
    const socket=bell((x-.033)/.023,(y-.003)/.012);
    const brow=bell((x-.037)/.026,(y-.02)/.009);
    const cheek=bell((x-.045)/.025,(y+.021)/.018);
    const jaw=bell((x-.046)/.023,(y+.082)/.017);
    const bridge=bell(x/.011,(y+.011)/.034);
    const nose=bell(x/.0096,(y+.031)/.0092);
    const nostril=bell((x-.011)/.006,(y+.035)/.0064);
    const eyelid=bell((x-.032)/.014,(y-.001)/.0065);
    const upper=bell(x/.019,(y+.06)/.004);
    const lower=bell(x/.019,(y+.0675)/.0047);
    s.p[2]+=(.008*cheek-.003*jaw+.005*brow-.006*socket+.014*bridge+.014*nose+
      .007*nostril+.0039*eyelid+.0025*upper+.003*lower+
      .004*bell(x/.024,(y+.061)/.012))*f;
    s.p[0]*=1+.056*jaw;
    s.light!*=1-.084*socket-.07*jaw-.084*bell(x/.025,(y+.078)/.016);
  }});
  m.oval(id,M.Hair,[0,.04,-.022],[.087,.086,.091],1,undefined,full?24:10,full?12:5);
  m.oval(id,M.Hair,[0,-.008,-.057],[.077,.059,.046],.8,undefined,full?18:9);
  for(const s of [-1,1]){
    m.oval(id,M.Skin,[.078*s,-.019,-.004],[.014,.032,.019],.96,angles(s*.34,.18),full?12:6);
    if(!full)continue;
    m.oval(id,M.Lip,[.09*s,-.019,-.004],[.006,.021,.012],.8);
    m.oval(id,M.Skin,[.095*s,-.018,.002],[.003,.013,.005],.96);
    m.oval(id,M.Hair,[s*.074,.011,.03],[.008,.036,.019],.97,angles(s*.34,-.18));
  }
  if(mask){cage(m);return;}
  hat(m,helmet);
}

function hat(m:Surface,helmet:boolean) {
  const lid=helmet?M.Helmet:M.Cap;
  const k=helmet?1.096:1;
  const count=m.detail?56:24;
  // The fabric cap has six panels, the helmet is a continuous moulding.
  // The unwrapped azimuth is also the registration for the front badge.
  m.lathe(id,lid,[
    [.024,.085*k,.097*k,-.008,.58],[.027,.093*k,.111*k,-.006,.72],
    [.031,.095*k,.112*k,-.005,.94],[.037,.095*k,.112*k,-.005],
    [.053,.096*k,.112*k,-.005],[.069,.096*k,.111*k,-.006],
    [.084,.094*k,.109*k,-.007],[.098,.09*k,.104*k,-.008],
    [.108,.085*k,.099*k,-.009],[.117,.079*k,.094*k,-.009],
    [.125,.071*k,.085*k,-.01],[.132,.062*k,.075*k,-.01],
    [.139,.052*k,.062*k,-.009],[.145,.039*k,.046*k,-.008],
    [.149,.025*k,.029*k,-.007],[.151,.012*k,.014*k,-.006],[.1515,.0001,.0001,-.006],
  ],{count,shape:(s,a,y)=>{
    const edge=1-Math.cos(a);
    const height=Math.max(0,(.135-y)/.109);
    s.p[1]-=edge*(helmet?.036:.014)*height;
    if(!helmet) {
      const panel=(.0018-.0025*Math.cos(6*a))*(1-Math.max(0,(y-.117)/.035))*Math.min(1,(y-.024)/.053);
      s.p[0]+=panel*Math.sin(a);
      s.p[2]+=panel*Math.cos(a);
    }
    s.uv=[2+a/(Math.PI*2),y];
  }});
  // Continuous radiused bill. The burgundy cap also has a navy peak.
  const steps=m.detail?36:14;
  const brim=(i:number,j:number):V=>{
    const x=2*i/steps-1,t=j/5;
    const curve=x*x,corner=curve**5;
    return [x*(.081+.009*t-.006*t**5)*(helmet?1.05:1),
      .044-.0065*t-.018*curve-.002*t*t-.007*curve*t,
      .032+(.159-.032*curve-.014*corner)*t];
  };
  const peak=helmet?M.Helmet:M.Navy;
  const top=(x:number):V=>unit([.53*x,1,.071]);
  m.patch(peak,steps,5,false,(i,j)=>({p:brim(i,j),n:top(2*i/steps-1),
    uv:[i/steps,2+j/5]}),()=>({id}));
  m.patch(M.Visor,steps,5,false,(i,j)=>{
    const p=brim(i,j);p[1]-=.0057;
    return {p,n:[0,-1,0]};
  },()=>({id}));
  m.patch(peak,steps,4,false,(i,j)=>{
    const p=brim(i,5),x=2*i/steps-1,theta=j*Math.PI/4;
    const front=unit([x*(.54+1.56*x**8),0,1]);
    const n=unit(top(x).map((v,l)=>v*Math.cos(theta)+front[l]*Math.sin(theta)) as V);
    p[1]-=.00285;
    return {p:[p[0]+n[0]*.00285,p[1]+n[1]*.00285,p[2]+n[2]*.00285],n,uv:[i/steps,3+j*.01],light:.94};
  },()=>({id}));
  for(const i of [0,steps])m.patch(peak,5,1,false,(j,h)=>{
    const p=brim(i,j);p[1]-=.0057*h;
    return {p,n:[i?1:-1,0,0],light:.76};
  },()=>({id}));
  if(helmet)for(const s of [-1,1]){
    m.oval(id,M.Helmet,[s*.092,-.012,-.006],[.019,.072,.065],1,angles(.09*s,.23),m.detail?24:10,12);
    m.oval(id,M.Visor,[s*.109,-.014,-.006],[.0047,.016,.015],.62);
    if(m.detail)m.oval(id,M.Metal,[s*.107,-.056,.019],[.0035,.005,.005]);
  }
  if(!helmet)m.oval(id,M.Cap,[0,.153,-.006],[.011,.0067,.011]);
}

function cage(m:Surface) {
  m.lathe(id,M.Pad,[[.044,.103,.121,-.013],[.086,.105,.122,-.015],[.125,.083,.094,-.018],[.145,.046,.059,-.021],[.151,.002,.002]]);
  m.oval(id,M.Pad,[0,.03,-.071],[.101,.093,.059]);
  for(const s of [-1,1]) {
    m.cord(id,M.Visor,[[s*.08,.075,.07],[s*.104,-.003,.05],[s*.083,-.107,.06],[0,-.139,.077]],.018);
    m.cord(id,M.Metal,[[s*.056,.081,.101],[s*.079,.019,.113],[s*.061,-.082,.121],[s*.036,-.129,.113]],.0052);
    m.cord(id,M.Visor,[[.021*s,-.126,.12],[.01*s,-.056,.145],[.021*s,.062,.133]],.0048);
  }
  for(const y of [-.114,-.079,-.041,.032,.063]){
    const a=.092-.19*Math.abs(y);
    m.cord(id,M.Metal,[[-.103,y,.048],[-a,y,.117],[0,y-.003,.144],[a,y,.117],[.103,y,.048]],.0043,.87);
  }
}
