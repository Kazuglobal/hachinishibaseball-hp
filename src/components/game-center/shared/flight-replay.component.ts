import {
  ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, Input, OnDestroy, signal, ViewChild,
} from '@angular/core';
import { clamp, OUTCOME_LABEL, type PlayResult } from './baseball-physics';
import { drawFlight } from './broadcast';
import { sprayLabel } from './broadcast-camera';
import { replayTime } from './delivery';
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
  private frame = 0;
  private previous = 0;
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
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.wide.set(reduced);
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
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.toggle();
  }

  toggle() {
    if (this.playing()) { this.pause(); return; }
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

  protected impact() {
    this.seek(this.timeline().impact);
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
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    const clock=this.timeline();
    const elapsed=this.fraction()-clock.impact;
    if (clip.play.delivery && this.fraction()<clock.cut) {
      this.plate.draw(ctx,w,h,clip,this.park,this.settings.venue(),elapsed*clock.duration);
    } else {
      const progress=clamp(elapsed/(1-clock.impact),0,1);
      drawFlight(ctx,w,h,clip.play,progress,this.park,this.settings.venue(),
        clip.uniform,this.wide(),clip.battingKit);
    }
  }

  closed() {
    this.pause();
    this.observer?.disconnect();
    this.plate.invalidate();
  }

  ngOnDestroy() {
    this.closed();
    this.park.destroy();
  }
}
