import { step } from '../motion-curve';
import { isRival, type RivalUniform, type UniformId } from '../uniform-preference';
import { Joint as J } from './skeleton';
import { Surface, Material as M, type Bind } from './surface';
export type Role='batter'|'pitcher'|'catcher'|'umpire'|'fielder'|'runner';

const rivalColors = {
  maruta:{under:'142448',shirt:'bdc7d1',cap:'13223c',brim:'15203a',leather:'b74b2e',lace:'9b4d28'},
  komaru:{under:'161b38',shirt:'f5efe0',cap:'171c36',brim:'771b32',leather:'912436',lace:'a9674b'},
  ichiko:{under:'15223f',shirt:'d1d4da',cap:'172644',brim:'15223d',leather:'252328',lace:'9f623b'},
  seiai: {under:'111932',shirt:'f9f7ef',cap:'1b284f',brim:'17213c',leather:'883f31',lace:'b57444'},
} satisfies Record<RivalUniform,Record<'under'|'shirt'|'cap'|'brim'|'leather'|'lace',string>>;

// RGB albedo and specular intensity. Separate materials keep wool, the
// batting helmet, wood, leather and compression sleeves under one draw call.
export function palette(kit:UniformId,role:Role) {
  const gray=kit==='gray-red', ump=role==='umpire', classic=kit==='classic';
  const rival=!ump && isRival(kit)?rivalColors[kit]:undefined;
  const under=rival?.under ?? (gray?'811632':classic?'162b4c':'1d2845');
  const shirt=rival?.shirt ?? (gray?'c7cbd0':classic?'f7f6ef':'fafbff');
  const cap=rival?.cap ?? (gray?'95283f':classic?'102445':'172039');
  const brim=rival?.brim ?? (classic?'102445':'15203a');
  const shell=classic?'102144':'141b2b';
  const leather=rival?.leather ?? (role==='pitcher'&&!classic?(gray?'bd844e':'cfa571'):'a7592c');
  const boot=classic?'141d2d':'10131a';
  const colors:[string,number][]=[
    [shirt,.04],[ump?'47505b':shirt,.04],[brim,.045],[under,.06],['e4ac4c',.26],
    ['dc9869',.13],['a95543',.05],['211c1d',.04],['fffef6',.08],[leather,.19],
    [rival?.lace ?? 'e1a261',.15],['5b2e1d',.12],[boot,.27],[shell,.64],
    ['9bafbb',.48],['de9855',.22],['2c2630',.13],['eeeef0',.16],[under,.045],
    ['fffffa',.11],['101724',.16],['b91e2b',.1],[shirt,.04],['0b121d',.07],
    ['72919e',.07],['243b59',.26],['342222',.3],['a0adbb',.08],['09172d',.07],
    [under,.09],[cap,.054],[role==='pitcher'&&classic?'d89466':under,.068],
    [shirt,.046],[under,.05],[rival?'eeefeb':boot,.27],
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
      m.patch(ump?M.Pants:M.Uniform,4,4,false,(i,j)=>{
        const t=a+(i-2)*.039;
        const k=[.92,1,1.035,1.01,.95][j];
        return {p:[k*.164*Math.sin(t),[.06,.07,.091,.11,.122][j],k*.118*Math.cos(t)],
          light:[.73,.95,1,.93,.72][j]};
      },()=>({id:J.Hip}));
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
  ],{bind:layer,count:detailed?48:20,shape:(v,a,y)=>{
    const side=Math.sin(a),front=Math.cos(a);
    const wrinkle=(.0032*Math.sin(52*y+5*side)+.0036*Math.cos(114*y+4*front+side*3))*
      (1-step(.21,.414,y))+.0029*Math.sin(a*12+y*8)*step(.21,.41,y);
    v.p[0]+=side*wrinkle; v.p[2]+=front*wrinkle;
    v.uv![1]=(.594-y)/.5;
    v.light!*=1-.18*step(.66,1,Math.abs(side))*step(.29,.44,y);
  }});
  m.lathe(J.Chest,ump?M.Rib:M.Collar,[
    [.033,.09,.087,0,.61],[.075,.095,.085,.002],[.096,.084,.074,.006],
    [.101,.083,.073,.006],[.109,.066,.059,.006,.72],
  ],{count:detailed?28:14,shape:(v,a)=>{v.p[1]-=.014*Math.max(0,Math.cos(a))**3;}});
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
    ],{radiusY:.435,count:detailed?16:8,shape:(v,_a,y)=>{v.uv![1]=y;}});
    m.lathe(thigh,M.Pants,[
      [.293,.056,.063,-.007,.6],[.309,.066,.072,-.006,.74],[.329,.068,.073,-.004],
      [.336,.075,.079,-.004,.94],[.348,.078,.082,.001],[.358,.071,.071,.003,.91],
      [.375,.076,.078,.002],[.404,.068,.08,.012],[.439,.071,.082,.011],
      [.474,.073,.079,.006],[.493,.077,.077,.006],[.53,.078,.081,.008],
      [.614,.084,.092,.008],[.691,.095,.103,.005],[.738,.102,.109,.003],
      [.785,.106,.114,-.004],[.824,.108,.122,-.01],[.858,.103,.126,-.012],
      [.889,.102,.125,-.013],[.921,.094,.119,-.009],[.953,.085,.108,-.003,.88],
      [.976,.083,.103,-.002,.84],
    ],{bind:link,count:detailed?28:12,shape:(v,a,y)=>{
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
  m.lathe(j,M.Cleat,[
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
  const count=m.detail?24:12;
  const shirt=role==='umpire'?M.Umpire:M.Upper;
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
    [.109,.058,.062,0,.59],[.115,.075,.076,0,.77],[.119,.079,.079,0,.9],[.128,.079,.08],
    [.149,.075,.074],[.183,.079,.079],[.242,.082,.087],[.302,.088,.091],
    [.347,.079,.08],[.379,.054,.066],[.399,.026,.034],[.402,.004,.005],
  ],{radiusY:.314,count,shape:(v,a,y)=>{
    const fold=(.0024*Math.cos(4*a+28*y)+.0019*Math.sin(7*a+13*y))*(1-step(.24,.38,y));
    v.p[0]+=fold*Math.sin(a);
    v.p[1]+=.004*Math.cos(2*a+y*28);
    v.p[2]+=(.0032*Math.sin(3*a+22*y)+fold)*Math.cos(a);
    v.uv![1]=y;
    v.light!*=(1-.069*Math.max(0,-fold/.0043));
  }});
}
