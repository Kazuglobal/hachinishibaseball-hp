import { SCHOOL_FIELD } from '../baseball-physics';

// One texture for the manual scoreboard, distance signs and the individual
// brush-lettered panels. Blank cells match the unscored practice ground.
export const MOTTO=['明るく','礼儀正しく','かっこよく'];
export function schoolSigns() {
  const c=document.createElement('canvas');
  c.width=1024;c.height=512;
  const g=c.getContext('2d')!;
  g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#10362e';g.fillRect(0,0,1024,256);
  g.strokeStyle='#f4f1db';g.lineWidth=5;
  g.strokeRect(3,3,760,220);
  g.font='bold 39px "Yu Mincho",serif';g.fillStyle='#fffbef';
  const titles=['チーム',...'一二三四五六七八九','計'];
  for(let i=0;i<titles.length;i++){
    const x=i===0?0:163+60*(i-1);
    if(i)g.fillRect(x-2,1,5,224);
    g.fillText(titles[i],x+(i?30:81),36,i?53:141);
  }
  for(const y of [69,146])g.fillRect(1,y,764,5);
  for(const [i,distance] of [SCHOOL_FIELD.FENCE_CENTER,SCHOOL_FIELD.FENCE_LINE].entries()) {
    g.font='900 96px Arial,sans-serif';g.fillText(String(distance),896,59+115*i,185);
  }
  g.font='bold 97px "Yuji Syuku", "HGP行書体", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif';
  let i=0;
  for(const letter of MOTTO.join('')) {
    const x=128*(i%8),y=256+128*Math.floor(i/8);
    g.fillStyle='#aaa997';g.fillRect(x,y,128,128);
    g.fillStyle='#fffefa';g.fillRect(x+3,y+3,122,122);
    g.fillStyle='#211929';
    g.fillText(letter,x+64,y+69,109);
    i++;
  }
  return c;
}
