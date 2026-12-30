import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect,
  inject, input, output, signal, viewChild,
} from '@angular/core';
import { GameSettings } from './game-settings';
import { ParkImages } from './stadium';
import { UNIFORMS, type HomeUniform, type UniformId } from './uniform-preference';
import { kitView, type Subject, type Detail, type PlayerSubject } from './three-d/kit-view';
import { releaseStage, renderStage } from './three-d/stage';
import { KOSHIEN_VIEWS, koshienView, type KoshienView } from './three-d/koshien-view';
import { wrapDegrees } from './three-d/camera';

@Component({
  selector:'app-kit-viewer',
  standalone:true,
  changeDetection:ChangeDetectionStrategy.OnPush,
  templateUrl:'./kit-viewer.component.html',
  styleUrl:'./kit-viewer.component.css',
})
export class KitViewerComponent implements AfterViewInit, OnDestroy {
  readonly kit=input.required<UniformId>();
  readonly picked=output<HomeUniform>();
  readonly venue=inject(GameSettings).venue;
  readonly uniforms=UNIFORMS;
  readonly views=[
    ['pitcher','投手'],['batter','打者'],['park','グラウンド'],
  ] as const;
  readonly startPark=input(false);
  readonly drill=input<PlayerSubject>();
  readonly opponentView=input(false);
  readonly stadiumViews=KOSHIEN_VIEWS;
  readonly stadiumView=signal<KoshienView>('本塁');
  readonly corners=[[-44,'左翼'],[0,'中堅'],[44,'右翼']] as const;
  readonly subject=signal<Subject>('pitcher');
  readonly detail=signal<Detail>('chest');
  readonly degrees=signal(0);
  readonly unavailable=signal(false);
  private readonly screen=viewChild.required<ElementRef<HTMLCanvasElement>>('screen');
  private readonly images=new ParkImages(()=>this.requestDraw());
  private ctx?:CanvasRenderingContext2D;
  private observer?:ResizeObserver;
  private pointer?:{id:number;x:number;start:number};
  private job=0;

  constructor() {
    effect(()=>{
      this.kit();this.venue();this.subject();this.detail();this.degrees();this.stadiumView();
      this.requestDraw();
    });
  }

  ngOnInit() {
    const player=this.drill();
    if(player)this.focus(player,'full');
    else if(this.startPark())this.focus('park');
  }

  ngAfterViewInit() {
    const el=this.screen().nativeElement;
    this.ctx=el.getContext('2d',{alpha:false})??undefined;
    if(!this.ctx) { this.unavailable.set(true);return; }
    this.observer=new ResizeObserver(()=>this.requestDraw());
    this.observer.observe(el);
    this.requestDraw();
  }

  ngOnDestroy() {
    this.observer?.disconnect();
    cancelAnimationFrame(this.job);
    this.images.destroy();
    releaseStage(this.ctx);
    this.ctx=undefined;
  }

  focus(subject:Subject,detail=this.detail()) {
    this.subject.set(subject);
    this.detail.set(detail);
    this.degrees.set(0);
  }
  spin(step:number) {
    this.degrees.update(value=>wrapDegrees(value+step));
  }
  start(event:PointerEvent) {
    if(!event.isPrimary || event.button!==0)return;
    this.screen().nativeElement.setPointerCapture(event.pointerId);
    this.pointer={id:event.pointerId,x:event.clientX,start:this.degrees()};
  }
  move(event:PointerEvent) {
    const drag=this.pointer;
    if(!drag || drag.id!==event.pointerId)return;
    const dx=(event.clientX-drag.x)/this.screen().nativeElement.clientWidth;
    const range=this.subject()==='park'?-78:210;
    this.degrees.set(wrapDegrees(drag.start+Math.round(dx*range)));
  }
  stop(event:PointerEvent) {
    if(this.pointer?.id===event.pointerId)this.pointer=undefined;
  }

  // One frame per gesture, resize or decoded texture. No background loop.
  private requestDraw() {
    if(this.ctx && !this.job && !this.unavailable()){
      this.job=requestAnimationFrame(()=>{this.job=0;this.draw();});
    }
  }
  private draw() {
    const ctx=this.ctx;
    if(!ctx)return;
    const el=ctx.canvas;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const w=Math.round(el.clientWidth*dpr),h=Math.round(el.clientHeight*dpr);
    if(!w||!h)return;
    if(el.width!==w)el.width=w;
    if(el.height!==h)el.height=h;
    const ok=renderStage(ctx,w,h,this.images,this.venue(),()=>
      this.venue()==='koshien' && this.subject()==='park'
        ? koshienView(w,h,this.stadiumView(),this.degrees())
        : kitView(w,h,this.kit(),this.subject(),this.detail(),this.degrees()));
    this.unavailable.set(!ok);
  }
}
