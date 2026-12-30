import { step } from '../motion-curve';
import type { UniformId } from '../uniform-preference';
import { CLASSIC_PINSTRIPE_MARK } from '../photo-uniform-mark';
import { angles } from './space';
import { Joint as J } from './skeleton';
import { Surface, Material as M, type Bind } from './surface';
export type Role='batter'|'pitcher'|'catcher'|'umpire'|'fielder'|'runner';

const pin='#10274b', red='#b4192c';
/** UV seam on the right flank. The same ink wraps a bent torso at any
 * angle. Left-handed players mirror bones, never the lettering. */
export function jerseyInk(kit:UniformId,number:number) {
  const c=document.createElement('canvas');
  c.width=1024;c.height=512;
  const g=c.getContext('2d')!;
  const ink=kit==='gray-red'?red:pin;
  const old=kit==='classic-pinstripe';
  if(old) {
    g.fillStyle='rgba(33,57,88,.36)';
    for(let i=0;i<1024;i+=22)g.fillRect(i,0,1.8,512);
  }
  const label=(text:string,x:number,y:number,font:string,limit:number,size:number)=>{
    g.textAlign='center';g.textBaseline='middle';g.font=font;g.lineJoin='round';
    g.strokeStyle=ink;g.lineWidth=size+3;g.strokeText(text,x,y,limit);
    g.strokeStyle='#fcfaf0';g.lineWidth=size;g.strokeText(text,x,y,limit);
    g.fillStyle=ink;g.fillText(text,x,y,limit);
  };
  g.fillStyle='#31426040';g.fillRect(242,28,2,453);
  g.fillStyle='#000b2738';g.fillRect(269,22,3,468);
  g.fillStyle='#ffffffb0';g.fillRect(265,28,3,456);
  if(old) {
    g.save();g.translate(343,192);g.scale(8.5,8.5);
    g.fillStyle=ink;g.fill(new Path2D(CLASSIC_PINSTRIPE_MARK));g.restore();
  } else {
    label('NISHI',256,183,'900 86px Georgia, serif',312,6);
  }
  for(const y of [95,145,223,299,368,449]){
    g.beginPath();g.arc(256,y,6,0,Math.PI*2);
    g.fillStyle='#fffdf5';g.fill();g.strokeStyle='#6b6c7188';g.lineWidth=1.5;g.stroke();
    g.fillStyle='#72747b';g.fillRect(253,y-1,2,2);g.fillRect(257,y-1,2,2);
  }
  label('NISHI',768,112,'900 48px Arial',235,4);
  label(String(number),768,263,'900 276px Arial',281,11);
  g.fillStyle='#1d293a10';for(let i=1;i<512;i+=4)g.fillRect(0,i,1024,1);
  return c;
}

// RGB albedo and specular intensity. Separate materials keep wool, the
// batting helmet, wood, leather and compression sleeves under one draw call.
export function palette(kit:UniformId,role:Role) {
  const gray=kit==='gray-red', ump=role==='umpire', under=gray?'a92232':'162b4c';
  const shirt=gray?'bcc1c6':'f7f6ef';
  const colors:[string,number][]=[
    [shirt,.04],[ump?'47505b':shirt,.04],['102445',.06],[under,.06],['e4ac4c',.26],
    ['dc9869',.13],['a95543',.05],['211c1d',.04],['fffef6',.08],['a7592c',.19],
    ['e1a261',.15],['5b2e1d',.12],['141d2d',.32],[gray?'611527':'102144',.57],
    ['9bafbb',.48],['de9855',.22],['2c2630',.13],['eeeef0',.16],[under,.045],
    ['fffffa',.11],['101724',.16],['b91e2b',.1],[shirt,.04],['0b121d',.07],
    ['72919e',.07],['243b59',.26],['342222',.3],['a0adbb',.08],['09172d',.07],
    ['162749',.12],['eed598',.18],[role==='pitcher'&&kit==='classic'?'d89466':under,.09],
  ];
  return new Float32Array(colors.flatMap(([hex,spec])=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).concat(spec)));
}

export function dress(m:Surface,role:Role) {
  const detailed=m.detail, ump=role==='umpire', receiver=role==='catcher';
  const shirt=ump?M.Umpire:receiver?M.Uniform:M.Kit;
  const layer=(y:number):Bind=>({id:J.Hip,other:J.Chest,weight:step(.031,.495,y),otherStart:.503});
  // The belt is independent of chest rotation. The ribs take up the
  // difference progressively from the lower back towards the armpits.
  m.lathe(J.Hip,M.Boot,[[.066,.159,.115],[.073,.163,.117],[.111,.16,.115],[.119,.152,.106]]);
  if(detailed) {
    for(const a of [-2.98,-2.19,-1.26,-.45,.45,1.26,2.19,2.98]){
      m.oval(J.Hip,M.Pants,[.159*Math.sin(a),.09,.116*Math.cos(a)],[.01,.031,.007],.98,angles(a),7,4);
    }
    m.oval(J.Hip,M.Metal,[0,.091,.116],[.036,.021,.006],1,undefined,8);
    m.oval(J.Hip,M.Boot,[0,.093,.121],[.028,.016,.003],1,undefined,8);
    m.tube(J.Hip,M.Metal,[-.028,.09,.126],[.008,.09,.126],.0026);
  }
  m.lathe(J.Hip,shirt,[
    [.1,.135,.083,0,.58],[.12,.157,.111,0,.76],[.14,.18,.127,-.004,.91],
    [.16,.177,.122,0,1],[.174,.167,.114,.002,.91],[.187,.172,.128,.004,.93],
    [.201,.174,.122,.003],[.235,.171,.12,.005],[.269,.169,.118,.006],
    [.31,.178,.125,.009],[.354,.186,.135,.011],[.42,.2,.144,.012],
    [.466,.214,.14,.013],[.508,.212,.12,.007],[.537,.2,.103,.002],
    [.565,.156,.087,-.004],[.581,.086,.074,-.003,.82],[.586,.04,.049,-.003,.72],
  ],{bind:layer,count:detailed?34:14,shape:(v,a,y)=>{
    const side=Math.sin(a),front=Math.cos(a);
    const wrinkle=(.0032*Math.sin(52*y+5*side)+.0036*Math.cos(114*y+4*front+side*3))*
      (1-step(.21,.414,y))+.0029*Math.sin(a*12+y*8)*step(.21,.41,y);
    v.p[0]+=side*wrinkle; v.p[2]+=front*wrinkle;
    v.uv![1]=(.594-y)/.5;
    v.light!*=1-.18*step(.66,1,Math.abs(side))*step(.29,.44,y);
  }});
  m.lathe(J.Chest,M.Rib,[[.036,.093,.083],[.084,.09,.077],[.105,.076,.067],[.111,.05,.051]]);
  m.lathe(J.Chest,ump?M.Umpire:M.Trim,[[.06,.109,.095],[.079,.104,.091],[.088,.085,.075]],{
    shape:(v,a)=>{v.p[1]-=.056*Math.max(0,Math.cos(a))**5;v.p[2]+=.009;}
  });
  m.lathe(J.Neck,M.Skin,[
    [0,.081,.075,0,.61],[.4,.074,.067,0,.78],[.79,.06,.062,.003,.77],[1,.067,.062,.008,.75],
  ]);
  const sock=ump?M.Pants:M.Socks;
  for(const i of [0,1]) {
    const thigh=i?J.ThighL:J.ThighR, shin=i?J.ShinL:J.ShinR;
    const side=i?-1:1;
    const pocket=i?J.PocketL:J.PocketR;
    const link=(y:number):Bind=>y<.54
      ? {id:shin,other:thigh,weight:step(.352,.513,y),restY:.435,otherY:.438,otherStart:.435}
      : {id:thigh,other:pocket,weight:step(.628,.935,y),restY:.438,start:.435,otherY:1,otherStart:.873};
    m.lathe(shin,sock,[
      [0,.037,.04],[.096,.042,.047],[.181,.048,.055,-.005],[.258,.059,.067,-.009],
      [.302,.057,.063,-.006],[.329,.049,.053],[.354,.037,.043],
    ],{radiusY:.435,count:detailed?14:7});
    if(!ump) for(const [y,tint] of [[.259,M.White],[.277,M.Gold]] as const)
      m.lathe(shin,tint,[[y,.0608,.069,-.008],[y+.01,.0611,.069,-.008]],{radiusY:.435,count:detailed?14:7});
    m.lathe(thigh,M.Pants,[
      [.293,.056,.063,-.007,.6],[.309,.066,.072,-.006,.74],[.329,.068,.073,-.004],
      [.336,.075,.079,-.004,.94],[.348,.078,.082,.001],[.358,.071,.071,.003,.91],
      [.375,.076,.078,.002],[.404,.068,.08,.012],[.439,.071,.082,.011],
      [.474,.073,.079,.006],[.493,.077,.077,.006],[.53,.078,.081,.008],
      [.614,.084,.092,.008],[.691,.095,.103,.005],[.738,.102,.109,.003],
      [.785,.106,.114,-.004],[.824,.108,.122,-.01],[.858,.103,.126,-.012],
      [.889,.102,.125,-.013],[.921,.094,.119,-.009],[.953,.085,.108,-.003,.88],
      [.976,.083,.103,-.002,.84],
    ],{bind:link,count:detailed?24:12,shape:(v,a,y)=>{
      // Blend a round leg into half of the pelvis. The inner panels touch
      // right below the fly and the outer panels meet the bottom of the belt.
      const merge=step(.704,.851,y), join=step(.764,.917,y);
      const sx=Math.sin(a),cz=Math.cos(a),flank=sx*side;
      const width=.153+.021*(1-step(.867,.955,y));
      const outer=(Math.max(-.015,flank)*width-.098)*side;
      const thighCurve=step(.619,.788,y)*(1-step(.789,.946,y));
      v.p[0]+=.009*thighCurve*sx;
      v.p[2]+=.012*thighCurve*cz;
      const weave=1-step(.708,.89,y);
      v.p[0]+=(outer-v.p[0])*(flank<0?merge:join);
      v.p[2]+=.0033*Math.sin(78*y+3.5*sx)*cz*weave;
      v.p[2]-=.008*step(.815,.966,y)*Math.max(0,-cz)*Math.pow(1-Math.abs(flank),5);
      if(y>=.824)v.n=[sx,.032+.089*step(.824,.949,y),cz];
      v.uv![1]=y;
      v.light!*=1-.275*step(.65,.838,y)*Math.max(-flank,0)
        -.136*step(.743,.849,y)*Math.pow(1-Math.abs(flank),13)*Math.max(0,-cz);
      v.light!*=1-.09*step(.633,.827,y)*Math.pow(Math.max(0,flank),53);
    }});
    shoe(m,i?J.ShoeL:J.ShoeR);
    arm(m,i?J.UpperL:J.UpperR,i?J.LowerL:J.LowerR,role);
  }
}

function shoe(m:Surface,j:J) {
  const count=m.detail?16:9;
  m.lathe(j,M.Boot,[
    [-.077,.047,.135,.052],[-.065,.056,.14,.054],[-.042,.058,.138,.053],
    [-.016,.054,.116,.035],[.016,.05,.075,.002],[.045,.049,.06,-.005],[.052,.042,.051,0,.68],
  ],{count,shape:(s,a,y)=>{s.p[1]-=.018*step(-.065,-.012,y)*Math.cos(a);}});
  m.lathe(j,M.Metal,[[-.083,.032,.09,.042],[-.077,.056,.14,.054],[-.068,.0565,.141,.054]],{count,light:.78});
  if(!m.detail) return;
  for(const side of [1,-1]) {
    m.cord(j,M.Seam,[[.049*side,.01,-.026],[.055*side,-.025,.057],[.046*side,-.023,.105]],.0031);
    m.cord(j,M.White,[[.055*side,-.014,.03],[.058*side,-.041,.061],[.043*side,-.038,.129]],.0036,.85);
    for(const z of [-.033,.072,.143])m.oval(j,M.Black,[.024*side,-.08,z],[.01,.01,.014],1,undefined,6,4);
  }
  for(let i=0;i<5;i++){
    const p=.051+i*.016,y=.008-i*.0091;
    m.tube(j,M.Seam,[-.019,y,p],[.019,y-.006,p+.009],.0029,.0029,.68,4);
  }
}

function arm(m:Surface,upper:J,lower:J,role:Role) {
  const count=m.detail?15:8;
  const shirt=role==='umpire'?M.Umpire:M.Uniform;
  const fabric=role==='umpire'?M.Skin:M.Sleeve;
  const end=.353;
  m.lathe(lower,fabric,[
    [.036,.027,.028],[.068,.033,.032],[.111,.035,.034],[.184,.04,.038],
    [.241,.05,.045],[.279,.052,.051],[.331,.046,.045],[.354,.046,.047],
    [.383,.045,.047],[.418,.052,.054],[.46,.057,.058],[.509,.059,.062],[.566,.055,.061],
  ],{count,bind:y=>({id:lower,other:upper,restY:end,otherY:.314,otherStart:end,weight:step(.286,.427,y)}),
    shape:(v,_a,y)=>{v.light!*=1-.12*step(.41,.52,y); v.uv![1]=y;}});
  if(role==='batter'||role==='runner') {
    m.lathe(lower,M.Wrist,[[.066,.036],[.079,.039],[.123,.039],[.13,.036]],{radiusY:end,count});
    m.lathe(lower,M.Glove,[[.088,.04],[.109,.041]],{radiusY:end,count});
  }
  m.lathe(upper,shirt,[
    [.107,.06,.064,0,.77],[.114,.074,.072,0,.81],[.129,.076,.078],
    [.149,.075,.074],[.183,.079,.079],[.242,.082,.087],[.302,.088,.091],
    [.347,.079,.08],[.379,.054,.066],[.399,.026,.034],[.402,.004,.005],
  ],{radiusY:.314,count,shape:(v,a,y)=>{
    v.p[1]+=.006*Math.cos(2*a+y*28);
    v.p[2]+=.0042*Math.sin(3*a+22*y)*Math.cos(a);
  }});
  if(role!=='umpire') {
    m.lathe(upper,M.Trim,[[.119,.077,.079],[.132,.078,.081]],{radiusY:.314,count});
    if(m.detail)m.lathe(upper,M.Gold,[[.14,.077,.078],[.144,.077,.078]],{radiusY:.314,count});
  }
}
