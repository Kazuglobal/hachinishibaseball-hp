import { angles, axis, mix, move, mul, sub, X, type V } from './space';
import { Joint as J } from './skeleton';
import { Surface, Material as M } from './surface';
import { dress, type Role } from './uniform';
import { head } from './head';
import { BARREL_PROFILE, KNOB, TIP } from './swing';

function bat(m:Surface) {
  const n=m.detail?22:12;
  m.lathe(J.Bat,M.Wood,[
    [KNOB,.001],[KNOB,.019],[KNOB+.003,.022],[KNOB+.011,.022],
    [KNOB+.014,.014],[.133,.0128],[.204,.014],...BARREL_PROFILE,
    [.728,.033],
    [TIP,.028],[TIP,.023,undefined,0,.85],[TIP-.008,.019,undefined,0,.72],[TIP-.012,.0001,undefined,0,.63],
  ],{count:n,shape:(s,_a,y)=>{s.uv![1]=y;}});
  m.lathe(J.Bat,M.Tape,[[KNOB+.013,.014],[.131,.0144],[.139,.014]],{count:n});
  m.lathe(J.Bat,M.Gold,[[.127,.0146],[.138,.0146]],{count:n});
  m.lathe(J.Bat,M.Navy,[[.373,.022],[.411,.0241]],{count:n});
  m.lathe(J.Bat,M.Wood,[[.385,.0229],[.399,.0238]],{count:n,light:1.11});
  if(m.detail)for(let i=-5;i<6;i++){
    m.lathe(J.Bat,M.Tape,[[i*.02,.01425],[i*.02+.0023,.0145]],{count:12,light:1.44});
  }
}

/** Both palms clasp the same handle at separate axial offsets. */
function battingGloves(m:Surface) {
  for(const j of [J.PalmR,J.PalmL]){
    const side=j===J.PalmR?1:-1;
    m.oval(j,M.Glove,[0,0,.014],[.041,.044,.037],1,undefined,14,8);
    m.oval(j,M.Wrist,[.008*side,.009,.04],[.025,.031,.013],.92);
    for(let i=0;i<4;i++){
      const y=(i-1.5)*.0195;
      m.oval(j,M.Glove,[-.008*side,y,-.016],[.03,.011,.014],.86,angles(.17*side),9,5);
      m.oval(j,M.White,[-.028*side,y,.001],[.014,.011,.025],1.02,angles(.28*side),9,5);
      if(m.detail)m.tube(j,M.Trim,[-.041*side,y,.012],[-.039*side,y,-.005],.0025);
    }
    m.oval(j,M.White,[.026*side,.007,-.012],[.013,.035,.018],.99,angles(-.038,.49,.32*side));
    if(m.detail)m.cord(j,M.Seam,[[-.014,.031,.05],[0,.007,.055],[.017,-.013,.053]],.0038,1.3);
  }
}

function fingers(m:Surface) {
  const j=J.PalmR,k=J.Fingers;
  m.oval(j,M.Skin,[0,-.028,-.033],[.044,.056,.024]);
  m.oval(j,M.Skin,[-.029,-.026,-.003],[.013,.028,.027],.94,angles(.04,-.38,-.23));
  m.oval(j,M.Skin,[-.036,-.009,.019],[.009,.024,.01],.92,angles(.23,.45));
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.0181,y=.032-(i>1 ? .011*(i-1) : 0);
    const pin=x*.62;
    m.tube(k,M.Skin,[x,-.021,-.007],[x,y,.005],.0104,.0091);
    m.tube(k,M.Skin,[x,y,.005],[pin,y+.013,.034],.0091,.0084);
    m.oval(k,M.Skin,[pin,y+.009,.037],[.0085,.0094,.016],1,angles(0,.255),7,5);
  }
}

/** A concave catching surface, palm padding, individual welts and a
 * hinged thumb. The front of the pocket opens towards local +Z. */
function leather(m:Surface,catcher:boolean) {
  const j=J.PalmL,thumb=J.Thumb;
  const w=catcher ? .139 : .112,top=catcher ? .139 : .136;
  const count=m.detail?32:14;
  const shell=(t:number,r:number,depth=0):V=>{
    const sx=Math.sin(t),cy=Math.cos(t);
    const wide=1-.184*Math.max(0,-cy);
    return [w*wide*sx*r,cy*r*(cy>0?top:.119),-.038+.084*r*r+.012*Math.max(0,cy)*r+depth];
  };
  // A continuous leather bowl, with the palm seam sitting inside the rim.
  m.patch(M.Leather,count,7,true,(i,k)=>{
    const t=2*Math.PI*i/count;
    const r=[.001,.224,.459,.625,.754,.821,.887,.963][k];
    const dark=[.47,.54,.612,.684,.766,.693,.866,.817][k];
    return {p:shell(t,r),light:dark};
  },()=>({id:j}));
  m.oval(j,M.Palm,[0,-.012,catcher ? -.039 : -.019],[w*.871,.104,catcher ? .043 : .022],.99,undefined,count,9);
  const point=(i:number,r:number,z:number=0)=>shell(2*Math.PI*i/count,r,z);
  for(let i=0;i<count;i++){
    const arc=2*Math.PI*(i+.5)/count;
    const pad=catcher ? .029 : .018;
    const thick=pad*(Math.cos(arc)<-.56?1.04:1);
    m.tube(j,M.Leather,point(i,.927,-.008),point(i+1,.927,-.008),thick,thick,.946,7);
    if(!m.detail)continue;
    m.tube(j,M.Palm,point(i,.93,thick-.006),point(i+1,.93,thick-.006),.0043,.0043,1.18);
    m.tube(j,M.Lace,point(i,.771,.003),point(i+.76,.771,.003),.00183,.00182,.776,5);
    if(i%2===0) {
      m.cord(j,M.Palm,[point(i,.793,.022),point(i+.44,1,.021),point(i+.67,1.087,-.008)],.0047);
      m.cord(j,M.Lace,[point(i+.06,.812,.027),point(i+.48,1,.025),point(i+.67,1.087,-.008)],.0023,.87);
    }
  }
  if(!catcher) {
    for(let i=0;i<4;i++) {
      const t=.921-.328*i;
      const end:V=[w*1.051*Math.sin(t),.173*Math.cos(t),.052];
      const root:V=[.055-.034*i,-.047,-.064];
      const bend:V=[.078-.038*i,.058,-.071];
      // A padded finger follows a continuous curved spine. The two sides
      // of a sharp tubular joint used to leave a gap on the glove back.
      const rows=m.detail?9:4,cols=m.detail?12:7;
      m.patch(M.Leather,cols,rows,true,(k,r)=>{
        const t=r/rows,a=k*Math.PI*2/cols;
        const first=mix(root,bend,t),second=mix(bend,end,t);
        const mid=mix(first,second,t);
        const frame=axis(sub(second,first),X);
        const width=.026-.004*t+.006*Math.sin(Math.PI*t);
        const normal=move(mul(frame.x,Math.sin(a)),frame.z,Math.cos(a));
        return {p:move(mid,normal,width),n:normal,light:.895+.19*t};
      },()=>({id:j}));
      m.oval(j,M.Leather,end,[.022,.023,.023],1.01);
      if(m.detail){
        const seam:V[]=[];
        for(let k=0;k<7;k++){
          const t=k/6,mid=mix(mix(root,bend,t),mix(bend,end,t),t);
          seam.push([mid[0]-.017,mid[1]+.014*t,mid[2]-.021]);
        }
        m.cord(j,M.Lace,seam,.0021,.957);
        m.tube(j,M.Palm,[end[0]-.016,end[1]+.013,.043],[end[0]+.016,end[1]+.013,.043],.004);
      }
    }
  } else {
    // Mitt padding is a single crescent with a thicker pinkie-side roll.
    for(let i=0;i<9;i++) {
      const t=i*.292-.33;
      m.tube(j,M.Leather,shell(t,.846,-.031),shell(t+.297,.846,-.031),.04,.04,.94,10);
    }
  }
  // Narrow leather strips bridge the thumb and index. These move with
  // the fingers while the thumb folds inward on receipt of the ball.
  for(let i=0;i<4;i++){
    const y=.056+i*.022;
    m.tube(j,M.Leather,[-.086,y,-.013+i*.017],[-.013,y+.021,-.014+i*.019],.012,.011,.923,8);
  }
  m.oval(thumb,M.Leather,[-.058,.074,.045],[.038,.113,.038],1.032,angles(-.14,.41,.276),m.detail?16:8,8);
  m.oval(j,M.Leather,[.01,-.092,-.02],[.091,.044,.058],.879);
  m.oval(j,M.Leather,[.005,-.061,-.077],[.081,.037,.018],.961,angles(0,.043,.081));
  m.oval(j,M.Trim,[0,-.058,-.091],[.036,.018,.006]);
  m.tube(j,M.Gold,[-.013,-.069,-.097],[.015,-.049,-.097],.0035);
  if(m.detail) {
    m.cord(thumb,M.Palm,[[-.07,-.012,-.006],[-.089,.081,.063],[-.102,.15,.075]],.00375);
    for(let side of [-1,1]) {
      m.tube(j,M.Lace,[-.062,-.064+side*.017,-.089],[.062,-.051+side*.017,-.089],.0022);
    }
    for(let i=0;i<4;i++)m.tube(j,M.Palm,[-.095,.059+i*.022,.029+i*.016],[-.022,.072+i*.022,.027+i*.018],.0038);
  }
}

function closedHand(m:Surface,j:J,mat:M,side:number) {
  m.oval(j,mat,[0,.002,0],[.039,.052,.036],1,angles(.1,0,-side*.158));
  m.oval(j,mat,[.028*side,.004,.015],[.015,.038,.019],.991,angles(.27,-.12,side*.31));
  if(m.detail)for(let k=0;k<4;k++){
    m.oval(j,mat,[(k-1.5)*.017,-.033,.008],[.011,.027,.026],.917+.028*k,angles(.06,.224,.016),7,5);
  }
}

function guards(m:Surface) {
  for(const side of [-1,1]){
    m.cord(J.Chest,M.Pad,[[.14*side,-.052,.117],[.124*side,.04,.108],[.111*side,.075,.025],
      [.121*side,.059,-.058],[.114*side,-.161,-.127]],.031,.935,9);
    m.oval(J.Chest,M.Pad,[.148*side,-.043,.146],[.078,.096,.047],.988,angles(.345*side,.08,-.301*side));
  }
  m.oval(J.Chest,M.Rib,[0,-.145,.134],[.206,.282,.052]);
  for(let i=0;i<7;i++) {
    const y=-.004-.056*i, w=.177-.004*i;
    m.cord(J.Chest,M.Pad,[[-w,y,.116],[-w*.55,y,.177],[0,y-.024,.177],[w*.55,y,.177],[w,y,.116]],.0245);
  }
  m.cord(J.Chest,M.Gold,[[-.06,.01,.204],[0,-.012,.204],[.06,.01,.204]],.005);
  for(const lower of [J.ShinR,J.ShinL]){
    m.lathe(lower,M.Pad,[[.01,.058,.027,.043],[.079,.061,.041,.065],[.291,.081,.039,.071],[.394,.084,.039,.063]],{radiusY:.435});
    m.oval(lower,M.Visor,[0,.435,.036],[.089,.103,.086],1,undefined,12,7,.435);
    m.oval(lower,M.Pad,[0,.436,.084],[.081,.087,.045],1,undefined,12,7,.435);
    m.tube(lower,M.Seam,[0,.042,.094],[0,.327,.11],.005,.005,.817,5,.435);
  }
}

/** In the wide shot a typical infielder is only 20–50 pixels high.
 * Keep the same joints and running cycle, with fewer rings and no laces,
 * fingers, face details or jersey decals. */
function distantPlayer(runner:boolean) {
  const m=new Surface(false);
  const hand=runner?M.Glove:M.Skin;
  m.lathe(J.Hip,M.Pants,[[-.077,.115,.082],[0,.17,.133],[.117,.158,.118]],{count:8});
  m.lathe(J.Hip,M.Boot,[[.075,.166,.124],[.119,.166,.124]],{count:8});
  m.lathe(J.Hip,M.Uniform,[
    [.098,.159,.109],[.171,.175,.126],[.377,.192,.146],[.506,.222,.133],[.577,.12,.097],[.63,.033],
  ],{count:8,bind:y=>({id:J.Hip,other:J.Chest,weight:Math.min(1,Math.max(0,(y-.127)/.345)),otherStart:.503})});
  m.oval(J.Head,M.Skin,[0,-.028,.012],[.09,.119,.102],1,undefined,7,5);
  const hat=runner?M.Helmet:M.Cap;
  m.lathe(J.Head,hat,[[-.009,.096,.11],[.082,.099,.118],[.134,.075,.091],[.157,.008]],{count:8});
  m.oval(J.Head,runner?M.Helmet:M.Navy,[0,.032,.09],[.088,.019,.092],1,undefined,6,3);
  for(const side of [0,1]) {
    const thigh=side?J.ThighL:J.ThighR,shin=side?J.ShinL:J.ShinR;
    const top=side?J.UpperL:J.UpperR,arm=side?J.LowerL:J.LowerR;
    m.lathe(shin,M.Socks,[[0,.039],[.58,.063],[.81,.056]],{count:6});
    m.lathe(thigh,M.Pants,[[.68,.066],[.848,.082],[1,.08],[1.388,.089],[1.83,.11],[2.16,.092]],
      {count:7,bind:y=>({id:shin,other:thigh,weight:Math.max(0,Math.min(1,(y-.82)/.36)),otherStart:1})});
    m.oval(side?J.ShoeL:J.ShoeR,M.Cleat,[0,-.027,.056],[.059,.067,.156],1,undefined,6,4);
    m.lathe(arm,M.Sleeve,[[0,.03],[.74,.052],[1,.048],[1.53,.06]],
      {count:6,bind:y=>({id:arm,other:top,weight:y>1 ? 1 : y===1 ? .48 : 0,otherStart:1})});
    m.lathe(top,M.Uniform,[[.34,.076],[.878,.094],[1.195,.072],[1.27,.008]],{count:7});
    if(!runner && side)m.oval(J.PalmL,M.Leather,[0,.022,0],[.124,.155,.083]);
    else m.oval(side?J.PalmL:J.PalmR,hand,[0,0,0],[.046,.067,.041],1,undefined,6,3);
  }
  return m.build();
}

export function athlete(role:Role,detail:boolean,distant=!detail) {
  if(distant && (role==='runner'||role==='fielder'))return distantPlayer(role==='runner');
  const m=new Surface(detail);
  dress(m,role);
  head(m,role);
  if(role==='batter') {
    bat(m);battingGloves(m);
  } else {
    if(role==='pitcher')fingers(m);
    else closedHand(m,J.PalmR,role==='runner'?M.Glove:M.Skin,1);
    if(role==='runner'||role==='umpire')closedHand(m,J.PalmL,role==='runner'?M.Glove:M.Skin,-1);
    else leather(m,role==='catcher');
    if(role==='catcher')guards(m);
  }
  return m.build();
}

/** Only the fastest parts need extra samples during the shutter interval.
 * Their transforms and materials come from the same bones as the full kit. */
export function shutterShape(batter:boolean) {
  const m=new Surface(false);
  if(batter) {
    m.lathe(J.Bat,M.Wood,[
      [.086,.013],[.193,.014],...BARREL_PROFILE,[TIP,.026],[TIP,.001],
    ],{count:12});
  }
  for(const lower of batter?[J.LowerR,J.LowerL]:[J.LowerR]) {
    const palm=lower===J.LowerR?J.PalmR:J.PalmL;
    m.lathe(lower,M.Sleeve,[[.148,.031],[.305,.036],[.736,.049],[.972,.042]],{count:8});
    if(batter)m.oval(palm,M.Glove,[0,0,0],[.038,.045,.037]);
    else m.oval(palm,M.Skin,[0,-.016,-.018],[.038,.059,.032]);
  }
  return m.build();
}

export function baseball() {
  const m=new Surface(true);
  m.oval(J.Hip,M.Ball,[0,0,0],[1,1,1],1,undefined,24,16);
  return m.build();
}
