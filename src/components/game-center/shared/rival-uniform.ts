import { HACHI, ICHIKO, ICHIKO_CAP, KODAI, SEIAI, SEIAI_CAP } from './rival-lettering';
import type { RivalUniform } from './uniform-preference';

type Paint=CanvasRenderingContext2D;
const navy='#10152b', gold='#d6a650';
const paths=new Map<string,Path2D>();

// Shared outlines keep the helmet, cap and chest identical in both renderers.
// Construct paths on the first browser draw, never during server-side rendering.
function patch(c:Paint,outline:string,thread:string|CanvasGradient,edge:string,width:number) {
  let path=paths.get(outline);
  if(!path)paths.set(outline,path=new Path2D(outline));
  c.lineJoin='round';
  c.strokeStyle=edge;c.lineWidth=width;c.stroke(path);
  c.fillStyle=thread;c.fill(path,'evenodd');
}

/** Cap embroidery in a 200 by 200 square, centred at the origin. */
export function rivalCap(c:Paint,kit:RivalUniform) {
  c.save();
  const thread=c.createLinearGradient(0,-83,36,78);
  thread.addColorStop(0,'#dca546');thread.addColorStop(.28,'#ffdf87');
  thread.addColorStop(.62,'#dfa544');thread.addColorStop(.84,'#ffe296');thread.addColorStop(1,'#c68e2f');
  if(kit==='maruta') {
    patch(c,'M-87 38L-76 33 -23 -75 -6 -86 -1 -83 -3 -70 29 26 40 31 40 40 -5 40 -5 31 5 26 -3 0 -42 0 -54 26 -42 30 -42 39 -87 46Z M-36 -15H-7L-19 -53Z',
      thread,navy,6);
    patch(c,'M-48 -25L-57 -30 -56 -39 -5 -39 -5 -30 -15 -26 11 20 49 -29 36 -34 40 -43 90 -43 87 -33 75 -29 21 39 13 66 29 71 26 80 -37 87 -35 77 -17 70 -6 39Z',
      thread,navy,5);
  } else if(kit==='ichiko') {
    const red=c.createLinearGradient(-6,-86,25,74);
    red.addColorStop(0,'#ff6950');red.addColorStop(.52,'#ed402c');red.addColorStop(1,'#bf2b1e');
    patch(c,ICHIKO_CAP,red,'#fff2dc',7);
  } else if(kit==='seiai') {
    const white=c.createLinearGradient(-24,-80,23,80);
    white.addColorStop(0,'#f4f4ed');white.addColorStop(.36,'#fffefb');white.addColorStop(1,'#cdd0dc');
    for(const d of SEIAI_CAP)patch(c,d,white,'#13213d',4);
  } else {
    patch(c,'M-99 53Q-97 68 -85 50L-36 -46Q-56 -39 -63 -23Q-66 -17 -60 -14Q-74 5 -79 -10Q-74 -43 -20 -61Q-12 -63 -18 -52L-43 -4Q-19 -20 12 -50Q29 -65 44 -60Q54 -52 38 -46C21 -50 -12 -11 -33 -2C-13 0 -15 39 16 36C55 33 78 22 103 47C66 34 34 54 6 54C-33 56 -30 14 -49 8L-71 50Q-81 68 -97 69Q-108 68 -99 53Z',
      thread,navy,5);
    c.translate(48,4);c.transform(1,0,-.10,1,0,0);
    c.textAlign='center';c.textBaseline='middle';c.font='italic bold 65px Georgia,serif';
    c.fillStyle='#fff4d7';c.fillText('osei',0,0,106);
  }
  c.restore();
}

// A tall, gently arched slab serif wordmark. The variable widths and spacing
// are in garment coordinates and are independent of the browser's fonts.
export const MARUTA_A='M-41 29Q-30 20 -24 2L-34 7Q-34 -3 -25 -9L-20 -11L-10 -37Q-25 -42 -34 -25Q-33 -48 -12 -52L-2 -60 7 -54 17 -61Q14 -50 17 -41L34 17Q38 25 44 19L37 34Q30 39 21 30L13 6Q1 12 -13 7L-18 22  -7 21 -14 34Q-26 28 -40 39Z M-10 -5Q-1 -1 10 -6L1 -35Z';
export const KOMARU_LETTERS=[
  'M0 0H24V5L19 7V42L36 7L31 5V0H51V5L46 7L30 37L48 92L53 94V100H28V94L33 92L20 51L19 53V92L24 94V100H0V94L5 92V7L0 5Z',
  'M23 -1C40 -1 46 8 46 26V74Q46 101 23 101Q0 101 0 74V26Q0 -1 23 -1Z M23 7Q15 7 15 23V76Q15 93 23 93Q31 93 31 76V23Q31 7 23 7Z',
  'M43 28H36Q33 7 21 7Q13 7 13 19C13 36 45 48 45 75Q45 101 23 101Q15 101 9 96L6 100H0V68H8Q12 93 23 93Q32 93 32 80C32 60 0 47 0 23Q0 -1 21 -1Q31 -1 35 4L38 0H43Z',
  'M0 0H43V26H36L32 9H20V44H29L31 34H37V62H31L29 53H20V91H33L38 72H45V100H0V94L5 92V7L0 5Z',
  'M0 0H26V5L20 7V92L26 94V100H0V94L6 92V7L0 5Z',
].map((d,i)=>({d,x:[0,61,117,172,227][i],y:[7,2,0,2,7][i]}));

/** Centred on the wearer's left breast for maruta and on the placket for the other teams. */
export function rivalChest(c:Paint,kit:RivalUniform) {
  c.save();
  if(kit==='maruta') {
    patch(c,MARUTA_A,'#101424',gold,3.9);
    c.font='900 31px Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.lineJoin='round';c.strokeStyle=gold;c.lineWidth=2.6;c.strokeText('YAMADA',0,57,122);
    c.fillStyle='#101424';c.fillText('YAMADA',0,57,122);
  } else if(kit==='ichiko') {
    for(const {d,x,y,sy} of KODAI) {
      c.save();c.translate(x,y);c.scale(1,sy);
      patch(c,d,'#141833','#b33735',4);
      c.restore();
    }
    c.translate(4,35);c.scale(.42,.44);
    for(const {d,x} of ICHIKO) {
      c.save();c.translate(x,0);
      patch(c,d,'#731827','#221427',4.2);
      c.restore();
    }
  } else if(kit==='seiai') {
    for(const {x,strokes} of SEIAI) {
      c.save();c.translate(x,-63);
      for(const d of strokes)patch(c,d,'#110f29','#c7c5cd',3.6);
      // Finish the face in one colour across the overlapping brush strokes.
      c.fillStyle='#110f29';
      for(const d of strokes)c.fill(paths.get(d)!);
      c.restore();
    }
  } else {
    c.translate(-127,-53);
    KOMARU_LETTERS.forEach(({d,x,y})=>{
      c.save();c.translate(x,y);
      patch(c,d,navy,gold,4.6);
      c.restore();
    });
  }
  c.restore();
}

export function rivalSleeve(c:Paint,kit:RivalUniform,left:boolean) {
  c.save();
  if(kit==='maruta') {
    if(left) {
      for(let i=0;i<5;i++) {
        patch(c,'M0 9 C-37 -26 -42 -65 -12 -77L0 -65L12 -77C42 -65 37 -26 0 9Z','#f499ac','#c76580',3);
        c.rotate(.4*Math.PI);
      }
      c.beginPath();c.arc(0,0,14,0,Math.PI*2);c.fillStyle='#ffda89';c.fill();
    }
  } else if(kit==='ichiko') {
    if(left) {
      patch(c,HACHI,'#c52635','#962431',3);
    } else {
      patch(c,'M-83 2L-46 -36 -27 -18 0 -50 37 -21 56 -30 85 2H50L3 -31 -17 -3 -41 -20 -61 2Z','#216858','#174f4e',2);
      c.font='900 47px Arial,sans-serif';c.textAlign='center';
      c.fillStyle=navy;c.fillText('AOMORI',0,52,195);
    }
  } else if(kit==='seiai') {
    if(left) {
      c.font='900 93px "Yu Mincho",serif';c.textAlign='center';c.textBaseline='middle';
      c.lineWidth=4;c.strokeStyle=c.fillStyle='#110f29';
      c.strokeText('弘前',0,0,199);c.fillText('弘前',0,0,199);
    }
  } else if(left) {
    patch(c,'M0 -87L20 -23 85 -23 33 14 53 78 0 39 -53 78 -33 14 -85 -23 -20 -23Z','#971d34','#f8eed3',7);
    patch(c,'M0 -58L13 -14 55 -14 21 9 34 50 0 25 -34 50 -21 9 -55 -14 -13 -14Z','#f8eed3','#6d1029',3);
  } else {
    c.font='bold 103px "Yu Mincho",serif';c.textAlign='center';c.textBaseline='middle';
    c.fillStyle=navy;c.fillText('八戸',0,0,207);
  }
  c.restore();
}
