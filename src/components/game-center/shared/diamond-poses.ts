import { clamp, type PlayResult } from './baseball-physics';
import { BAGS, relayLegs } from './relay';
import type { fielderRoute } from './broadcast-camera';

type Route = ReturnType<typeof fielderRoute>;
export const positionNumbers = [1,3,4,6,5,7,8,9,2] as const;
const RUN = 8, DASH = 104, LEAD = 152, SCOOP = 156;
const THROW = 164, STRETCH = 228, FLY = 260;
const stride = (distance:number) => Math.floor(distance * 12 / 3.5) % 12;

function heading(x:number,z:number) {
  return (8 + Math.round(Math.atan2(x,z)*4/Math.PI))%8;
}

/** The Blender camera is pitched down 22 degrees. Screen offsets below use
 * the same 3.1m orthographic tile and joint positions as the baked poses. */
function stretchOffset(angle:number,size:number,lateral:number,forward:number,up=0) {
  const sin=Math.sin(angle),cos=Math.cos(angle);
  const unit=size*1.86/3.1;
  return {x:unit*(lateral*cos+forward*sin),
    y:unit*((lateral*sin-forward*cos)*.373-up*.928)};
}

export function plantOnBag(frame:number,size:number) {
  if(frame<STRETCH || frame>=FLY) return {x:0,y:0};
  const angle=Math.floor((frame-STRETCH)/4)*Math.PI/4;
  const s=(frame-STRETCH)%4/3;
  return stretchOffset(angle,size,-.15,.119+.289*s*s*(3-2*s));
}

export function extendedGlove(fromX:number,fromZ:number,size:number) {
  return stretchOffset(heading(fromX,fromZ)*Math.PI/4,size,-.5,1.26,1.25);
}

/** A runner wears a helmet and has bare hands. Paths go along the four diagonals. */
export function runnerFrame(route:Route) {
  const direction = Math.floor(heading(route.dx,route.dz)/2);
  return route.moving ? DASH + direction*12 + stride(route.distance) : LEAD + direction;
}

/** An infielder can receive and throw in one continuous movement. The same
 * catch/release instants drive the ball, shoulder, glove, sound and replay. */
export function defenderFrame(route:Route,index:number,play:PlayResult,time:number) {
  const passes=relayLegs(play);
  const fielded=play.fielding;
  const isPrimary=fielded?.index===index && play.outcome==='out';
  const step=RUN+heading(route.dx,route.dz)*12+stride(route.distance);

  if (isPrimary && fielded) {
    const until=fielded.point.t-time;
    if (!passes.length && until<.46) {
      return FLY+Math.round(7*clamp(1-until/.46,0,1));
    }
    if (passes.length && until>=0 && until<.32) {
      return SCOOP+Math.round(7*(1-until/.32));
    }
  }

  for (const [i,pass] of passes.entries()) {
    const bag=BAGS[pass.bag];
    const dx=bag.x-pass.origin.x,dz=bag.z-pass.origin.z;
    const thrower=i ? passes[i-1].catcher : fielded?.index;
    const pickup=i ? passes[i-1].arrive : fielded?.point.t;
    if(index===thrower && pickup!==undefined && time>pickup) {
      if (pass.carry) return route.moving ? step : heading(dx,dz);
      // The hand releases between frame five and six of the eight-frame delivery.
      const cock=clamp((time-pickup)/Math.max(.01,pass.start-pickup),0,1);
      const follow=clamp((time-pass.start)/.16,0,1);
      return THROW + heading(dx,dz)*8 + Math.round(5.5*cock+1.5*follow);
    }
    if (index===pass.catcher && time<=pass.arrive && !pass.carry && !route.moving) {
      const stretch=clamp(1-(pass.arrive-time)/.45,0,1);
      return STRETCH+heading(-dx,-dz)*4+Math.round(3*stretch);
    }
  }
  if (route.moving) return step;
  // In a home plate view the fielders face the batter, not the centre field fence.
  return time<.3 ? heading(-route.x,-route.z) : heading(route.dx,route.dz);
}
