import { opposingUniform } from '../../shared/uniform-preference';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { Component, ChangeDetectionStrategy, signal, computed, inject, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewInit, PLATFORM_ID, Inject, HostListener } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FlightReplayComponent, type FlightClip } from '../../shared/flight-replay.component';
import { playerAt, playerTraits, runnerNumbers, runningSpeeds } from '../match/lineup';
import { delivery3D } from '../../shared/three-d/windup';
import { drawAtBat } from '../../shared/three-d/pitch';
import { fieldTarget } from '../../shared/three-d/camera';
import { releaseStage } from '../../shared/three-d/stage';
import { useEquipment } from '../../shared/player-art';
import { MatchSession } from '../match/match-session';
import { LineScoreComponent } from '../match/line-score.component';
import { BasesComponent } from '../match/bases.component';
import { GameBarComponent } from '../../shared/game-bar.component';
import { UniformPickerComponent } from '../../shared/uniform-picker.component';
import { VenuePickerComponent } from '../../shared/venue-picker.component';
import { GameSettings } from '../../shared/game-settings';
import { ParkImages, stitchedBall, strikeGrid } from '../../shared/stadium';
import { stancePreview } from '../../shared/stance-preview';
import { GameResolution } from '../../shared/game-resolution';
import { GameScoreService } from '../../../../services/game-score.service';
import { SEOService } from '../../../../services/seo.service';
import { handSign, readHandedness, saveHandedness, type Hand } from '../../shared/handedness';
import { HandednessComponent } from '../../shared/handedness.component';
import { GameResultComponent } from '../../shared/game-result.component';
import {
  FIELD,
  PitchType,
  ZonePoint,
  pitchFlightTime,
  isStrike,
  resolveBattedBall,
  PlayResult,
  PlayOutcome,
  OUTCOME_LABEL,
  BATTED_BALL_LABEL,
  BattedBallTrajectory,
  fenceDistanceAt,
  clamp,
  SWING_WINDOW_MS,
} from '../../shared/baseball-physics';

import { gloveCount, sequenceAfterCut, sequenceDuration, withRunners } from '../../shared/relay';
import { BATTER_X, contactTarget, DeliveryPacing, deliveryCamera, plateTarget, RELEASE } from '../../shared/delivery';
import { approachProgress, BATTING, swingClock, swingProfile, choosePitch, randomStream, flightClock, moundDeliveryDepth, FRONT_PLANT_PHASE, contactForBatter } from './batting';
import { battingFrame, deliveryPhase, DELIVERY_RECOVERY_MS } from '../../shared/player-motion';
import { drawBallpark, drawPitcher, drawBatter } from './ballpark';
import { behindMound, outfieldStand, scoreboard } from './scoreboard';
import { drawFlight, outfieldAtlas, prepareFlight } from '../../shared/broadcast';

type GameState = 'ready' | 'windup' | 'pitching' | 'flying' | 'result' | 'gameover';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface TrailPoint { x: number; y: number; r: number; alpha: number; }

/** 1球ごとの記録（配球チャート用） */
interface PitchRecord {
  location: ZonePoint;
  pitch: PitchType;
  speedKmh: number;
  called: 'strike' | 'ball' | 'swing';
}

/** 打席結果の記録 */
interface AtBatRecord {
  outcome: PlayOutcome;
  distance: number;
  exitVelocityKmh: number;
  launchAngleDeg: number;
  barrel: boolean;
  clip?: FlightClip;
}

@Component({
  selector: 'app-homerun-challenge',
  standalone: true,
  imports: [CommonModule, LineScoreComponent, BasesComponent, GameBarComponent, UniformPickerComponent, VenuePickerComponent, FlightReplayComponent, GameResultComponent, HandednessComponent],
  templateUrl: './homerun-challenge.component.html',
  styleUrls: ['../../shared/match.css', './homerun-challenge.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HomerunChallengeComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private readonly resolution = new GameResolution();
  private animationId = 0;
  private stopPreview?: () => void;
  private isBrowser: boolean;
  readonly match = inject(MatchSession,{optional:true});
  readonly settings = inject(GameSettings);
  private readonly park = new ParkImages(background => this.refreshPark(background), this.match?.images);
  private resizeHandler?: () => void;
  private resizeObserver?: ResizeObserver;
  private jobs: { due: number; fn: () => void }[] = [];
  private pausedAt = 0;
  private pausedDuration = 0;
  private seed = 0;
  private pitchRandom = randomStream(0);
  private contactRandom = randomStream(0);
  private get uniform() { return this.settings.uniform(); }
  private get defenseKit() { return this.match?.opponentKit ?? opposingUniform(this.uniform); }
  private atBatStart = 0;
  readonly initialPitch = computed(() => this.pitchLog().length === 0 &&
    (!this.match || (this.match.offense().pitches===0 && this.match.difficulty()!=='expert')));
  readonly handedness = signal(readHandedness('homerun'));
  private bgLayer?: HTMLCanvasElement;
  private readonly board = computed(()=>scoreboard(this.match?.state(),this.balls(),
    this.strikes(),this.homerunCount(),this.score()));
  private lastFrame = 0;
  private warmupFrames = 0;
  private frameStep = 1;
  private manualAim = false;
  private drag?:{pointer:number;x:number;y:number;handle:HTMLButtonElement};
  readonly aiming = signal(false);
  private flightFraction = 0;
  private receptions = 0;
  private clearedFence = false;
  private reduceMotion = false;
  readonly paused = signal(false);
  readonly muted = computed(() => !this.settings.sound());
  readonly tip = signal('');
  readonly powerSwing = signal(false);
  readonly timingMs = signal<number | null>(null);
  readonly timingPosition = computed(() => clamp(50 + (this.timingMs() ?? 0) * 48 / SWING_WINDOW_MS, 2, 98));
  readonly swingLocked = signal(false);
  readonly scoreSlots = Array.from({length: BATTING.appearances}, (_,i) => i);

  private seoService = inject(SEOService);
  private gameScoreService = inject(GameScoreService);

  // ====================================================================
  // ゲーム進行（実際の野球と同じ打席／カウント制）
  // ====================================================================
  gameState = signal<GameState>('ready');
  /** 何打席目か */
  atBat = signal(0);
  readonly totalAtBats = BATTING.appearances;
  readonly hitter = computed(()=>this.match ? playerAt(this.match.state().options,this.atBat() || 1) : null);
  private readonly traits = computed(()=>this.hitter() ? playerTraits(this.hitter()!) : null);
  balls = signal(0);
  strikes = signal(0);
  outs = signal(0);
  score = signal(0);
  atBatResults = signal<AtBatRecord[]>([]);
  pitchLog = signal<PitchRecord[]>([]);
  readonly clips = computed(() => this.atBatResults().flatMap(rec => rec.clip ? [rec.clip] : []));
  readonly lastPitches = computed(() => [...this.pitchLog()].reverse());

  /** 打球データ（トラッキング表示用） */
  lastPlay = signal<PlayResult | null>(null);
  lastOutcomeLabel = signal('');
  /** 判定の補足（見逃し / 空振り など） */
  lastOutcomeSub = signal('');
  swingTiming = signal<'perfect' | 'good' | 'early' | 'late' | null>(null);
  showResultMessage = signal(false);

  /** 現在の投球情報 */
  currentPitchType = signal<PitchType | null>(null);
  currentPitchSpeed = signal(0);
  /** 投球後に球種を開示する（投球前は伏せる） */
  revealPitch = signal(false);

  // ゲームオーバー
  nickname = '';
  savedRank = signal(0);
  scoreSaved = signal(false);
  rankingSaving = signal(false);
  private rankingRunId?: string;
  highScore = signal(0);
  nicknameError = signal<string | null>(null);

  // ====================================================================
  // 投球の状態
  // ====================================================================
  private pitch!: PitchType;
  private pitchSpeedKmh = 0;
  private pitchLocation: ZonePoint = { x: 0, y: 0 };
  private pitchStartMs = 0;
  private pitchReleased = false;
  private pitchFlightMs = 0;
  /** リリースまでの溜め（ワインドアップ） */
  private windupMs = 0;
  /** 投球の進行度 0〜1 */
  private pitchProgress = 0;
  /** 打者を通過してから判定するまでの猶予 */
  private passedPlate = false;
  /** この1球の判定が確定したか（確定後のスイング入力を無効にする） */
  private pitchDecided = false;

  // スイング
  /** 打者が振り始めてから芯がミートポイントに到達するまでの時間 */
  private readonly BAT_LAG_MS = BATTING.swingLagMs;
  private swingPlan: ReturnType<HomerunChallengeComponent['planSwing']> | null = null;

  /** ミートポイント（ストライクゾーン正規化座標） */
  meetX = signal(0);
  meetY = signal(0);

  // 打球
  private flightTraj: BattedBallTrajectory | null = null;
  private flightSpray = 0;
  private flightStartMs = 0;
  private flightDone = false;

  // 演出
  private particles: Particle[] = [];
  private ballTrail: TrailPoint[] = [];
  private impactFlashAlpha = 0;
  // サウンド
  private releaseSound?: HTMLAudioElement;
  private mittSound?: HTMLAudioElement;
  private swingSound?: HTMLAudioElement;
  private homerunSound?: HTMLAudioElement;
  private hitSound?: HTMLAudioElement;
  private foulSound?: HTMLAudioElement;
  private missSound?: HTMLAudioElement;
  private bgm?: HTMLAudioElement;

  // ====================================================================
  // 画面・カメラ（捕手の後方から投手を見る実際の中継カメラ位置）
  // ====================================================================
  private canvasWidth = 0;
  private canvasHeight = 0;
  private isMobile = false;
  private readonly MOBILE_BREAKPOINT = 768;

  /**
   * カメラ設定。実際の中継の「バックネット裏・望遠レンズ」の画角を再現する。
   * 本塁の9m後方・高さ1.7mから望遠で見ることで、
   * 打者が画面を占有しすぎず、投手も十分な大きさで見える自然な構図になる。
   */
  private camera=deliveryCamera('box',0,0);
  private readonly zoneToWorld=plateTarget;
  private get project() { return this.camera.project; }
  private get screenToZone() { return this.camera.zone; }

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  // ====================================================================
  // ライフサイクル
  // ====================================================================
  ngOnInit(): void {
    if (!this.match) this.seoService.updateSEO({
      title: 'ホームランチャレンジ | 八戸西高校 野球部OB会',
      description: '球種とコースを見極めてタイミングを合わせろ！打球初速・角度・飛距離を再現した本格バッティング。',
      keywords: '野球ゲーム,ホームラン,バッティング,ミニゲーム,打球初速,打球角度',
      url: 'https://hachinohenishibaseball.com/game/homerun'
    });
    this.highScore.set(this.gameScoreService.getHighScore('homerun'));
    if (this.isBrowser) this.initSounds();
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;

    this.ctx = canvas.getContext('2d',{alpha:false})!;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resizeCanvas();
    prepareFlight(this.ctx,this.park,this.uniform,this.defenseKit);
    this.resizeHandler = () => this.resizeCanvas();
    window.addEventListener('resize', this.resizeHandler);

    const container = canvas.parentElement;
    if (container && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(container);
    }
    if (this.match) queueMicrotask(() => {
      if (canvas.isConnected) this.startGame();
    });
    else this.preview();
  }

  private preview() {
    if (!this.reduceMotion) {
      this.stopPreview = stancePreview(this.canvasRef.nativeElement, now => this.drawGame(now-this.pausedDuration));
    }
  }

  refreshUniform(): void {
    prepareFlight(this.ctx,this.park,this.uniform,this.defenseKit);
    if (this.gameState() !== 'gameover') this.refreshPark(false);
  }

  refreshPark(background=true): void {
    if (background) this.bgLayer = undefined;
    if (!this.animationId || this.paused()) this.drawGame();
  }

  ngOnDestroy(): void {
    this.stopPreview?.();
    releaseStage(this.ctx);
    this.park.destroy();
    if (this.animationId) cancelAnimationFrame(this.animationId);
    if (this.isBrowser && this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    this.resizeObserver?.disconnect();
    this.stopAudio();
    this.clearTimeouts();
    this.stopBgm();
  }

  private now(): number {
    return (this.paused() ? this.pausedAt : performance.now()) - this.pausedDuration;
  }

  private clearTimeouts() { this.jobs = []; }

  private later(fn: () => void, ms: number) {
    this.jobs.push({ due: this.now() + ms, fn });
  }

  @HostListener('document:visibilitychange')
  onVisibility() {
    if (this.isBrowser && document.hidden && !this.paused()) this.togglePause();
  }

  togglePause() {
    if (['ready', 'gameover'].includes(this.gameState())) return;
    if (!this.paused()) {
      this.cancelAim();
      this.pausedAt = performance.now();
      this.paused.set(true);
      this.stopAudio();
      cancelAnimationFrame(this.animationId);
    } else {
      this.pausedDuration += performance.now() - this.pausedAt;
      this.paused.set(false);
      this.canvasRef.nativeElement.focus({preventScroll:true});
      this.playBgm();
      this.startLoop();
    }
  }

  private stopAudio() {
    [this.bgm, this.releaseSound, this.mittSound, this.swingSound, this.hitSound, this.missSound, this.foulSound, this.homerunSound].forEach(a => a?.pause());
  }

  toggleSound() {
    this.settings.toggleSound();
    if (this.muted()) this.stopAudio();
    else if (!this.paused() && !['ready','gameover'].includes(this.gameState())) this.playBgm();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.code === 'Escape' && !event.repeat) { this.togglePause(); return; }
    if (!this.canSwing() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLElement && event.target.closest('button:not(.swing),a,input')) return;
    if ((event.code === 'ShiftLeft' || event.code === 'ShiftRight') && !event.repeat) {
      this.setPower(!this.powerSwing());
      return;
    }
    if (event.key.startsWith('Arrow')) this.manualAim = true;
    if (event.code === 'Space' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) this.swing();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.meetY.update(v => clamp(v + 0.25, -1.6, 1.6));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.meetY.update(v => clamp(v - 0.25, -1.6, 1.6));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.meetX.update(v => clamp(v - 0.25, -1.6, 1.6));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.meetX.update(v => clamp(v + 0.25, -1.6, 1.6));
    }
  }

  setPower(value: boolean): void {
    if (this.paused() || this.swingLocked()) return;
    this.powerSwing.set(value);
    if (this.gameState() === 'ready') this.drawGame();
    else this.canvasRef.nativeElement.focus({preventScroll:true});
  }

  private canSwing(): boolean {
    return !this.paused() && (this.gameState() === 'pitching' || this.gameState() === 'windup')
      && !this.swingPlan && !this.pitchDecided;
  }


  /** Aim from below the field, keeping a thumb clear of the actual pitch. */
  startAim(event:PointerEvent) {
    if (!event.isPrimary || event.button!==0 || !this.canSwing() || this.drag) return;
    const handle=event.currentTarget as HTMLButtonElement;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    this.canvasRef.nativeElement.focus({preventScroll:true});
    this.drag={pointer:event.pointerId,x:event.clientX,y:event.clientY,handle};
    this.manualAim=true;
    this.aiming.set(true);
    this.moveAim(event);
  }

  moveAim(event:PointerEvent) {
    if (!this.drag || event.pointerId!==this.drag.pointer || !this.canSwing()) return;
    // Match a comfortable finger travel to the full strike zone.
    const reach=clamp(this.canvasWidth*.12,34,70);
    this.meetX.set(clamp((event.clientX-this.drag.x)/reach,-1.6,1.6));
    this.meetY.set(clamp((this.drag.y-event.clientY)/reach,-1.6,1.6));
  }

  finishAim(event:PointerEvent) {
    if (event.pointerId!==this.drag?.pointer) return;
    this.moveAim(event);
    this.releaseAim();
    this.swing();
  }

  cancelAim(event?:PointerEvent) {
    if (!this.drag || (event && event.pointerId!==this.drag.pointer)) return;
    this.releaseAim();
    this.manualAim=false;
    this.meetX.set(0);
    this.meetY.set(0);
  }

  private releaseAim() {
    const active=this.drag;
    this.drag=undefined;
    this.aiming.set(false);
    if (active?.handle.hasPointerCapture(active.pointer)) active.handle.releasePointerCapture(active.pointer);
  }

  advanceResult() {
    if (!this.showResultMessage() || this.paused()) return;
    this.clearTimeouts();
    this.showResultMessage.set(false);
    if (this.gameState()==='result') {
      if (!this.match?.next()) this.nextAtBat();
    } else this.nextPitch();
  }

  onCanvasPointer(event: PointerEvent): void {
    if (this.drag) return;
    if (!this.canSwing() || event.button !== 0 || !event.isPrimary) return;
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const p = this.screenToZone(
      (event.clientX - rect.left) * this.canvasWidth / rect.width,
      (event.clientY - rect.top) * this.canvasHeight / rect.height,
    );
    this.meetX.set(clamp(p.x, -1.6, 1.6));
    this.meetY.set(clamp(p.y, -1.6, 1.6));
    this.manualAim = true;
    this.swing();
  }

  swing(): void {
    if (!this.canSwing()) return;
    this.releaseAim();
    const profile = swingProfile(this.powerSwing(),this.isMobile);
    const amount = this.manualAim ? profile.tapAssist : profile.autoAssist -
      (this.match?.difficulty() === 'expert' ? .09 : 0);
    const startMs = this.now();
    this.swingLocked.set(true);
    if (startMs >= this.pitchStartMs + BATTING.guideDelayMs) {
      this.meetX.update(v => v + (this.pitchLocation.x - v) * amount);
      this.meetY.update(v => v + (this.pitchLocation.y - v) * amount);
    }
    this.swingPlan = this.planSwing(startMs);
    this.playSound(this.swingSound);
  }

  // ====================================================================
  // ゲーム進行
  // ====================================================================
  setHand(which: 'pitcher' | 'batter', hand: Hand): void {
    if (this.gameState() !== 'ready' || this.handedness()[which] === hand) return;
    const next={...this.handedness(),[which]:hand};
    this.handedness.set(next);
    saveHandedness('homerun',next);
    this.drawGame();
  }

  returnToSetup(): void {
    if (this.gameState() !== 'gameover' || this.rankingSaving()) return;
    this.atBat.set(0);
    this.score.set(0);
    this.balls.set(0);
    this.strikes.set(0);
    this.meetX.set(0);
    this.meetY.set(0);
    this.atBatResults.set([]);
    this.pitchLog.set([]);
    this.lastPlay.set(null);
    this.flightTraj=null;
    this.swingPlan=null;
    this.swingLocked.set(false);
    this.gameState.set('ready');
    this.preview();
    if (this.isBrowser) requestAnimationFrame(()=>{
      if (this.canvasRef.nativeElement.isConnected) this.resizeCanvas(true);
    });
  }

  startGame(repeat = false): void {
    if (this.gameState() !== 'ready' && this.gameState() !== 'gameover') return;

    this.stopPreview?.();
    this.clearTimeouts();
    if(this.match) this.handedness.set({pitcher:'right',batter:this.match.state().options.batter ?? 'right'});
    if (!repeat) this.seed = Math.floor(Math.random() * 4294967296);
    this.paused.set(false);
    this.atBat.set(0);
    this.canvasRef.nativeElement.focus({preventScroll: true});
    this.canvasRef.nativeElement.closest('main')?.scrollIntoView({block:'start',behavior:'instant'});
    this.score.set(0);
    this.outs.set(0);
    this.atBatResults.set([]);
    this.pitchLog.set([]);
    this.savedRank.set(0);
    this.scoreSaved.set(false);
    this.rankingSaving.set(false);
    this.rankingRunId=undefined;
    this.nicknameError.set(null);
    this.lastPlay.set(null);
    this.playBgm();
    // In the standalone drill, the setup screen has already painted this view.
    this.warmupFrames = this.match ? 4 : 0;
    this.nextAtBat();
  }

  private nextAtBat(): void {
    if (this.match) {
      this.atBat.set(this.match.offense().next-1);
      this.outs.set(this.match.state().outs);
    } else if (this.atBat() >= this.totalAtBats) {
      this.endGame();
      return;
    }
    this.atBatStart = this.pitchLog().length;
    this.atBat.update(v => v + 1);
    const ordinal = this.match ? this.match.state().history.length+1 : this.atBat();
    this.pitchRandom = randomStream(this.seed ^ Math.imul(ordinal,1597334677));
    this.contactRandom = randomStream(this.seed ^ Math.imul(ordinal,3266489909));
    this.balls.set(0);
    this.strikes.set(0);
    this.meetX.set(0);
    this.meetY.set(0);
    this.nextPitch();
  }

  private nextPitch(): void {
    this.cancelAim();
    this.ensureCanvasSize();

    this.showResultMessage.set(false);
    this.lastPlay.set(null);
    this.swingTiming.set(null);
    this.timingMs.set(null);
    this.swingLocked.set(false);
    this.revealPitch.set(false);
    this.swingPlan = null;
    this.passedPlate = false;
    this.pitchDecided = false;
    this.pitchProgress = 0;
    this.pitchReleased = false;
    this.particles = [];
    this.ballTrail = [];
    this.meetX.set(0);
    this.meetY.set(0);
    this.manualAim = false;
    this.flightTraj = null;
    this.flightDone = false;
    this.flightFraction = 0;
    this.clearedFence = false;
    this.tip.set('');

    const difficulty = !this.match ? this.atBat() : this.initialPitch() ? 1 :
      ({casual:2,standard:4,expert:5})[this.match.difficulty()];
    const selected = choosePitch(difficulty, this.balls(), this.strikes(), this.pitchRandom);
    this.pitch = selected.pitch;
    const x=selected.location.x;
    this.pitchLocation = this.handedness().pitcher === 'left' && x
      ? {...selected.location,x:-x} : selected.location;
    const stamina=this.match ? this.match.stamina(this.match.offense().pitches+this.pitchLog().length-this.atBatStart) : 100;
    this.pitchSpeedKmh = selected.speedKmh-Math.round((100-stamina)*.075);
    this.pitchFlightMs = pitchFlightTime(this.pitchSpeedKmh) * 1000;

    this.currentPitchType.set(this.pitch);
    this.currentPitchSpeed.set(this.pitchSpeedKmh);

    // ワインドアップ（実際の投球動作と同じくリリースまで間がある）
    this.windupMs = selected.windupMs;
    this.pitchStartMs = this.now() + this.windupMs;
    this.gameState.set('windup');
    if (!this.animationId) this.startLoop();
  }

  private startLoop(): void {
    cancelAnimationFrame(this.animationId);
    this.lastFrame = this.now();
    const pacing=new DeliveryPacing();
    const loop = (frame?:number) => {
      if (this.paused()) return;
      // Sample the display clock once. All actors, ball and contact checks
      // use the same instant, even if drawing the stadium takes a long time.
      const raw = frame === undefined ? this.lastFrame : Math.max(this.lastFrame,frame-this.pausedDuration);
      const live = !this.pitchDecided && (this.gameState()==='windup' || this.gameState()==='pitching');
      const delay = pacing.stall(raw-this.lastFrame,live);
      // Never backdate a frame before a swing already registered during the gap.
      const stall = this.swingPlan ? Math.min(delay,Math.max(0,raw-this.swingPlan.startMs)) : delay;
      this.pausedDuration+=stall;
      const now=raw-stall;
      const elapsed=now-this.lastFrame;
      // A cold compositor can block while the first few frames are being
      // painted. Don't charge that stall to the batter's first windup.
      if (frame!==undefined && this.warmupFrames>0) {
        this.warmupFrames--;
        if (elapsed>100 && this.gameState()==='windup' && !this.swingPlan) {
          this.pitchStartMs+=elapsed-1000/60;
        }
      }
      this.frameStep = clamp(elapsed * .06, 0, 3);
      this.lastFrame = now;
      const due = this.jobs.filter(job => job.due <= now);
      if (due.length) {
        this.jobs = this.jobs.filter(job => job.due > now);
        due.forEach(job => job.fn());
      }
      const state = this.gameState();
      if (state === 'gameover' || state === 'ready') { this.animationId = 0; return; }
      this.updateEffects();
      const earlyMiss=state==='result' && this.swingPlan?.contact.whiff && this.pitchProgress<1;
      if (state === 'windup' || state === 'pitching' || earlyMiss) this.updatePitch(now);
      else if (state === 'flying') this.updateFlight(now);
      this.updateParticles();
      const gathering = !this.swingPlan && now < this.pitchStartMs - 320;
      const field = state === 'flying' && now - this.flightStartMs >= BATTING.presentationMs;
      const settled = this.showResultMessage() && now - this.pitchStartMs >= DELIVERY_RECOVERY_MS;
      if (this.resolution.sample(elapsed+stall, field ? 'field' : gathering || settled ? 'setup' : 'delivery')) {
        this.resolution.resize(this.ctx,this.canvasWidth,this.canvasHeight);
      }
      this.drawGame(now);
      this.animationId = requestAnimationFrame(loop);
    };
    loop();
  }

  private updatePitch(now: number): void {
    if (now < this.pitchStartMs) {
      this.resolveSwingIfDue(now);
      return;
    }
    if (!this.pitchReleased) {
      // Even a third strike on a very early swing has a visible release.
      if (this.gameState() === 'windup') this.gameState.set('pitching');
      this.pitchReleased = true;
      this.playSound(this.releaseSound);
    }

    const plan=this.swingPlan;
    const timing=plan && !plan.contact.whiff ? plan.timingErrorMs : 0;
    const elapsed=now-this.pitchStartMs;
    this.pitchProgress = clamp(approachProgress(elapsed,this.pitchFlightMs,timing),0,1.6);

    // 2D 表示の残像だけを計算する。3D は投球と同じカメラで軌跡を投影する。
    this.ballTrail.length = 0;
    if (!this.reduceMotion && this.ctx.canvas.dataset.renderer !== 'webgl2' &&
        this.pitchProgress <= 1.15 && (!this.pitchDecided || plan?.contact.whiff)) {
      for (let i = 1; i <= 10; i++) {
        const p = approachProgress(elapsed-i*9,this.pitchFlightMs,timing);
        if (p <= 0) break;
        this.ballTrail.push({ ...this.ballScreenPos(p), alpha: 1 - i / 11 });
      }
    }

    this.resolveSwingIfDue(now);

    // 本塁通過後の見送り判定
    if (!this.passedPlate && this.pitchProgress >= 1 && !this.swingPlan && !this.pitchDecided) {
      this.passedPlate = true;
      this.onTakenPitch();
    }
  }

  /** 入力時に軌道を確定し、打球が当たるフレームで狙いを変えない。 */
  private planSwing(startMs: number) {
    const contactTimeMs = startMs + this.BAT_LAG_MS;
    const plateTimeMs = this.pitchStartMs + this.pitchFlightMs;
    // ＋が振り遅れ、－が早すぎ
    const timingErrorMs = contactTimeMs - plateTimeMs;

    // ミートポイントとボールのズレ（cm換算）
    const zoneHalfWidthCm = (FIELD.ZONE_WIDTH / 2) * 100;
    const zoneHalfHeightCm = ((FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM) / 2) * 100;
    const horizontalMissCm = (this.meetX() - this.pitchLocation.x) * zoneHalfWidthCm;
    const verticalMissCm = (this.meetY() - this.pitchLocation.y) * zoneHalfHeightCm;

    // タッチ操作は指で狙う分だけ精度が落ちるため、モバイルは判定を少し甘くする
    const profile = swingProfile(this.powerSwing(),this.isMobile);
    const level = (this.match?.missPenalty() ?? 1)*(this.traits()?.missScale ?? 1);

    const contact = contactForBatter({
      timingErrorMs: timingErrorMs * profile.timingPenalty * level,
      verticalMissCm: verticalMissCm * profile.aimPenalty * level,
      horizontalMissCm: horizontalMissCm * profile.aimPenalty * level,
      pitchSpeedKmh: this.pitchSpeedKmh,
      power: profile.power*(this.traits()?.exitScale ?? 1),
    }, this.handedness().batter, this.contactRandom);
    const meet={x:this.meetX(),y:this.meetY()};
    const target=contact.whiff ? plateTarget(meet) : contactTarget(meet,this.pitchLocation);
    return {startMs,contactTimeMs,timingErrorMs,verticalMissCm,horizontalMissCm,profile,level,contact,target};
  }

  private resolveSwingIfDue(now: number): void {
    const plan = this.swingPlan;
    if (!plan || this.pitchDecided || now < plan.contactTimeMs) return;
    const {timingErrorMs, verticalMissCm, horizontalMissCm, profile, level, contact} = plan;
    this.pitchDecided = true;
    this.timingMs.set(Math.round(timingErrorMs));
    this.revealPitch.set(true);
    this.logPitch('swing');

    const absTiming = Math.abs(timingErrorMs);
    this.swingTiming.set(
      contact.whiff
        ? (timingErrorMs > 0 ? 'late' : 'early')
        : absTiming <= SWING_WINDOW_MS * 0.22 ? 'perfect'
          : absTiming <= SWING_WINDOW_MS * 0.5 ? 'good'
            : timingErrorMs > 0 ? 'late' : 'early'
    );

    const timing = Math.round(absTiming) + 'ms ' + (timingErrorMs > 0 ? '遅い' : '早い');
    const vertical = Math.round(Math.abs(verticalMissCm)) + 'cm ' + (verticalMissCm > 0 ? '高い' : '低い');
    const horizontal = Math.round(Math.abs(horizontalMissCm)) + 'cm ' + (horizontalMissCm > 0 ? '右' : '左');
    this.tip.set(contact.whiff && absTiming * profile.timingPenalty * level < SWING_WINDOW_MS
      ? 'バットが' + (Math.abs(verticalMissCm) / 9 >= Math.abs(horizontalMissCm) / 22 ? vertical : horizontal)
      : absTiming < 15 ? 'タイミングぴったり' : timing);

    if (contact.whiff) {
      this.playSound(this.missSound);
      this.addStrike('空振り');
      return;
    }

    const speeds=this.match ? runningSpeeds(this.match.state()) : undefined;
    const play = withRunners(resolveBattedBall(contact,this.contactRandom,speeds,this.settings.venue()),
      this.match?.state().bases ?? [],this.match?.state().outs ?? 0,!!this.match,
      this.match ? runnerNumbers(this.match.state()) : undefined);
    play.delivery={
      view:'box',pitch:this.pitch,speed:this.pitchSpeedKmh,actual:{...this.pitchLocation},
      aim:{x:this.meetX(),y:this.meetY()},hands:{...this.handedness()},
      windupMs:this.windupMs,flightMs:this.pitchFlightMs,timingMs:timingErrorMs,
      jersey:this.hitter()?.number ?? 8,
    };
    this.lastPlay.set(play);
    if (!this.reduceMotion) {
      this.impactFlashAlpha = play.barrel ? .09 : .035;
      this.addContactParticles(play.barrel);
    }

    if (play.outcome === 'foul') {
      this.playSound(this.foulSound);
      this.onFoul(play);
      return;
    }

    // インプレー: 打球の飛翔を描画
    this.playSound(this.hitSound);
    this.startFlight(play,plan.contactTimeMs);
  }

  private logPitch(called: 'strike' | 'ball' | 'swing'): void {
    this.pitchLog.update(log => [
      ...log,
      { location: { ...this.pitchLocation }, pitch: this.pitch, speedKmh: this.pitchSpeedKmh, called },
    ]);
  }

  /** 見送った場合の球審の判定 */
  private onTakenPitch(): void {
    this.cancelAim();
    this.swingLocked.set(true);
    this.playSound(this.mittSound);
    this.pitchDecided = true;
    this.revealPitch.set(true);
    const strike = isStrike(this.pitchLocation);
    this.logPitch(strike ? 'strike' : 'ball');

    if (strike) {
      this.swingTiming.set(null);
      this.addStrike('見逃し');
    } else {
      this.balls.update(b => b + 1);
      if (this.balls() >= 4) {
        this.finishAtBat('walk', 'フォアボール', 120, '四球で出塁');
      } else {
        this.showCall('ボール', '');
        this.later(() => this.nextPitch(), 900);
      }
    }
  }

  private addStrike(label: string): void {
    this.strikes.update(s => s + 1);
    if (this.strikes() >= 3) {
      this.finishAtBat('strikeout', '三振', 0, label);
    } else {
      this.showCall('ストライク', label);
      // A very early swing can miss before release. Finish the same
      // delivery and let the back foot settle before the next automatic pitch.
      this.later(() => this.nextPitch(), Math.max(900,this.pitchStartMs+DELIVERY_RECOVERY_MS-this.now()));
    }
  }

  private onFoul(play: PlayResult): void {
    // 実際のルール通り、2ストライクからのファウルはカウントしない
    const full = this.strikes() === 2;
    if (!full) this.strikes.update(s => s + 1);
    this.showCall('ファウル', full ? 'カウントは変わりません' : '');
    this.later(() => this.nextPitch(), 1100);
  }

  private startFlight(play: PlayResult, contactTimeMs: number): void {
    this.flightTraj = play.trajectory;
    this.flightSpray = play.sprayAngleDeg;
    this.flightStartMs = contactTimeMs;
    this.flightDone = false;
    this.receptions = 0;
    this.ballTrail = [];
    this.gameState.set('flying');
  }

  private updateFlight(now: number): void {
    if (!this.flightTraj) { this.finishFlight(); return; }
    const play = this.lastPlay();
    const {fraction} = flightClock(now-this.flightStartMs,this.flightTraj,play ? sequenceDuration(play) : undefined);
    this.flightFraction = play ? sequenceAfterCut(play,BATTING.presentationMs/1000,fraction) : fraction;
    if (play) {
      const caught=gloveCount(play,this.flightFraction);
      if (caught>this.receptions) this.playSound(this.mittSound);
      this.receptions=caught;
    }
    if (fraction >= 1) this.finishFlight();
  }

  private finishFlight(): void {
    if (this.flightDone) return;
    this.flightDone = true;
    const play = this.lastPlay();
    if (!play) { this.nextAtBat(); return; }

    const points: Record<PlayOutcome, number> = {
      homerun: 1000 + Math.round(play.distance * 12),
      triple: 700,
      double: 500,
      single: 300,
      out: 20,
      foul: 0,
      strikeout: 0,
      walk: 120,
    };
    const bonus = play.barrel ? 300 : 0;
    const sub = play.battedType==='ground'
      ? (play.outcome==='out' ? (play.doublePlay ? '二塁 → 一塁' : '一塁アウト') : 'ゴロ')
      : play.battedType ? `${BATTED_BALL_LABEL[play.battedType]}・${play.hangTime}秒滞空` : '';
    this.finishAtBat(play.outcome, OUTCOME_LABEL[play.outcome], points[play.outcome] + bonus, sub);
  }

  private finishAtBat(outcome: PlayOutcome, label: string, points: number, sub = ''): void {
    const play = this.lastPlay();
    if (this.match) {
      const decision=this.match.record(outcome,this.pitchLog().length-this.atBatStart,play);
      label=decision.label;
      sub=[decision.scored ? decision.scored+'点' : '', sub].filter(Boolean).join('　');
    }
    this.score.update(s => s + points);
    this.lastOutcomeLabel.set(label);
    this.lastOutcomeSub.set(sub);
    this.showResultMessage.set(true);

    this.atBatResults.update(r => [...r, {
      outcome,
      distance: play?.distance ?? 0,
      exitVelocityKmh: play?.exitVelocityKmh ?? 0,
      launchAngleDeg: play?.launchAngleDeg ?? 0,
      barrel: play?.barrel ?? false,
      clip: play?.trajectory && play.outcome !== 'foul' ? {
        play, label: (r.length+1)+'打席目', uniform:this.defenseKit, battingKit:this.uniform,
      } : undefined,
    }]);

    if (outcome === 'out' || outcome === 'strikeout') {
      this.outs.update(o => o + 1);
    }

    this.gameState.set('result');

    const finish = this.pitchStartMs + DELIVERY_RECOVERY_MS - this.now();
    this.later(() => this.advanceResult(),Math.max(outcome === 'homerun' ? 2600 : 1900,finish));
  }

  private showCall(text: string, sub: string): void {
    this.lastOutcomeLabel.set(text);
    this.lastOutcomeSub.set(sub);
    this.showResultMessage.set(true);
  }

  private endGame(): void {
    this.gameState.set('gameover');
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.stopBgm();
    this.animationId = 0;
  }

  async saveScore(): Promise<void> {
    if (this.gameState() !== 'gameover' || this.scoreSaved() || this.rankingSaving()) return;

    const trimmed = (this.nickname ?? '').trim();
    // 制御文字を除去
    const sanitized = trimmed.normalize('NFC');

    if (!sanitized) {
      this.nicknameError.set('ニックネームを入力してください。');
      return;
    }
    if ([...sanitized].length > 20 || /[\p{Cc}\p{Cf}<>]/u.test(sanitized)) {
      this.nicknameError.set('ニックネームは1〜20文字で入力してください。');
      return;
    }

    this.nickname = sanitized;
    this.nicknameError.set(null);

    const runId=this.rankingRunId ??= crypto.randomUUID();
    this.rankingSaving.set(true);
    const result=await this.gameScoreService.publishScore('homerun',sanitized,this.score(),runId);
    if(this.rankingRunId!==runId) return;
    this.rankingSaving.set(false);
    this.highScore.set(this.gameScoreService.getHighScore('homerun'));
    if (result.scope === 'shared') {
      this.savedRank.set(result.rank);
      this.scoreSaved.set(true);
    } else {
      this.nicknameError.set(result.error ?? 'サーバーに保存できませんでした。');
    }
  }

  // ====================================================================
  // 3D投影（本塁後方のカメラ）
  // ====================================================================
  private setupCamera(): void {
    this.camera=deliveryCamera('box',this.canvasWidth,this.canvasHeight);
  }

  private ballScreenPos(progress:number) {
    return this.camera.incoming(this.pitch,this.pitchLocation,this.handedness().pitcher,
      this.pitchFlightMs,progress);
  }

  private drawGame(now = this.now()): void {
    if (!this.ctx || this.canvasWidth <= 0) return;
    const c = this.ctx, w = this.canvasWidth, h = this.canvasHeight;
    const state = this.gameState();
    c.save();
    const play = this.lastPlay();
    if (this.flightTraj && play && now - this.flightStartMs >= BATTING.presentationMs) {
      const pos = drawFlight(c,w,h,play,this.flightFraction,this.park,this.settings.venue(),this.defenseKit,this.reduceMotion,this.uniform);
      if (!this.clearedFence && play.outcome === 'homerun' && pos.distance > fenceDistanceAt(this.flightSpray,play.venue)) {
        this.clearedFence = true;
        this.playSound(this.homerunSound);
        if (!this.reduceMotion) this.addFireworkParticles(pos.x,pos.y);
      }
    } else {
      const idle=this.reduceMotion ? 0 : Math.sin(now*.0031);
      const hands=this.handedness();
      const plan=this.swingPlan;
      const dt=plan ? swingClock(now,plan.startMs) : 0;
      const plateMs=state==='ready' ? -1000 : now-this.pitchStartMs-this.pitchFlightMs;
      const frame=battingFrame(plateMs,plan ? dt : null,this.BAT_LAG_MS);
      const aim=plan?.target ?? plateTarget({x:this.meetX(),y:this.meetY()});
      const current=this.match?.state();
      const runners=current?.bases.some(Boolean) ? runnerNumbers(current) : undefined;
      const missedEarly=plan?.contact.whiff && plateMs<0;
      // A late miss is still animating after the ball has gone by.
      const inAir=(state==='pitching' && !this.pitchDecided && (!plan?.contact.whiff || plateMs<0))
        || (missedEarly && now>=this.pitchStartMs);
      const passed=(plan?.contact.whiff || this.passedPlate) && plateMs>=0 && plateMs<58;
      const hit=play && (this.flightTraj || (play.outcome==='foul' && dt<BATTING.presentationMs)) ? play : undefined;
      const venue=this.settings.venue();
      const rendered=drawAtBat(c,w,h,this.park,venue,{
        view:'box',phase:state==='ready' ? 0 : delivery3D(now-this.pitchStartMs,this.windupMs),
        frame,hands,idle,pitching:this.defenseKit,batting:this.uniform,runners,
        board:venue!=='school'?this.board():undefined,jersey:this.hitter()?.number??8,
        target:fieldTarget('box',aim),
        contactBall:plan&&!plan.contact.whiff?fieldTarget('box',plateTarget(this.pitchLocation)):undefined,
      },hit||inAir||passed ? {
        pitch:this.pitch,actual:this.pitchLocation,flightMs:this.pitchFlightMs,
        progress:passed ? 1+plateMs/this.pitchFlightMs : this.pitchProgress,
        elapsed:hit?dt:plateMs,result:hit,
      }:undefined,this.reduceMotion);
      if (!rendered) {
        const phase=state==='ready' ? 0 : deliveryPhase(now-this.pitchStartMs,this.windupMs);
        const runner=runners?.[2]??0;
        if (!this.bgLayer) {
          useEquipment(c,this.park.image('player-gear'));
          this.bgLayer = document.createElement('canvas');
          this.bgLayer.width = c.canvas.width; this.bgLayer.height = c.canvas.height;
          const bg = this.bgLayer.getContext('2d')!;
          bg.scale(c.canvas.width/w,c.canvas.height/h);
          drawBallpark(bg,w,h,this.camera.plateScale,this.park.view(venue,'outfield'),
            this.park.image('ballpark-clay'),venue);
        }
        c.drawImage(this.bgLayer,0,0,w,h);
        if(venue!=='school' && this.park.view(venue,'outfield').naturalWidth) {
          outfieldStand(c,w,h,this.board());
        }
        behindMound(c,w,this.project,outfieldAtlas(this.park,this.defenseKit),
          runner ? outfieldAtlas(this.park,this.uniform) : undefined,runner,this.reduceMotion ? 0 : phase);
        const rubber=this.project(0,0,FIELD.MOUND_TO_PLATE);
        const runUp=FIELD.MOUND_TO_PLATE-RELEASE.z;
        const body=this.project(0,0,RELEASE.z+moundDeliveryDepth(phase,runUp));
        const plant=this.project(0,0,RELEASE.z+moundDeliveryDepth(FRONT_PLANT_PHASE,runUp));
        drawPitcher(c,body,rubber,plant,phase,idle,hands.pitcher,this.defenseKit);
        const batterX=BATTER_X*handSign(hands.batter);
        const batter=this.project(batterX,0,0);
        drawBatter(c,batter.x,batter.y,batter.scale,frame,
          (aim.x-batterX)*100,aim.y*100,-idle,this.uniform,hands.batter,this.hitter()?.number,this.reduceMotion);
      }
      if (!this.flightTraj) {
        this.drawStrikeZone();
        if (hit) {
          if(!rendered)this.drawContact(hit,dt/1000);
        }
        else if (this.pitchDecided && this.showResultMessage() && !missedEarly && !(rendered && passed)) this.drawCrossing();
        else if (!this.pitchDecided) this.drawMeetCursor(now);
        if (!rendered && (inAir || (passed && !this.pitchDecided))) {
          this.drawBallTrail();
          this.drawPitchedBall();
        }
      } else if (play && !rendered) {
        this.drawContact(play,dt/1000);
      }
    }
    if (!this.reduceMotion) {
      this.drawParticles();
      if (this.impactFlashAlpha > 0) {
        c.fillStyle = 'rgba(255,238,188,' + this.impactFlashAlpha * .55 + ')';
        c.fillRect(0,0,w,h);
      }
    }
    c.restore();
  }

  private drawContact(play: PlayResult, seconds: number) {
    const at=(t:number)=>this.camera.outgoing(play,this.pitchLocation,t);
    const ball = at(seconds), tail = at(Math.max(0,seconds-.055)), c=this.ctx;
    if (!this.reduceMotion && seconds > .001) {
      const trail = c.createLinearGradient(tail.x,tail.y,ball.x,ball.y);
      trail.addColorStop(0,'#fff3bd00'); trail.addColorStop(1,'#ffffe6cf');
      c.strokeStyle = trail; c.lineWidth = Math.max(2,ball.scale*.043);
      c.beginPath(); c.moveTo(tail.x,tail.y); c.lineTo(ball.x,ball.y); c.stroke();
    }
    const light = BALLPARK_LIGHT.batting;
    stitchedBall(c,ball.x,ball.y,Math.max(3,ball.scale*.0366),seconds*34,light.ball,light.keyX);
  }

  /** ストライクゾーン（本塁上の枠） */
  private drawStrikeZone(): void {
    const ctx = this.ctx;
    const tl = this.project(-FIELD.ZONE_WIDTH / 2, FIELD.ZONE_TOP, 0);
    const br = this.project(FIELD.ZONE_WIDTH / 2, FIELD.ZONE_BOTTOM, 0);
    const x = tl.x, y = tl.y, w = br.x - tl.x, h = br.y - tl.y;

    ctx.save();
    strikeGrid(ctx,x,y,w,h);
    ctx.restore();
  }

  /** 投球後、収束する輪と芯を同時に表示。重なるのはボール到達ではなく振り始めの時刻。 */
  private drawMeetCursor(now: number): void {
    const c = this.ctx;
    const elapsed = now - this.pitchStartMs;
    const show = this.gameState() === 'pitching' && elapsed > BATTING.guideDelayMs;
    const target = show ? this.pitchLocation : {x:0,y:0};
    const world = this.zoneToWorld(target);
    const p = this.project(world.x,world.y,0);
    const f = show ? clamp((elapsed - BATTING.guideDelayMs) /
      (this.pitchFlightMs-this.BAT_LAG_MS-BATTING.guideDelayMs),0,1) : 0;
    const radius = Math.max(10,.105*p.scale) * (this.powerSwing() ? .79 : 1);
    c.save();
    c.strokeStyle = this.powerSwing() ? '#ffa16c' : '#ffe280'; c.lineWidth = 2.2;
    c.beginPath(); c.arc(p.x,p.y,radius,0,2*Math.PI); c.stroke();
    if (show && !this.pitchDecided) {
      c.strokeStyle = f>.82 ? '#ffdf63' : '#ffffff';
      c.lineWidth = f>.82 ? 4 : 2;
      c.beginPath(); c.arc(p.x,p.y,radius*(1+2.2*(1-f)),0,2*Math.PI); c.stroke();
    }
    if (this.manualAim) {
      const aim = this.zoneToWorld({x:this.meetX(),y:this.meetY()});
      const m = this.project(aim.x,aim.y,0);
      const tolerance=1/((this.traits()?.missScale ?? 1)*(this.match?.missPenalty() ?? 1));
      const size=radius*tolerance;
      c.fillStyle='#1bcff82c';c.strokeStyle='#001927ac';c.lineWidth=4;
      c.beginPath();c.ellipse(m.x,m.y,size*1.7,size*.78,0,0,Math.PI*2);c.fill();c.stroke();
      c.strokeStyle='#6ffaff'; c.lineWidth=1.75;
      c.stroke();
      c.beginPath(); c.moveTo(m.x-7,m.y); c.lineTo(m.x+7,m.y);
      c.moveTo(m.x,m.y-7); c.lineTo(m.x,m.y+7); c.stroke();
    }
    c.restore();
  }

  /** Hold the pitch at the plate during the call. The cyan ellipse shows
   * the player's corrected contact point for a manually aimed swing. */
  private drawCrossing() {
    const c=this.ctx;
    const end=this.ballScreenPos(1);
    const r=Math.max(4,end.r);
    const color=isStrike(this.pitchLocation) ? '#ffdf75' : '#8edaff';
    c.save();
    if (!this.reduceMotion) {
      const start=this.ballScreenPos(.35);
      const gradient=c.createLinearGradient(start.x,start.y,end.x,end.y);
      gradient.addColorStop(0,'#ffffff00');
      gradient.addColorStop(.76,'#fbf6e5ba');
      gradient.addColorStop(1,color);
      c.strokeStyle=gradient;
      c.lineWidth=Math.max(1.5,r*.36);
      c.beginPath();
      for(let i=14;i<=40;i++) {
        const point=this.ballScreenPos(i/40);
        c.lineTo(point.x,point.y);
      }
      c.stroke();
    }
    if (this.swingPlan && this.manualAim) {
      const aim=plateTarget({x:this.meetX(),y:this.meetY()});
      const mark=this.project(aim.x,aim.y,0);
      c.strokeStyle='#74faff';
      c.lineWidth=2;
      c.beginPath();
      c.ellipse(mark.x,mark.y,2.7*r,1.15*r,0,0,2*Math.PI);
      c.stroke();
      c.fillStyle='#74faff';
      c.fillRect(mark.x-1.5,mark.y-1.5,3,3);
    }
    c.fillStyle='#0b192da1';
    c.strokeStyle=color;
    c.lineWidth=2;
    c.beginPath();
    c.arc(end.x,end.y,r+3,0,2*Math.PI);
    c.fill();
    c.stroke();
    const light=BALLPARK_LIGHT.batting;
    stitchedBall(c,end.x,end.y,r,.65,light.ball,light.keyX);
    c.restore();
  }

  private drawPitchedBall(): void {
    if (this.gameState() === 'windup') return;
    const p = this.pitchProgress;
    if (p > 1.25) return;

    const ctx = this.ctx;
    const pos = this.ballScreenPos(p);

    // 縫い目つきのボール
    const light = BALLPARK_LIGHT.batting;
    stitchedBall(ctx,pos.x,pos.y,pos.r,this.reduceMotion ? 0 : p*this.pitchFlightMs*.021,light.ball,light.keyX);

    // 最初の数フレームで球が突然発光して大きく見えないようにする。
    if (pos.r < 7 && p > 0) {
      ctx.globalAlpha = .11 * clamp(p/.12, 0, 1);
      ctx.fillStyle = light.rim;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, pos.r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private drawBallTrail(): void {
    const ctx = this.ctx;
    if(!this.ballTrail.length) return;
    const head=this.ballScreenPos(this.pitchProgress);
    const end=this.ballTrail[this.ballTrail.length-1];
    const glint=ctx.createLinearGradient(end.x,end.y,head.x,head.y);
    glint.addColorStop(0,'#e8f5ff00');
    glint.addColorStop(.7,'#e1f9ff4f');
    glint.addColorStop(1,'#fffdebba');
    ctx.save();
    ctx.fillStyle=glint;
    ctx.beginPath();
    const angle=Math.atan2(head.y-end.y,head.x-end.x);
    const dx=-Math.sin(angle),dy=Math.cos(angle);
    for(const side of [1,-1]){
      if(side>0) ctx.moveTo(head.x+dx*head.r*.76,head.y+dy*head.r*.76);
      for(let i=0;i<this.ballTrail.length;i++){
        const t=this.ballTrail[side>0 ? i : this.ballTrail.length-1-i];
        const radius=t.r*t.alpha*.8;
        ctx.lineTo(t.x+dx*radius*side,t.y+dy*radius*side);
      }
      if(side>0) ctx.lineTo(end.x,end.y);
      else ctx.lineTo(head.x-dx*head.r*.76,head.y-dy*head.r*.76);
    }
    ctx.fill();
    ctx.restore();
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    this.particles.forEach(p => {
      ctx.globalAlpha = (p.life / p.maxLife) ** 1.25;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(p.x,p.y,p.size*1.7,p.size*.52,Math.atan2(p.vy,p.vx),0,Math.PI*2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  private updateEffects(): void {
    if (this.impactFlashAlpha > 0) {
      this.impactFlashAlpha *= 0.85 ** this.frameStep;
      if (this.impactFlashAlpha < 0.01) this.impactFlashAlpha = 0;
    }
  }

  private updateParticles(): void {
    if (!this.particles.length) return;
    this.particles = this.particles.filter(p => {
      p.x += p.vx * this.frameStep;
      p.y += p.vy * this.frameStep;
      p.vy += 0.22 * this.frameStep;
      p.life -= this.frameStep;
      return p.life > 0;
    });
  }

  private addContactParticles(barrel:boolean): void {
    const world = this.zoneToWorld(this.pitchLocation);
    const p = this.project(world.x,world.y,0);
    const count = barrel ? 8 : 4;
    const scale=clamp(this.canvasHeight/440,.65,1.65);
    for (let i=0; i<count; i++) {
      const angle = Math.random()*Math.PI*2;
      const speed = (1.6+Math.random()*4.4)*scale;
      this.particles.push({
        x:p.x,y:p.y,
        vx:Math.cos(angle)*speed,
        vy:Math.sin(angle)*speed-1.1,
        life:9+Math.random()*6,maxLife:15,
        color:i%2 && barrel ? '#ffd485' : '#fffceb',
        size:(.8 + Math.random()*1.1)*scale,
      });
    }
  }

  private addFireworkParticles(x: number, y: number): void {
    const colors = ['#ffd06c','#faecc5','#ffdf8c','#ffffff'];
    for (let i=0;i<22;i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 3;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 14+Math.random()*10, maxLife: 24,
        color: colors[i % colors.length],
        size: .7 + Math.random() * 1.2,
      });
    }
  }

  // ====================================================================
  // キャンバス
  // ====================================================================
  private ensureCanvasSize(): void {
    if (this.canvasWidth > 0 && this.canvasHeight > 0) return;
    if (this.isBrowser && this.canvasRef?.nativeElement) this.resizeCanvas();
    if (this.canvasWidth <= 0) this.canvasWidth = 800;
    if (this.canvasHeight <= 0) this.canvasHeight = 500;
    this.setupCamera();
  }

  private resizeCanvas(force=false): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const container = canvas.parentElement;
    if (!container) return;

    this.isMobile = window.innerWidth < this.MOBILE_BREAKPOINT;

    const containerWidth = container.clientWidth || container.offsetWidth;
    const containerHeight = container.clientHeight || container.offsetHeight;
    const width = containerWidth, height = containerHeight;
    if (width <= 0 || height <= 0) return;
    const resized = this.resolution.resize(this.ctx,width,height);
    if (!force && !resized && this.canvasWidth===width && this.canvasHeight===height) return;
    this.bgLayer = undefined;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';

    this.canvasWidth = width;
    this.canvasHeight = height;
    this.setupCamera();

    this.drawGame();
  }

  // ====================================================================
  // サウンド
  // ====================================================================
  private initSounds(): void {
    const make = (src: string, volume: number) => {
      try {
        const a = new Audio(src);
        a.volume = volume;
        a.addEventListener('error', () => { /* ファイルが無い場合は無音 */ });
        return a;
      } catch { return undefined; }
    };
    this.releaseSound = make('assets/sounds/pitch.mp3', .55);
    this.mittSound = make('assets/sounds/catch.mp3', .68);
    this.swingSound = make('assets/sounds/bat-swing.mp3', 0.6);
    this.homerunSound = make('assets/sounds/homerun.mp3', 0.8);
    this.hitSound = make('assets/sounds/hit.mp3', 0.7);
    this.foulSound = make('assets/sounds/foul.mp3', 0.6);
    this.missSound = make('assets/sounds/miss.mp3', 0.6);
    try {
      this.bgm = new Audio('assets/sounds/background-music.mp3');
      this.bgm.loop = true;
      this.bgm.volume = 0.16;
      this.bgm.addEventListener('error', () => { this.bgm = undefined; });
    } catch { this.bgm = undefined; }
  }

  private playSound(sound?: HTMLAudioElement): void {
    if (!this.isBrowser || this.muted() || !sound) return;
    try {
      sound.currentTime = 0;
      // 音源が無い / 自動再生がブロックされた場合の Promise 拒否を握り潰す
      sound.play()?.catch(() => { /* noop */ });
    } catch { /* noop */ }
  }

  private playBgm(): void {
    if (!this.isBrowser || this.muted() || !this.bgm) return;
    try { this.bgm.play()?.catch(() => { /* noop */ }); } catch { /* noop */ }
  }

  private stopBgm(): void {
    if (!this.bgm) return;
    this.bgm.pause();
    this.bgm.currentTime = 0;
  }

  // テンプレート用ヘルパー
  // ====================================================================
  homerunCount = computed(() => this.atBatResults().filter(r => r.outcome === 'homerun').length);
  hitCount = computed(() => this.atBatResults().filter(r => ['single', 'double', 'triple', 'homerun'].includes(r.outcome)).length);
  /** 打率（打数 = 打席数 − 四球） */
  battingAverage = computed(() => {
    const results = this.atBatResults();
    const atBats = results.filter(r => r.outcome !== 'walk').length;
    if (atBats === 0) return '.000';
    const avg = this.hitCount() / atBats;
    return avg.toFixed(3).replace(/^0/, '');
  });
  maxDistance = computed(() => Math.max(0, ...this.atBatResults().map(r => r.distance)));
  maxExitVelocity = computed(() => Math.max(0, ...this.atBatResults().map(r => r.exitVelocityKmh)));

  outcomeLabel(outcome: PlayOutcome): string {
    return OUTCOME_LABEL[outcome];
  }

  outcomeMark(outcome: PlayOutcome): string {
    switch (outcome) {
      case 'homerun': return 'HR';
      case 'triple': return '3B';
      case 'double': return '2B';
      case 'single': return 'H';
      case 'walk': return 'BB';
      case 'strikeout': return 'K';
      default: return 'O';
    }
  }

  battedTypeLabel(): string {
    const play = this.lastPlay();
    return play?.battedType ? BATTED_BALL_LABEL[play.battedType] : '';
  }

  /** 配球チャート用: ゾーン座標をパーセントに変換（-1.8〜1.8 を 0〜100%） */
  chartX(p: ZonePoint): number {
    return 50 + (p.x / 1.8) * 50;
  }

  chartY(p: ZonePoint): number {
    return 50 - (p.y / 1.8) * 50;
  }
}
