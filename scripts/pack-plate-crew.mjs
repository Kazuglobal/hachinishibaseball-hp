/** Pack original Blender layers. Player, glove and umpire can move independently. */
import sharp from 'sharp';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stat } from 'node:fs/promises';

const root=process.env.PLATE_RENDER_OUT || join(tmpdir(),'plate-crew');
const dest='src/assets/images/game/plate-crew.webp';
const layers=[];
const scale=3;
const width=5*160*scale, height=(208+164+48)*scale;
for (const [name,w,h,y] of [['umpire',160,208,0],['catcher',144,164,208],['mitt',48,48,372]]) {
  for (let frame=0;frame<5;frame++){
    const file=join(root,name+frame+'.png');
    const {width:iw,height:ih,hasAlpha}=await sharp(file).metadata();
    if(iw!==w*scale || ih!==h*scale || !hasAlpha) throw Error('Invalid plate layer '+file);
    layers.push({input:file,left:frame*w*scale,top:y*scale});
  }
}
await sharp({create:{width,height,channels:4,background:'#00000000'}})
  .composite(layers)
  .webp({quality:89,alphaQuality:94,effort:6,smartSubsample:true})
  .toFile(dest);
console.log(dest,Math.round((await stat(dest)).size/1024)+' KiB');

const kit='src/assets/images/game/player-gear.webp';
const gear=Array.from({length:6},(_,i)=>({
  input:join(root,'gear'+i+'.png'),left:i*240,top:0,
}));
await sharp({create:{width:1440,height:240,channels:4,background:'#00000000'}})
  .composite(gear)
  .webp({quality:91,alphaQuality:98,effort:6,smartSubsample:true})
  .toFile(kit);
console.log(kit,Math.round((await stat(kit)).size/1024)+' KiB');
