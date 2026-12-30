import { FIELD, clamp, type Delivery, type PlayResult } from './baseball-physics';
import { BALLPARK_LIGHT } from './ballpark-light.generated';
import { deliveryCamera, contactTarget, plateTarget, BATTER_X, RELEASE } from './delivery';
import type { Venue } from './game-settings';
import { handSign } from './handedness';
import { useEquipment } from './player-art';
import { battingFrame, deliveryPhase } from './player-motion';
import { ParkImages, stitchedBall } from './stadium';
import type { FlightClip } from './flight-replay.component';
import { drawBallpark, drawBatter, drawPitcher } from '../games/homerun-challenge/ballpark';
import { approachProgress, BATTING, FRONT_PLANT_PHASE, moundDeliveryDepth } from '../games/homerun-challenge/batting';
import { mittFollow, PitchScene } from '../games/strike-pitching/pitch-scene';
import { behindMound, flightPanel, outfieldStand } from '../games/homerun-challenge/scoreboard';
import { delivery3D } from './three-d/windup';
import { drawAtBat } from './three-d/pitch';
import { fieldTarget, type Angle } from './three-d/camera';
import { mix } from './three-d/space';
import { SWING_MS } from '../games/strike-pitching/pitch-model';
import { outfieldAtlas } from './broadcast';
import { opposingUniform } from './uniform-preference';

type Ctx=CanvasRenderingContext2D;
type Camera=ReturnType<typeof deliveryCamera>;

/** Redraw the play from the delivery rather than storing video frames.
 * Static turf, light towers and stands are reused until a resize or image decode. */
export class PlateReplay {
  private background?:HTMLCanvasElement;
  private view?:Delivery['view'];

  invalidate() { this.background=undefined; }

  draw(c:Ctx,w:number,h:number,clip:FlightClip,park:ParkImages,venue:Venue,ms:number,reducedMotion=false,angle:Angle='game',shutter=false,orbit=0,elevation=0) {
    const d=clip.play.delivery!;
    const box=d.view==='box';
    const air=d.flightMs+d.timingMs;
    const progress=clamp(approachProgress(ms+air,d.flightMs,d.timingMs),0,1);
    const aim=fieldTarget(d.view,plateTarget(d.aim)), end=fieldTarget(d.view,plateTarget(d.actual));
    if(drawAtBat(c,w,h,park,venue,{
      view:d.view,hands:d.hands,phase:delivery3D(ms+air,d.windupMs),angle,shutter,orbit,elevation,
      frame:battingFrame(ms+d.timingMs,ms,box?BATTING.swingLagMs:SWING_MS),
      batting:clip.battingKit??opposingUniform(clip.uniform),pitching:clip.uniform,
      target:box?fieldTarget(d.view,contactTarget(d.aim,d.actual)):end,contactBall:end,
      board:flightPanel(clip.play),jersey:d.jersey,idle:0,
      runners:clip.play.runnerNumbers?.length===4 ? clip.play.runnerNumbers :
        [d.jersey,...(clip.play.basesBefore??[]).map(occupied=>occupied?8:0)],
      receive:{aim:mix(aim,end,mittFollow(progress,ms)),close:0,recoil:0,call:0},
    },ms>=-air ? {
      flightMs:d.flightMs,actual:d.actual,pitch:d.pitch,progress,elapsed:ms,result:ms>=0?clip.play:undefined,
    }:undefined,reducedMotion))return;
    const camera=deliveryCamera(d.view,w,h);
    if (!this.background || this.background.width!==c.canvas.width ||
        this.background.height!==c.canvas.height || this.view!==d.view) {
      this.background=document.createElement('canvas');
      this.background.width=c.canvas.width;
      this.background.height=c.canvas.height;
      this.view=d.view;
      const bg=this.background.getContext('2d')!;
      const clay=park.image('ballpark-clay');
      if (box) {
        bg.scale(c.canvas.width/w,c.canvas.height/h);
        drawBallpark(bg,w,h,camera.plateScale,park.view(venue,'outfield'),clay,venue);
      } else {
        bg.scale(c.canvas.width/480,c.canvas.height/360);
        new PitchScene(bg).stadium(park.view(venue,'backstop'),venue,clay);
      }
    }
    c.save();
    c.drawImage(this.background,0,0,w,h);
    useEquipment(c,park.image('player-gear'));
    const incoming=(p:number)=>camera.incoming(d.pitch,d.actual,d.hands.pitcher,d.flightMs,p);
    if(box) {
      if(venue==='night' && park.view(venue,'outfield').naturalWidth) {
        outfieldStand(c,w,h,flightPanel(clip.play),reducedMotion ? 0 : ms*.001);
      }
      this.atBat(c,camera,w,ms,clip,d,park,reducedMotion);
    } else {
      // This rig is authored at 480x360. A single transform keeps the grip
      // and release aligned with the ball even in a narrow landscape dialog.
      const pitch=new PitchScene(c,clip.uniform,park.image('plate-crew'));
      const unitX=w/480, unitY=h/360;
      const aim=plateTarget(d.aim);
      const target=camera.project(aim.x,aim.y,camera.plateDepth);
      const start=incoming(0),end=incoming(1);
      c.save();
      c.scale(unitX,unitY);
      const follow=mittFollow(progress,ms);
      pitch.battery((target.x+(end.x-target.x)*follow)/unitX,(target.y+(end.y-target.y)*follow)/unitY,0,0,0,0);
      pitch.batter(ms,end.x/unitX,end.y/unitY,true,false,0,d.hands.batter,240,d.jersey,reducedMotion);
      pitch.pitcher(ms+air,start.x/unitX,start.y/unitY,0,d.hands.pitcher,240);
      c.restore();
    }
    if(ms>=-air) {
      const prev=incoming(progress);
      const ball=ms<=0 ? prev : this.after(camera,clip.play,d,ms/1000);
      const light=box ? BALLPARK_LIGHT.batting : BALLPARK_LIGHT.pitching;
      stitchedBall(c,ball.x,ball.y,Math.max(2,ball.r),reducedMotion ? 0 : ms*.032,light.ball,light.keyX);
    }
    c.restore();
  }

  private after(camera:Camera,play:PlayResult,d:Delivery,t:number) {
    const ball=camera.outgoing(play,d.actual,t);
    return {...ball,r:ball.scale*.0366};
  }

  private atBat(c:Ctx,view:Camera,w:number,ms:number,clip:FlightClip,d:Delivery,park:ParkImages,reducedMotion:boolean) {
    const kit=clip.battingKit ?? 'classic';
    const hands=d.hands;
    const project=view.project;
    const sinceRelease=ms+d.flightMs+d.timingMs;
    const phase=deliveryPhase(sinceRelease,d.windupMs);
    const second=clip.play.runnerNumbers?.[2] ?? 0;
    behindMound(c,w,project,outfieldAtlas(park,clip.uniform),
      second ? outfieldAtlas(park,kit) : undefined,second,reducedMotion ? 0 : phase);
    const run=FIELD.MOUND_TO_PLATE-RELEASE.z;
    const body=(p:number)=>project(0,0,RELEASE.z+moundDeliveryDepth(p,run));
    drawPitcher(c,body(phase),project(0,0,FIELD.MOUND_TO_PLATE),body(FRONT_PLANT_PHASE),phase,0,
      hands.pitcher,kit==='classic-pinstripe' && !d.photoPitcher ? 'classic' : kit);
    const x=BATTER_X*handSign(hands.batter);
    const batter=project(x,0,0);
    const frame=battingFrame(ms+d.timingMs,ms,BATTING.swingLagMs);
    const aim=contactTarget(d.aim,d.actual);
    drawBatter(c,batter.x,batter.y,batter.scale,frame,
      (aim.x-x)*100,aim.y*100,0,kit,hands.batter,d.jersey,reducedMotion);
  }
}
