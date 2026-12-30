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
  const lid=helmet?M.Helmet:M.Navy;
  const k=helmet?1.103:1;
  const n=m.detail?28:13;
  m.lathe(id,lid,[
    [.027,.086*k,.1*k,-.008,.71],[.031,.095*k,.112*k,-.005],
    [.051,.096*k,.112*k,-.005],[.086,.094*k,.109*k,-.007],
    [.112,.082*k,.096*k,-.009],[.133,.06*k,.071*k,-.01],
    [.147,.035*k,.041*k,-.008],[.153,.007*k,.007*k,-.006],[.153,.001,.001,-.005],
  ],{count:n,shape:(s,a,y)=>{
    const edge=1-Math.cos(a);
    s.p[1]-=edge*(helmet ? .027 : .014)*Math.max(0,(.119-y)/.093);
    s.p[2]+=.0038*Math.cos(6*a)*Math.cos(a)*Math.max(0,(y-.036)/.09);
  }});
  // A curved visor with a dark underside, a bevel and a narrow binding.
  const steps=m.detail?18:10;
  const brim=(i:number,j:number):V=>{
    const x=2*i/steps-1, t=j/3;
    return [x*(.083+.008*t),.045-t*.009-.021*x*x-.002*t*t,.041+.151*t-.057*x*x*t];
  };
  m.patch(lid,steps,3,false,(i,j)=>({p:brim(i,j),n:unit([.49*(2*i/steps-1),1,.12])}),()=>({id}));
  m.patch(M.Visor,steps,3,false,(i,j)=>{
    const p=brim(i,j);p[1]-=.006;
    return {p,n:[0,-1,0]};
  },()=>({id}));
  for(let i=0;i<steps;i++)m.tube(id,lid,brim(i,3),brim(i+1,3),.00345,.00345,1.14,5);
  if(helmet)for(const s of [-1,1]){
    m.oval(id,M.Helmet,[s*.092,-.012,-.006],[.019,.072,.065],1,angles(.09*s,.23),m.detail?16:8,8);
    m.oval(id,M.Visor,[s*.109,-.014,-.006],[.0047,.017,.015],.72);
    if(!m.detail) continue;
    m.oval(id,M.Metal,[s*.107,-.056,.019],[.0035,.005,.005]);
    m.oval(id,M.Visor,[s*.099,.072,-.018],[.005,.006,.026],.86,angles(0,.016,-.256*s));
  }
  if(!m.detail)return;
  if(!helmet){
    m.oval(id,M.Navy,[0,.154,-.006],[.012,.007,.012]);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      const path:V[]=[];
      for(let j=0;j<9;j++){
        const t=j*Math.PI/17;
        path.push([.096*Math.sin(a)*Math.cos(t),.05+.103*Math.sin(t),.112*Math.cos(a)*Math.cos(t)-.006]);
      }
      m.cord(id,M.Navy,path,.00133,1.31,4);
    }
  }
  const z=helmet ? .116 : .104;
  for(const s of [-1,1]) {
    m.tube(id,M.Badge,[.017*s,.06,z+.002],[.017*s,.108,z-.008],.0048,.0051);
    m.tube(id,M.Badge,[.011*s,.06,z+.002],[.022*s,.06,z+.002],.0026);
  }
  m.tube(id,M.Badge,[.017,.108,z-.008],[-.017,.06,z+.002],.005,.0049);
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
