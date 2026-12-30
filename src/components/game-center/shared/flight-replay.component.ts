import {
  ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, Input, OnDestroy, signal, ViewChild,
} from '@angular/core';
import { clamp, OUTCOME_LABEL, type PlayResult } from './baseball-physics';
import { drawFlight } from './broadcast';
import { sprayLabel } from './broadcast-camera';
import { replayTime } from './delivery';
import { releaseStage } from './three-d/stage';
import { wrapDegrees, type Angle } from './three-d/camera';
import { PlateReplay } from './plate-replay';
import { MatchSession } from '../games/match/match-session';
import { GameSettings } from './game-settings';
import { ParkImages } from './stadium';
import type { UniformId } from './uniform-preference';

export interface FlightClip {
  play: PlayResult;
  label: string;
  uniform: UniformId;
  battingKit?: UniformId;
}

/** Re-project the stored trajectory and routes. Replay never re-runs the at-bat. */
@Component({
  selector: 'app-flight-replay',
  standalone: true,
  templateUrl: './flight-replay.component.html',
  styleUrl: './flight-replay.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlightReplayComponent implements OnDestroy {
  @Input({required:true}) clips: readonly FlightClip[] = [];
  @Input() latest=false;
  @ViewChild('dialog') private dialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('screen') private screen?: ElementRef<HTMLCanvasElement>;
  private readonly settings = inject(GameSettings);
  private readonly plate = new PlateReplay();
  private readonly park = new ParkImages(background => {
    if (background) this.plate.invalidate();
    if (!this.playing()) this.render();
  }, inject(MatchSession,{optional:true})?.images);
  private observer?: ResizeObserver;
  private output?:CanvasRenderingContext2D;
  readonly has3D=signal(false);
  readonly angle=signal<Angle>('game');
  readonly orbit=signal(0);
  readonly elevation=signal(0);
  protected readonly round=Math.round;
  private drag?:{id:number;x:number;y:number;start:number;tilt:number;width:number;height:number};
  private frame = 0;
  private previous = 0;
  private reducedMotion = false;
  readonly selected = signal(0);
  readonly fraction = signal(0);
  readonly playing = signal(false);
  readonly slow = signal(false);
  readonly wide = signal(false);
  readonly labels = OUTCOME_LABEL;
  readonly direction = sprayLabel;

  open() {
    const dialog = this.dialog?.nativeElement;
    const canvas = this.screen?.nativeElement;
    if (!dialog || dialog.open || !canvas || !this.clips.length) return;
    const preferred = this.clips.reduce((best,clip,i) =>
      clip.play.distance > this.clips[best].play.distance ? i : best,0);
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.wide.set(this.reducedMotion);
    this.angle.set('game');
    this.orbit.set(0);
    this.elevation.set(0);
    dialog.showModal();
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.render());
      this.observer.observe(canvas);
    }
    this.choose(this.latest ? this.clips.length-1 : preferred);
  }

  choose(index:number) {
    this.pause();
    this.selected.set(index);
    this.fraction.set(0);
    this.render();
    if (!this.reducedMotion) this.toggle();
  }

  toggle() {
    if (this.playing()) { this.pause(); this.render(); return; }
    if (this.fraction() >= 1) this.fraction.set(0);
    this.playing.set(true);
    this.previous = performance.now();
    this.frame = requestAnimationFrame(this.advance);
  }

  private readonly advance = (now:number) => {
    if (!this.playing()) return;
    const dt = clamp(now - this.previous,0,120);
    this.previous = now;
    const {duration}=this.timeline();
    this.fraction.update(p => Math.min(1,p + dt * (this.slow() ? .5 : 1)/duration));
    this.render();
    if (this.fraction() < 1) this.frame = requestAnimationFrame(this.advance);
    else this.pause();
  };

  private pause() {
    this.playing.set(false);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  seek(value:number) {
    this.pause();
    this.fraction.set(clamp(value,0,1));
    this.render();
  }

  protected timeline() {
    return replayTime(this.clips[this.selected()].play);
  }

  protected step(direction:number) {
    this.seek(this.fraction()+direction*1000/(60*this.timeline().duration));
  }

  protected release() {
    const pitch=this.clips[this.selected()].play.delivery;
    if(pitch)this.seek(pitch.windupMs/this.timeline().duration);
  }

  protected impact() {
    this.seek(this.timeline().impact);
  }

  view(angle:Angle) {
    this.angle.set(angle);
    this.orbit.set(0);
    this.elevation.set(0);
    const {cut}=this.timeline();
    // On the field, jump to the key event. While watching a delivery
    // hold the exact moment so the two sides can be compared frame by frame.
    if(this.fraction()>=cut && angle!=='game') {
      if(angle==='pitcher')this.release();
      else this.impact();
    } else this.render();
  }

  protected canRotate() {
    return this.has3D() && this.angle()!=='game' && this.fraction()<this.timeline().cut;
  }

  protected startTurn(event:PointerEvent) {
    if(!this.canRotate() || !event.isPrimary || event.button!==0)return;
    this.pause();
    const canvas=event.currentTarget as HTMLCanvasElement;
    canvas.setPointerCapture(event.pointerId);
    this.drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:this.orbit(),tilt:this.elevation(),
      width:Math.max(1,canvas.clientWidth),height:Math.max(1,canvas.clientHeight)};
    this.render();
  }

  protected turning(event:PointerEvent) {
    if(this.drag?.id!==event.pointerId)return;
    const d=this.drag;
    this.turn(d.start+(d.x-event.clientX)*165/d.width,d.tilt+(d.y-event.clientY)*90/d.height);
  }

  protected endTurn() {
    this.drag=undefined;
  }

  protected keyTurn(event:KeyboardEvent) {
    if(!this.canRotate() || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key))return;
    event.preventDefault();
    this.pause();
    if(event.key==='Home')return this.turn(0,0);
    const dx=event.key==='ArrowRight'?10:event.key==='ArrowLeft'?-10:0;
    const dy=event.key==='ArrowUp'?10:event.key==='ArrowDown'?-10:0;
    this.turn(this.orbit()+dx,this.elevation()+dy);
  }

  private turn(degrees:number,tilt:number) {
    this.orbit.set(wrapDegrees(degrees));
    this.elevation.set(clamp(tilt,0,60));
    this.render();
  }

  lens() {
    this.wide.update(value => !value);
    const cut=this.timeline().cut;
    if(this.fraction()<cut) this.fraction.set(cut);
    this.render();
  }

  @HostListener('document:visibilitychange')
  onVisibility() {
    if (document.hidden) this.pause();
  }

  private render() {
    if (!this.dialog?.nativeElement.open) return;
    const canvas = this.screen?.nativeElement;
    const clip = this.clips[this.selected()];
    if (!canvas || !clip || !canvas.clientWidth || !canvas.clientHeight) return;
    const w=canvas.clientWidth, h=canvas.clientHeight;
    const ratio=Math.min(2,devicePixelRatio || 1);
    if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
      canvas.width = Math.round(w*ratio); canvas.height = Math.round(h*ratio);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    this.output=ctx;
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    const clock=this.timeline();
    const elapsed=this.fraction()-clock.impact;
    if (clip.play.delivery && this.fraction()<clock.cut) {
      this.plate.draw(ctx,w,h,clip,this.park,clip.play.venue??this.settings.venue(),elapsed*clock.duration,
        this.reducedMotion,this.angle(),this.playing() && !this.slow(),
        this.orbit()*Math.PI/180,this.elevation()*Math.PI/180);
    } else {
      const progress=clamp(elapsed/(1-clock.impact),0,1);
      drawFlight(ctx,w,h,clip.play,progress,this.park,clip.play.venue??this.settings.venue(),
        clip.uniform,this.wide(),clip.battingKit);
    }
    this.has3D.set(canvas.dataset.renderer==='webgl2');
  }

  closed() {
    this.endTurn();
    this.pause();
    this.observer?.disconnect();
    this.plate.invalidate();
    releaseStage(this.output);
    this.output=undefined;
  }

  ngOnDestroy() {
    this.closed();
    this.park.destroy();
  }
}
