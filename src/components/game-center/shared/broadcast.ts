import { clamp, FIELD, fenceDistanceAt, type PlayResult } from './baseball-physics';
import { fieldStage, renderStage } from './three-d/stage';
import { BALLPARK_LIGHT } from './ballpark-light.generated';
import { DEFENSE } from './field-defense';
import { BAGS, runnerRoute, sequenceFrame } from './relay';
import { flightView, fielderRoute, sprayLabel } from './broadcast-camera';
import { type Venue } from './game-settings';
import { flightPanel, outfieldStand } from '../games/homerun-challenge/scoreboard';
import { type ParkImages, drawInfield, fieldPanorama, standLayout, stands, stitchedBall, vignette, wash } from './stadium';
import { defenderFrame, extendedGlove, positionNumbers, runnerFrame } from './diamond-poses';
import { DIAMOND_WIDTH, drawAthlete } from './diamond-art';
import { opposingUniform, type UniformId } from './uniform-preference';

type Ctx = CanvasRenderingContext2D;
type View = ReturnType<typeof flightView>;
type Point = {x:number; y:number};
const tau = 2 * Math.PI;

function path(c:Ctx, points:Point[], color:string | CanvasGradient, line=0) {
  c.beginPath();
  for(const p of points) c.lineTo(p.x,p.y);
  if(line) {
    c.lineWidth=line; c.strokeStyle=color; c.stroke();
  } else {
    c.closePath(); c.fillStyle=color; c.fill();
  }
}
function oval(c:Ctx,p:Point,rx:number,ry:number,color:string) {
  c.beginPath(); c.ellipse(p.x,p.y,rx,ry,0,0,tau); c.fillStyle=color; c.fill();
}

const LABEL_FONT='bold 13px sans-serif';
const DISTANCE_FONT='italic 900 26px Arial';
const SEGMENTS=18;
const trailInk=Array.from({length:SEGMENTS},(_,i)=>{
  const t=(i+.5)/SEGMENTS,hot=clamp((t-.6)/.4,0,1);
  return 'rgba(255,'+Math.round(207+41*hot)+','+Math.round(101+115*hot)+','+t+')';
});

// Rasterize the translucent HUD once. Compiling three new gradient
// variations on the first live field frame can stall the GPU for a cut.
let overlays:{banner:HTMLCanvasElement;halo:HTMLCanvasElement}|undefined;
function flightPaint() {
  if(overlays)return overlays;
  const sheet=(w:number,h:number)=>{
    const image=document.createElement('canvas');
    image.width=w;image.height=h;
    return image.getContext('2d',{willReadFrequently:true})!;
  };
  const banner=sheet(2,116),halo=sheet(80,80);
  banner.fillStyle=wash(banner,0,116,'#041428ed','#061b307e','#0b224000');
  banner.fillRect(0,0,2,116);
  const light=halo.createRadialGradient(40,40,1,40,40,40);
  light.addColorStop(0,'#fffabbca');light.addColorStop(1,'#fbb54400');
  oval(halo,{x:40,y:40},40,40,'#f9c6671a');
  halo.fillStyle=light;
  halo.fillRect(0,0,80,80);
  return overlays={banner:banner.canvas,halo:halo.canvas};
}

let noise: HTMLCanvasElement | undefined;
function fieldGrain() {
  if (!noise) {
    noise = document.createElement('canvas');
    noise.width = noise.height = 256;
    const n = noise.getContext('2d')!;
    const pixels = n.createImageData(256,256);
    let seed=42;
    for(let i=0;i<pixels.data.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const v=seed>>>24;
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;
      pixels.data[i+3]=22;
    }
    n.putImageData(pixels,0,0);
  }
  return noise;
}

/** Prepare the first cut while the player is choosing a pitch or batting
 * stance. The call is idempotent inside a match and never gates input. */
export function prepareFlight(ctx:Ctx,images:ParkImages,uniform:UniformId) {
  flightPaint();
  if(ctx.canvas.dataset.renderer==='canvas') {
    outfieldAtlas(images,uniform);
    outfieldAtlas(images,opposingUniform(uniform));
    fieldGrain();
  }
  ctx.save();
  ctx.font=LABEL_FONT;
  // Resolve both HUD fonts before the camera follows the first hit.
  ctx.measureText('左中間・中堅・右翼　132 km/h　30°');
  ctx.font=DISTANCE_FONT;
  ctx.measureText('0123456789 m');
  ctx.restore();
}

function grain(c:Ctx,w:number,h:number) {
  c.fillStyle=c.createPattern(fieldGrain(),'repeat')!;
  c.fillRect(0,0,w,h);
}

function drawBags(c:Ctx,view:View) {
  const b=FIELD.BASE_PATH/Math.SQRT2;
  const {project}=view;
  const plate=project(0,0);
  // Mark the three-foot lane over the final half of the trip to first.
  const chalk='#fff9ebce';
  const half=b*.5;
  path(c,[project(half,half),project(half+.65,half-.65),project(b+.65,b-.65)],chalk,
    clamp(project(b,b).scale*.061,.65,3));
  for (const side of [-1,1]) {
    // Coach's boxes outside the foul lines.
    const corner=(run:number,off:number)=>project(side*(run+off),run-off);
    path(c,[corner(b-4,6),corner(b-4,4.35),corner(b+2,4.35),corner(b+2,6)],chalk,
      clamp(project(b*side,b).scale*.057,.54,2.5));
  }
  const x=.215;
  path(c,[plate,project(-x,x),project(-x,2*x),project(x,2*x),project(x,x)],'#fffcec');
  for (const [cx,cz] of [[-b,b],[0,2*b],[b,b]]) {
    const p=project(cx,cz);
    const r=Math.max(.286,2/p.scale);
    const surface=(y:number)=>[project(cx-r,cz,y),project(cx,cz+r,y),
      project(cx+r,cz,y),project(cx,cz-r,y)];
    const upper=surface(.098);
    oval(c,{x:p.x+.08*p.scale,y:p.y+r*p.scale*.29},r*p.scale*1.1,r*p.scale*.68,'#43241a59');
    path(c,surface(0),'#b19e86');
    path(c,upper,'#fffcef');
    if (p.scale>16) path(c,[upper[0],upper[3],upper[2]],'#f1d8b5',.044*p.scale);
  }
}

/** Every base, warning track, fence post, fielder and ball uses this frame's lens. */
function drawDiamond(c:Ctx, w:number, h:number, view:View, venue:Venue, sky:HTMLImageElement, play:PlayResult, reduced:boolean) {
  const {project,radial,horizon,lead}=view;
  const night=venue==='night';
  const wallBase = radial(fenceDistanceAt(0,venue),0);
  if (wallBase.y < 0) {
    c.fillStyle = '#173647';
    c.fillRect(0,0,w,h);
  } else if (night) {
    stands(c,sky,w,wallBase.y,'outfield',lead,true,wallBase.x);
    if (sky.naturalWidth) {
      const layout=standLayout(w,wallBase.y,lead,true,wallBase.x);
      outfieldStand(c,w,h,flightPanel(play,view.point.d),reduced ? 0 : view.action.time,layout);
    }
  } else {
    c.fillStyle=wash(c,0,wallBase.y,'#4982b9','#a2cced','#ebefe3');
    c.fillRect(0,0,w,h);
    if(sky.naturalWidth) c.drawImage(fieldPanorama(sky),-w*(.25+lead*.35),0,w*1.5,wallBase.y+1);
  }
  // The edge segments continue around foul territory, so shots down either line
  // still have a complete ground plane at long zoom.
  const fence=(deg:number, offset=0, y=0)=>radial(fenceDistanceAt(deg,venue)-offset,deg,y);
  const angles=Array.from({length:81},(_,i)=>-80+i*2);
  const wall=angles.map(a=>fence(a)), cap=angles.map(a=>fence(a,0,FIELD.FENCE_HEIGHT));
  c.fillStyle=night?'#20384a':'#587158';
  c.fillRect(0,wallBase.y,w,h-wallBase.y+10);
  c.save();
  c.beginPath();
  for(const p of wall)c.lineTo(p.x,p.y);
  c.lineTo(w*6,h*4);c.lineTo(-w*6,h*4);c.closePath();c.clip();
  c.fillStyle=night?wash(c,horizon,h,'#67914d','#3f8247','#236338'):
    wash(c,horizon,h,'#c8b59a','#bb9d7d','#916e53');
  c.fillRect(-10,0,w+20,h+10);
  // Diagonal mowing, locked to field space. Draw each band in perspective.
  for(const dir of [-1,1]) for(let x=-240;x<240;x+=18) {
    path(c,[project(x,-15),project(x+9,-15),project(x+9+dir*142,127),
      project(x+dir*142,127)], dir===1 ? '#d8e07220' : '#0b3b3b1e');
  }
  drawInfield(c,project,night);
  const plate=project(0,0);
  for(const s of [-45,45]){
    path(c,[plate,fence(s)],'#fffcf3ef',Math.max(1, h/375));
  }
  drawBags(c,view);
  path(c,[...wall,...angles.map(a=>fence(a,5.2)).reverse()],night?'#965838':'#907259');
  grain(c,w,h);
  c.restore();

  path(c,[...wall,...cap.slice().reverse()],wash(c,cap[40].y,wall[40].y,'#214958','#0b3236'));
  for(let i=0;i<wall.length;i+=2)path(c,[wall[i],cap[i]],'#041a2b6e',1);
  path(c,cap,'#ffcb57',Math.max(1.2,h*.003));
  c.fillStyle='#e3f0c5'; c.textAlign='center';
  for (const a of [-44,0,44]) {
    const p=fence(a,0,.8);
    c.font='bold '+clamp(p.scale*1.7,7,19)+'px Arial';
    c.fillText(String(fenceDistanceAt(a===0?0:45,venue)),p.x,p.y);
  }
  for(const s of [-45,45]) path(c,[fence(s),fence(s,0,20)],'#ffcf54',Math.max(1.5,h*.004));
  vignette(c,w,h);
}

export function outfieldAtlas(images: ParkImages, uniform: UniformId) {
  return images.image('diamond-'+uniform);
}

function players(c:Ctx, view:View, play:PlayResult, w:number, h:number, defense:HTMLImageElement, offense:HTMLImageElement) {
  const time=view.action.time;
  const routes=DEFENSE.map((_,i)=>{
    const route=fielderRoute(i,play,time);
    return {...route,runner:false,frame:defenderFrame(route,i,play,time),number:Number(positionNumbers[i])};
  });
  for(let i=0;i<4;i++) {
    if (i>0 && !play.basesBefore?.[i-1]) continue;
    const runner=runnerRoute(play,i,time);
    if (!runner.retired) routes.push({...runner,runner:true,
      frame:runnerFrame(runner),number:play.runnerNumbers?.[i] ?? (i ? 0 : 8)});
  }
  routes.sort((a,b)=>b.z-a.z);
  for(const route of routes) {
    const sheet=route.runner?offense:defense;
    const p = view.project(route.x,route.z);
    if (p.x< -40 || p.x>w+40 || p.y>h+100) continue;
    const size=clamp(p.scale*2.12,7,81);
    if(route.runner) {
      c.fillStyle='#fff1b1';c.beginPath();
      c.moveTo(p.x,p.y-size-3);c.lineTo(p.x+3,p.y-size-7);c.lineTo(p.x-3,p.y-size-7);
      c.fill();
    }
    if (sheet.naturalWidth===DIAMOND_WIDTH) {
      drawAthlete(c,sheet,route.frame,p.x,p.y,size,route.number,sheet.src.endsWith('gray-red.webp'));
    } else {
      oval(c,p,size*.4,size*.09,'#051c2366');
      c.fillStyle='#fcf1e6'; c.fillRect(p.x-size*.16,p.y-size*.88,size*.32,size*.78);
      oval(c,{x:p.x,y:p.y-size*.9},size*.14,size*.14,'#832640');
    }
  }
}

function telemetry(c:Ctx, view:View, play:PlayResult, w:number, h:number, progress:number) {
  const scale=clamp(w/420,.81,1.53);
  c.save();
  c.scale(scale,scale);
  const width=w/scale;
  const distance = Math.round(view.point.d);
  const crossed = play.outcome==='homerun' && view.point.d>fenceDistanceAt(play.sprayAngleDeg,play.venue);
  c.drawImage(flightPaint().banner,0,0,width,58);
  c.textBaseline='middle';c.textAlign='left';c.fillStyle='#f3faff';
  c.font=LABEL_FONT;
  c.fillText(sprayLabel(play.sprayAngleDeg),13,20);
  c.textAlign='right';c.fillStyle='#cbeeff';
  c.fillText(play.exitVelocityKmh+' km/h   '+play.launchAngleDeg+'°',width-13,20);
  c.textAlign='center';c.font=DISTANCE_FONT;c.fillStyle='#ffda7e';
  c.fillText(distance+' m',width*.47,22);
  const end=play.outcome==='out' && play.fielding && (progress>.94 || view.action.leg);
  if ((crossed || end) && progress < 1) {
    const y=Math.max(59,h/scale*.235);
    const accent=crossed?'#ffdf78':'#d6faff';
    const strip=c.createLinearGradient(0,0,width,0);
    strip.addColorStop(0,'#06224b00');strip.addColorStop(.3,'#07172fdf');
    strip.addColorStop(.7,'#07172fdf');strip.addColorStop(1,'#06224b00');
    c.fillStyle=strip;c.fillRect(0,y-17,width,36);
    c.fillStyle=accent;
    c.font=crossed?DISTANCE_FONT:'bold 16px sans-serif';
    const pass=view.action.leg;
    const label=!pass ? DEFENSE[play.fielding?.index ?? 0].position+' が捕球'
      : pass.carry ? '一塁ベースへ' : pass.bag===2 ? '二塁送球' : '一塁送球';
    c.fillText(crossed?'HOME RUN':label,width*.5,y+1);
  }
  c.restore();
}

/** Aim the throw at the stretched glove. The rules and route keep the bag
 * as their endpoint and the visual adjustment only affects the airborne ball. */
function onThrow(view:View,action:View['action']) {
  const {leg,target,altitude}=action;
  const point=view.project(target.x,target.z,altitude);
  if (!leg || leg.carry || action.time<=leg.start) return point;
  const b=BAGS[leg.bag], foot=view.project(b.x,b.z);
  const hand=extendedGlove(leg.origin.x-b.x,leg.origin.z-b.z,clamp(foot.scale*2.12,7,81));
  const t=(action.time-leg.start)/(leg.arrive-leg.start);
  return {x:point.x+t*hand.x,y:point.y+t*(hand.y+1.25*foot.scale)};
}

export function drawFlight(c:Ctx, w:number, h:number, play:PlayResult, fraction:number, images:ParkImages,
  venue:Venue, uniform:UniformId, reduced=false, battingKit?:UniformId) {
  const view = flightView(play,fraction,w,h,reduced);
  c.save();
  const runners = battingKit ?? opposingUniform(uniform);
  const rendered=renderStage(c,w,h,images,venue,()=>fieldStage(w,h,view,play,uniform,runners,reduced,
    flightPanel(play,view.point.d)));
  if(!rendered) {
    drawDiamond(c,w,h,view,venue,images.view(venue,'outfield'),play,reduced);
    players(c,view,play,w,h,outfieldAtlas(images,uniform),outfieldAtlas(images,runners));
  } else {
    // Preserve the tracking marks above occupied bases on the broadcast shot.
    c.fillStyle='#fff1b1';
    for(let i=0;i<4;i++) {
      if(i>0 && !play.basesBefore?.[i-1])continue;
      const route=runnerRoute(play,i,view.action.time);
      if(route.retired)continue;
      const {x,y}=view.project(route.x,route.z,1.98);
      c.beginPath();c.moveTo(x,y);c.lineTo(x+3,y-5);c.lineTo(x-3,y-5);c.fill();
    }
  }
  const {radial,point}=view;
  const ball=view.action.leg && !rendered ? onThrow(view,view.action) : view.ball;
  const shadow=view.project(view.action.target.x,view.action.target.z);
  const radius=clamp(2.6+w*.004,4,7);
  if ((!view.action.leg || view.action.thrown) && point.d<fenceDistanceAt(play.sprayAngleDeg,play.venue)) {
    oval(c,shadow,radius*.93,radius*.36,'#06102988');
  }
  if (!reduced && fraction>0 && fraction<1 && (!view.action.leg || view.action.thrown)) {
    const start=Math.max(0,fraction-(view.action.leg ? .084 : .26));
    // Fade by elapsed time along the arc, including at the top of a
    // pop-up where two samples can project onto the same screen point.
    c.lineWidth=clamp(h/180,1.6,3.6);
    let previous:Point|undefined;
    for(let i=0;i<=SEGMENTS;i++){
      const v=i===SEGMENTS ? view.action : sequenceFrame(play,start+(fraction-start)*i/SEGMENTS);
      const current=rendered?view.project(v.target.x,v.target.z,v.altitude):onThrow(view,v);
      if(previous){
        c.strokeStyle=trailInk[i-1];
        c.beginPath();
        c.moveTo(previous.x,previous.y);
        c.lineTo(current.x,current.y);
        c.stroke();
      }
      previous=current;
    }
  }
  const behindWall = play.outcome==='homerun' && point.d>fenceDistanceAt(play.sprayAngleDeg,play.venue)
    && ball.y > radial(fenceDistanceAt(play.sprayAngleDeg,play.venue),play.sprayAngleDeg,FIELD.FENCE_HEIGHT).y - radius;
  if (!behindWall && (!view.action.leg || view.action.thrown) && (fraction<1 || play.outcome!=='out')) {
    c.drawImage(flightPaint().halo,ball.x-radius*3,ball.y-radius*3,radius*6,radius*6);
    const light=BALLPARK_LIGHT.fielding;
    if(!rendered)stitchedBall(c,ball.x,ball.y,radius,reduced ? 0 : view.action.time*13,light.ball,light.keyX,true);
  }
  telemetry(c,view,play,w,h,fraction);
  c.restore();
  return {x:ball.x,y:ball.y,distance:point.d};
}
