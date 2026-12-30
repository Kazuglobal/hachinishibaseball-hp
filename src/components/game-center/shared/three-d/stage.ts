import type { Delivery, PlayResult } from '../baseball-physics';
import type { Handedness } from '../handedness';
import { type BattingFrame } from '../player-motion';
import type { UniformId } from '../uniform-preference';
import type { Venue } from '../game-settings';
import type { ParkImages } from '../stadium';
import { BAGS, DEFENSE, RUN, BASE_PATH } from '../field-defense';
import { flightView } from '../broadcast-camera';
import { positionNumbers } from '../diamond-poses';
import { camera, plateLens, type Angle } from './camera';
import { type V, sub, unit, dot, Z, angles } from './space';
import { step } from '../motion-curve';
import { Joint, trackBall, type Rig } from './skeleton';
import { windup } from './windup';
import { swing } from './swing';
import { fieldingPoses, receiver, running, type Receive } from './defense';
import { Device, softwareRenderer, type Stage, type Player } from './device';

export interface AtBat {
  view:Delivery['view'];
  hands:Handedness;
  phase:number;
  frame:BattingFrame;
  target:V;
  contactBall?:V;
  pitching:UniformId;
  batting:UniformId;
  jersey:number;
  idle:number;
  receive?:Receive;
  board?:HTMLCanvasElement;
  /** Indexed by the occupied base, with the hitter in slot zero. */
  runners?:readonly number[];
  ball?:Stage['ball'];
  gaze?:{point:V;pitcher:number;batter:number};
  angle?:Angle;
  shutter?:boolean;
  orbit?:number;
  elevation?:number;
}

function eyes(rig:Rig,blink:number,point?:V,weight=0):V {
  if(!point||weight<=0)return [0,0,blink];
  const head=rig.bones[Joint.Head],toBall=unit(sub(point,head.p));
  return [.046*dot(toBall,head.x)*weight,-.023*dot(toBall,head.y)*weight,blink];
}

export function plateStage(w:number,h:number,play:AtBat):Stage {
  const {hands,view,phase,frame,target,pitching,batting,jersey,idle,receive,board,angle}=play;
  const camera=plateLens(view,hands,w,h,angle,play.orbit,play.elevation);
  const side=angle==='pitcher'||angle==='batter';
  // The regular play cameras omit the players between the lens and the
  // selected athlete. Orbiting lets the other end of the field enter view.
  const visible=(x:number,z:number,r:number)=>{
    const p=camera.project([x,.94,z]);
    const margin=p.scale*r;
    return p.depth>0 && p.x>=-margin && p.x<=w+margin && p.y>=-margin && p.y<=h+margin;
  };
  const actors:Player[]=[];
  let ball=play.ball;
  if(angle!=='batter'||visible(0,17.43,2.1)){
    const pitcher=windup(phase,idle,hands.pitcher);
    if(play.gaze)trackBall(pitcher,play.gaze.point,play.gaze.pitcher);
    const before=play.shutter && phase>.856 && phase<1.138
      ? windup(phase-.008,idle,hands.pitcher) : undefined;
    const blink=step(.977,.999,idle)*(1-step(.015,.25,phase));
    actors.push({rig:pitcher,before,role:'pitcher',uniform:pitching,number:1,detailed:true,shadow:1,
      eyes:eyes(pitcher,blink,play.gaze?.point,play.gaze?.pitcher)});
    if(phase<1) {
      const palm=pitcher.bones[Joint.PalmR];
      ball={point:palm.p,rotation:palm,radius:.0366};
    }
  }
  if(angle!=='pitcher'||visible(0,-1.16,2.8)){
    const batter=swing(frame,target,view==='mound'?idle:-idle,hands.batter,play.contactBall);
    if(play.gaze)trackBall(batter,play.gaze.point,play.gaze.batter);
    const before=play.shutter && frame.swing>.27 && frame.swing<1.69
      ? swing({...frame,swing:frame.swing-.042},target,view==='mound'?idle:-idle,hands.batter,play.contactBall)
      : undefined;
    const blink=step(.976,.999,-idle)*(1-step(.07,.41,phase));
    actors.push({rig:batter,before,role:'batter',uniform:batting,number:jersey,detailed:true,shadow:0,
      eyes:eyes(batter,blink,play.gaze?.point,play.gaze?.batter)});
    if(side||view==='mound') {
      const catching=receive??{aim:[0,.81,0],recoil:0,call:0,close:0};
      for(const umpire of [true,false])actors.push({
        rig:receiver(catching,idle,umpire,hands.batter),uniform:pitching,role:umpire?'umpire':'catcher',
        number:2,detailed:!umpire,shadow:0,
      });
    }
  }
  if(side||view==='box') {
    // Settle into a ready stance as the front foot lands. Positions and
    // leads at contact match the first sample of the fielding camera.
    const set=step(.61,1.095,phase)*(1-step(1.61,1.93,phase));
    for(let i=1;i<DEFENSE.length-1;i++){
      const {x,z}=DEFENSE[i];
      if(!visible(x,z,1.1))continue;
      const ready=set*(i<5?1:.61);
      actors.push({rig:running({x,z,dx:-x,dz:-z,distance:0,moving:false,reach:0,ready},false),
        role:'fielder',uniform:pitching,number:positionNumbers[i]});
    }
    if(play.runners)for(let i=1;i<=3;i++) {
      const number=play.runners[i];
      if(!number)continue;
      const from=BAGS[i],to=BAGS[i+1],dx=to.x-from.x,dz=to.z-from.z;
      const distance=RUN.lead-.53*(1-set);
      const x=from.x+dx*distance/BASE_PATH,z=from.z+dz*distance/BASE_PATH;
      if(!visible(x,z,1.1))continue;
      actors.push({rig:running({x,z,dx,dz,distance,moving:false,reach:0,ready:.69*set},true),
        role:'runner',uniform:batting,number});
    }
  }
  if(ball) {
    // At the far end of a phone screen the ball can shrink below two
    // pixels in radius. Ease in the same visibility floor before release
    // so switching from the hand to the flight never changes its size.
    const scale=camera.project(ball.point).scale;
    const floor=Math.min(.077,2.05/scale);
    const extra=Math.max(0,floor-ball.radius)*step(.87,.99,phase);
    if(extra>0)ball={...ball,radius:ball.radius+extra};
  }
  return {camera,actors,ball,board,batterView:!side && view==='box'};
}

export function fieldStage(w:number,h:number,view:ReturnType<typeof flightView>,play:PlayResult,
    field:UniformId,batting:UniformId,reduced:boolean,board:HTMLCanvasElement):Stage {
  const {depth,height,offset,lens,x0,horizon,action}=view;
  const lens3d=camera(w,h,[offset,height,-depth],Z,lens,x0,horizon);
  const actors:Player[]=[];
  for(const {route,runner,number,glove,throwing} of fieldingPoses(play,action.time)) {
    const p=view.project(route.x,route.z);
    if(p.x< -36||p.x>w+36||p.y<0||p.y>h+110) continue;
    actors.push({rig:running(route,runner,glove,throwing),number,
      uniform:runner?batting:field,role:runner?'runner':'fielder'});
  }
  const point:V=[action.target.x,action.altitude,action.target.z];
  const radius=Math.min(.52,Math.max(.0366,(2.3+w*.0028)/lens3d.project(point).scale));
  point[1]=Math.max(radius,point[1]);
  const spin=reduced ? 0 : action.time*13;
  return {camera:lens3d,actors,board,field:true,aerial:reduced,
    ball:!action.leg||action.thrown ? {point,radius,rotation:angles(spin,.41,spin*.46)}:undefined};
}

/** Reuse a single WebGL context when moving between innings, drills and
 * replay. The visible canvas also carries the accessible game's 2D HUD. */
type Output=CanvasRenderingContext2D;
let renderer:Device|undefined;
let blocked=false;
let lost=false;
let idleTimer:ReturnType<typeof setTimeout>|undefined;
const outputs=new Set<Output>();
let surface:HTMLCanvasElement|undefined;

function acquire() {
  const create=(canvas:HTMLCanvasElement,antialias:boolean)=>canvas.getContext('webgl2',{
    alpha:false,antialias,depth:true,powerPreference:'high-performance',
  });
  let gl=surface?.getContext('webgl2');
  if(!surface) {
    surface=document.createElement('canvas');
    gl=create(surface,true);
    // Multisampling can double CPU frame time. Context attributes are
    // immutable, so select the final canvas before allocating any buffers.
    if(gl && softwareRenderer(gl) && gl.getContextAttributes()?.antialias) {
      const single=document.createElement('canvas');
      const plain=create(single,false);
      if(plain) {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        gl=plain;
        surface=single;
      }
    }
    surface.addEventListener('webglcontextlost',e=>{
      e.preventDefault();lost=true;renderer=undefined;
      for(const ctx of outputs)ctx.canvas.dataset.renderer='canvas';
    });
    surface.addEventListener('webglcontextrestored',()=>{lost=false;});
  }
  if(!gl) {blocked=true;return;}
  return new Device(gl,surface);
}

export function releaseStage(ctx:Output|undefined) {
  if(!ctx||!outputs.delete(ctx)||outputs.size)return;
  idleTimer=setTimeout(()=>{
    renderer?.dispose();
    renderer=undefined;
    idleTimer=undefined;
    if(surface){surface.width=surface.height=1;}
  },12000);
}

export function renderStage(ctx:Output,w:number,h:number,images:ParkImages,venue:Venue,create:(software:boolean)=>Stage):boolean {
  const output=ctx.canvas;
  // Mobile rotation, a closed dialog or a temporarily hidden layout can
  // report an empty viewport. It is not a GPU failure.
  if(w<=0 || h<=0 || !output.width || !output.height)return false;
  if(!lost&&!blocked) {
    try {
      renderer??=acquire();
      if(renderer) {
        if(!outputs.has(ctx)) {
          outputs.add(ctx);clearTimeout(idleTimer);idleTimer=undefined;
        }
        renderer.render(create(renderer.software),images,venue,output.width,output.height);
        if(output.dataset.renderer!=='webgl2')output.dataset.renderer='webgl2';
        ctx.drawImage(renderer.canvas,0,0,w,h);
        return true;
      }
    } catch(e) {
      if(!lost) {
        console.warn('3D ballpark unavailable',e);
        blocked=true;
        renderer?.dispose();
        renderer=undefined;
      }
    }
  }
  if(output.dataset.renderer!=='canvas')output.dataset.renderer='canvas';
  return false;
}
