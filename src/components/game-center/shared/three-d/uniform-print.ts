import { CLASSIC_PINSTRIPE_MARK, RED_CAP_MARK, NISHI_GLYPHS, NISHI_OFFSETS } from '../photo-uniform-mark';
import { rivalCap, rivalChest, rivalSleeve } from '../rival-uniform';
import { isRival, RIVAL_UNIFORMS, type UniformId } from '../uniform-preference';

const navy='#152847';
const red='#ae1934';
type Paint=CanvasRenderingContext2D;

function canvas(w:number,h:number) {
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d')!;
}

function stitch(g:Paint,path:Path2D,thread:string,edge:string,width:number) {
  g.lineJoin='round';
  g.strokeStyle=edge;
  g.lineWidth=width;
  g.stroke(path);
  g.fillStyle=thread;
  g.fill(path);
}

/** 256px patches. Home caps and sleeves occupy two rows. Each CPU kit
 * has a column in the next three rows for its cap and two sleeves. */
export function insignia() {
  const g=canvas(256*Math.max(4,RIVAL_UNIFORMS.length),256*5);
  for(let j=0;j<4;j++) {
    g.save();
    g.translate(128+256*j,128);
    g.scale(16,16);
    const mark=new Path2D(j===2?RED_CAP_MARK:j===3
      ?'M-5 -6 H-2 L3 2 V-4 H2 V-6 H6 V-4 H5 V6 H3 L-3 -2 V4 H-2 V6 H-6 V4 H-5 Z'
      :CLASSIC_PINSTRIPE_MARK);
    const thread=j===1?'#ffebc5':j===3?'#f4d69a':'#fffefa';
    stitch(g,mark,thread,j===2?'#642134':'#0c152b',j===1?1.08:.46);
    // A raised thread edge and short overlapping satin stitches. Mipmaps
    // integrate these fine details as the player recedes from the camera.
    g.clip(mark);
    g.strokeStyle='#6b55405a';g.lineWidth=.49;g.stroke(mark);
    g.translate(-.08,-.105);g.strokeStyle='#fffdf9df';g.lineWidth=.29;g.stroke(mark);
    for(let i=-66;i<=66;i++) {
      const y=.13*i;
      g.beginPath();g.moveTo(-7,y+.3);g.bezierCurveTo(-1,y-.6,3,y+.34,7,y-.23);
      g.strokeStyle=i%2?'#fffdfca8':'#5a535125';g.lineWidth=.075;g.stroke();
    }
    g.restore();
  }
  g.textAlign='center';
  g.fillStyle=navy;
  g.font='900 43px "Yu Gothic",sans-serif';
  g.fillText('あおもり',128,369,212);
  g.font='900 29px Arial,sans-serif';
  g.fillText('AOMORI',128,402,182);
  g.font='900 28px Arial,sans-serif';
  g.fillText('HACHINOHE',128,456,217);

  // The gold insignia on the grey sleeve sits above the red place name.
  g.save();g.translate(384,354);
  const circle=(x:number,y:number,r:number,fill:string)=>{
    g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
  };
  circle(0,0,75,'#fffff9');circle(0,0,68,'#bda45b');circle(0,0,64,'#fff4ce');
  for(const s of [-1,1])for(let i=0;i<7;i++){
    const a=s*(.15+.286*i);
    g.save();g.rotate(a);g.translate(0,53);g.rotate(s*.43);
    g.beginPath();g.ellipse(0,0,13,5,0,0,Math.PI*2);g.fillStyle='#384331';g.fill();g.restore();
  }
  for(let i=0;i<5;i++){
    g.rotate(.4*Math.PI);
    const blossom=new Path2D('M0 0 Q-36 -38 -10 -44 L0 -37 L10 -44 Q36 -38 0 0');
    stitch(g,blossom,'#f9d563','#956827',2.6);
  }
  circle(0,0,8,'#826328');
  g.restore();
  g.fillStyle='#9a1836';g.font='900 33px Arial,sans-serif';g.fillText('HACHINOHE',384,472,220);

  circle(640,384,85,navy);circle(640,384,76,'#f3f5fa');circle(640,384,69,navy);
  g.save();g.translate(640,384);g.scale(7,7);
  g.fillStyle='#f3f5fa';g.fill(new Path2D(CLASSIC_PINSTRIPE_MARK));g.restore();
  for(const [i,{id}] of RIVAL_UNIFORMS.entries()) {
    g.save();
    g.translate(128+i*256,640);
    rivalCap(g,id);
    g.translate(0,256);
    rivalSleeve(g,id,true);
    g.translate(0,256);
    rivalSleeve(g,id,false);
    g.restore();
  }
  return g.canvas;
}

function chestLetters(g:Paint){
  g.save();
  g.translate(256,173);
  g.scale(9.7,10);
  g.translate(-17.4,-4.3);
  NISHI_GLYPHS.forEach((glyph,i)=>{
    g.save();g.translate(NISHI_OFFSETS[i],[.8,.23,0,.23,.8][i]);
    stitch(g,new Path2D(glyph),red,'#fffaf1',.92);
    g.restore();
  });
  g.restore();
}

/** UV seam on the right flank. In this coordinate system the centre
 * placket is at 256 and the wearer's left chest is at increasing U. */
export function jerseyInk(kit:UniformId,number:number) {
  const g=canvas(1024,512);
  const ink=kit==='gray-red'?red:navy;
  const label=(text:string,x:number,y:number,font:string,limit:number,size:number)=>{
    g.textAlign='center';g.textBaseline='middle';g.font=font;g.lineJoin='round';
    g.strokeStyle=ink;g.lineWidth=size+3;g.strokeText(text,x,y,limit);
    g.strokeStyle='#fcfaf0';g.lineWidth=size;g.strokeText(text,x,y,limit);
    g.fillStyle=ink;g.fillText(text,x,y,limit);
  };
  g.fillStyle='#31426040';g.fillRect(242,57,2,424);
  g.fillStyle='#000b2738';g.fillRect(269,54,3,436);
  g.fillStyle='#ffffffb0';g.fillRect(265,55,3,429);
  for(const y of [86,147,218,292,366,445]){
    g.beginPath();g.arc(256,y,6,0,Math.PI*2);
    g.fillStyle=kit==='gray-red'?'#b6bdc4':'#fffefb';g.fill();
    g.strokeStyle='#52576790';g.lineWidth=1.5;g.stroke();
    g.fillStyle='#72747b';g.fillRect(253,y-1,2,2);g.fillRect(257,y-1,2,2);
  }
  if(kit==='classic-pinstripe') {
    g.save();g.translate(348,186);g.scale(9.35,9.58);
    stitch(g,new Path2D(CLASSIC_PINSTRIPE_MARK),navy,'#081631',.12);
    g.restore();
  } else if(isRival(kit)) {
    g.save();
    g.translate(kit==='maruta'?340:256,175);
    if(kit==='komaru')g.scale(1.07,1.14);
    if(kit==='ichiko')g.scale(1.1,1.1);
    if(kit==='seiai')g.scale(1.1,1.22);
    rivalChest(g,kit);
    g.restore();
  } else if(kit==='gray-red')chestLetters(g);
  else label('NISHI',256,183,'900 86px Georgia, serif',312,6);

  if(kit==='classic'){
    label('NISHI',768,112,'900 48px Arial',235,4);
    label(String(number),768,263,'900 276px Arial',281,11);
  } else {
    // Keep the number legible against the fine stripes in the mound camera.
    g.fillStyle=kit==='gray-red'?'#e4e7ea':'#f9fafb';
    g.fillRect(637,89,262,256);
    g.strokeStyle='#74819566';g.lineWidth=1.3;g.setLineDash([3,2]);g.strokeRect(641,93,254,248);
    g.font='bold 253px Arial,sans-serif';g.textAlign='center';g.fillStyle=ink;
    g.fillText(String(number),768,303,211);
  }
  return g.canvas;
}
