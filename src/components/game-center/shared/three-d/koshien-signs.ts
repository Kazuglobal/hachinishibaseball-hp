/** Atlas for the lettering visible on the field walls and around the rim.
 * Typeset the boards in the game, so the photos themselves never ship. */
export const SIGN = {
  stadium:20, centre:21, foul:22, press:23, clock:24, towerLeft:25, towerRight:26,
  eye:27, flag:28, crest:29, headline:30, school:31, ribbon:32, kiosk:33,
};
const W=2048,H=1024;
const pieces=[
  [0,677,304,304],[320,677,150,337],[486,677,150,337],[652,677,144,337],
  [812,677,240,160],[1068,677,240,160],[1324,677,712,160],
  [812,853,460,150],[1288,853,454,150],[1758,853,278,150],
];

/** Inset the UVs into the black or coloured bleed to keep mipmaps clean. */
export function signUV(index:number,from=0,to=1):[number,number,number,number] {
  const [x,y,w,h]=index<24 ? [(index%4)*512,Math.floor(index/4)*110,512,110] : pieces[index-24];
  return [(x+5+from*(w-10))/W,(y+5)/H,(x+5+to*(w-10))/W,(y+h-5)/H];
}

const walls=['SUNSTAR','Panasonic','東進ハイスクール','at home','マクニカ','朝日新聞','住友化学','Joshin','LOTTE','ほけんの窓口'];
const boards=[
  ['関西ペイント','#fce33d','#23282a'],['SSK','#fffefa','#da243c'],
  ['ホーチキ','#fafafa','#2b3241'],['Mizuno','#164c88','#ffffff'],
  ['Iwatani','#ffffff','#c92329'],['SEDIA','#f0f2ec','#1e448b'],
  ['Joshin','#dd2735','#ffffff'],['LOTTE','#fefdf6','#c82637'],
  ['東進ハイスクール','#146e67','#ffffff'],['ZETT','#f2c91b','#14254e'],
];
const dark='#132230',green='#124134',cream='#fffcea';
const fonts='"Yu Gothic",Meiryo,sans-serif';

export function koshienSigns():HTMLCanvasElement {
  const img=document.createElement('canvas');
  img.width=W;img.height=H;
  const c=img.getContext('2d')!;
  c.fillStyle=dark;c.fillRect(0,0,W,H);
  c.textAlign='center';c.textBaseline='middle';
  function block(i:number,name:string,bg:string,fg:string,size:number,font='bold') {
    const [x,y,w,h]=i<24 ? [(i%4)*512,Math.floor(i/4)*110,512,110] : pieces[i-24];
    c.fillStyle=bg;c.fillRect(x,y,w,h);
    c.fillStyle=fg;
    c.font=font+' '+size+'px Arial,'+fonts;
    c.fillText(name,x+w/2,y+h*.545,w*.932);
  }
  walls.forEach((name,i)=>block(i,name,green,cream,i===3?82:79,i===7?'italic 900':'900'));
  boards.forEach(([name,bg,fg],i)=>block(10+i,name,bg,fg,82,[1,3,6,9].includes(i)?'italic 900':'900'));
  block(SIGN.stadium,'阪 神 甲 子 園 球 場','#163c37',cream,60);
  block(SIGN.centre,'118',green,cream,87);
  block(SIGN.foul,'95',green,cream,87);
  block(SIGN.press,'KOSHIEN  STADIUM','#193329','#d2d2ab',62);
  block(SIGN.clock,'',dark,'#fff',44);
  c.save();c.translate(152,797);
  c.lineWidth=3;c.strokeStyle='#abaeaa';
  c.beginPath();c.arc(0,0,101,0,Math.PI*2);c.stroke();
  for(let i=0;i<60;i++){
    c.rotate(Math.PI/30);
    c.fillStyle=cream;
    if(i%5===0)c.fillRect(-4,-96,8,17);
    else c.fillRect(-1,-95,2,8);
  }
  // A fixed afternoon start for all replays.
  for(const [a,w,length] of [[1.12,10,62],[.105,6,88]]) {
    c.save();c.rotate(a);c.fillRect(-w/2,-length,w,12+length);c.restore();
  }
  c.font='bold 47px Georgia,serif';c.fillText('CITIZEN',0,135);
  c.restore();
  for(const i of [SIGN.towerLeft,SIGN.towerRight]) {
    const [x,y,w,h]=pieces[i-24];
    block(i,'',i===SIGN.towerLeft?'#e1ac37':'#bd3135',cream,38);
    c.save();c.translate(x+w*.5,y+h*.49);c.rotate(-Math.PI*.5);
    c.font='italic 900 69px Arial';c.fillStyle=i===SIGN.towerLeft?'#132839':'#fffff3';
    c.fillText(i===SIGN.towerLeft?'Asahi':'Joshin',0,4,h*.9);c.restore();
  }
  block(SIGN.eye,'','#102e27','#ffe69b',42);
  c.font='bold 107px '+fonts;c.fillText('山',724,780);c.fillText('九',724,921);
  block(SIGN.flag,'','#fffef8','#c52239',39);
  c.beginPath();c.arc(932,757,48,0,Math.PI*2);c.fill();
  block(SIGN.crest,'八 戸 西','#122743',cream,52);
  block(SIGN.headline,'HACHINOHE   NISHI','#0e222a','#f9e6b2',70);
  block(SIGN.school,'八 戸 西','#182b4f',cream,80);
  block(SIGN.ribbon,'港 ク ラ ブ','#811d37',cream,80);
  block(SIGN.kiosk,'甲 子 園','#105043',cream,62);
  return img;
}
