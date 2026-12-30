import { Component, ChangeDetectionStrategy, signal, computed, inject, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewInit, PLATFORM_ID, Inject, HostListener } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { MatchSession } from '../match/match-session';
import { LineScoreComponent } from '../match/line-score.component';
import { GameBarComponent } from '../../shared/game-bar.component';
import { UniformPickerComponent } from '../../shared/uniform-picker.component';
import { VenuePickerComponent } from '../../shared/venue-picker.component';
import { GameSettings } from '../../shared/game-settings';
import { ParkImages, stitchedBall } from '../../shared/stadium';
import { GameScoreService } from '../../../../services/game-score.service';
import { SEOService } from '../../../../services/seo.service';
import { GameResultComponent } from '../../shared/game-result.component';
import {
  classifyBattedBall,
  BATTED_BALL_LABEL,
  BattedBallType,
  fenceDistanceAt,
  clamp,
} from '../../shared/baseball-physics';

import { CATCH, fieldingCue, looseBall, limitOutfield, planFly, runVelocity, samplePath } from './catch-dynamics';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { releaseStage, renderStage } from '../../shared/three-d/stage';
import { facing, outfieldStage } from '../../shared/three-d/outfield';
import { FIELDER_ATLAS, SHEET_WIDTH, paintFielderSprite, paintPark, paintPlayer } from './catch-art';

type GameState = 'ready' | 'flight' | 'result' | 'gameover';
type CatchKind = 'normal' | 'running' | 'jumping' | 'diving' | 'fence' | null;

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; color: string; size: number;
}

interface PlayRecord {
  caught: boolean;
  kind: CatchKind;
  battedType: BattedBallType;
  distance: number;
  hangTime: number;
  runDistance: number;
  points: number;
}

@Component({
  selector: 'app-catch-fly',
  standalone: true,
  imports: [CommonModule, LineScoreComponent, GameBarComponent, UniformPickerComponent, VenuePickerComponent, GameResultComponent],
  templateUrl: './catch-fly.component.html',
  styleUrls: ['../../shared/match.css', './catch-fly.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CatchFlyComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private animationId = 0;
  private isBrowser: boolean;
  readonly match = inject(MatchSession,{optional:true});
  readonly settings = inject(GameSettings);
  private readonly park = new ParkImages(() => this.refreshPark(), this.match?.images);
  private resizeHandler?: () => void;
  private resizeObserver?: ResizeObserver;
  paused = signal(false);
  readonly sound = this.settings.sound;
  private activePointer: number | null = null;
  private resultClock = 0;
  private routeLength = 0;
  private meetTime = 0;
  private nextTrail = 0;
  private reduced = false;
  private hitSound?: HTMLAudioElement;
  private get uniform() { return this.settings.uniform(); }
  private fielderAtlas?: HTMLImageElement;


  private seoService = inject(SEOService);
  private gameScoreService = inject(GameScoreService);

  // ====================================================================
  // ゲーム状態
  // ====================================================================
  gameState = signal<GameState>('ready');
  score = signal(0);
  combo = signal(0);
  maxCombo = signal(0);
  catchCount = signal(0);
  missCount = signal(0);
  /** 何打球目か */
  ballNumber = signal(0);
  readonly totalBalls = 12;
  readonly playSlots = Array.from({length:this.totalBalls},(_,i) => i);
  readonly gapMetres = signal(0);
  readonly ballHeight = signal(0);
  readonly cue = signal<ReturnType<typeof fieldingCue> | 'jumping' | 'diving'>('aim');
  readonly cueText = computed(() => ({
    aim:'黄色い輪をタップ', running:'捕球位置へ移動中', set:'捕球位置で待機', catch:'グラブで捕球', stretch:'最後まで追おう',
    jump:'ジャンプのチャンス', dive:'ダイビングのチャンス', jumping:'ジャンプ中', diving:'ダイビング中',
  })[this.cue()]);
  private landingVelocity = {x:0,z:0};

  plays = signal<PlayRecord[]>([]);
  resultText = signal('');
  resultSub = signal('');
  resultColor = signal('#ffffff');
  showResult = signal(false);

  /** 現在の打球情報（HUD表示用） */
  currentBattedLabel = signal('');
  currentExitVelocity = signal(0);
  currentHangTime = signal(0);
  currentDistance = signal(0);
  private currentLaunchAngle = 0;

  /** 風（実際の外野守備で最も判断を狂わせる要素） */
  windSpeed = signal(0);
  windDirDeg = signal(0);

  // ゲームオーバー
  nickname = '';
  savedRank = signal(0);
  scoreSaved = signal(false);
  rankingSaving = signal(false);
  private rankingRunId?: string;
  highScore = signal(0);
  nicknameError = signal<string | null>(null);

  // ====================================================================
  // ワールド（x=左右[m] / z=本塁からの距離[m] / y=高さ[m]）
  // ====================================================================
  /** 野手の位置 */
  private fx = 0;
  private fz = 84;
  private bodyYaw = Math.PI;
  private fvx = 0;
  private fvz = 0;
  private runDistance = 0;

  /** ジャンプ */
  private jumpT = -1;
  private readonly JUMP_DURATION = CATCH.jumpTime;
  /** ダイビング */
  private diveT = -1;
  private diveDirX = 0;
  private diveDirZ = 0;
  private readonly DIVE_DURATION = CATCH.diveTime;

  /** 走る目標（タップ操作時） */
  private targetX: number | null = null;
  private targetZ: number | null = null;

  // 入力
  private keys = new Set<string>();

  // ボール
  private ballPath: { d: number; h: number; t: number }[] = [];
  private ballSpray = 0;
  private ballHangTime = 0;
  private flightT = 0;
  private ballX = 0;
  private ballY = 0;
  private ballZ = 0;
  private ballTrail: { x: number; y: number; z: number }[] = [];
  private windAx = 0;
  private windAz = 0;
  /** グラブの高さでの捕球位置 */
  private landingX = 0;
  private landingZ = 0;
  private resolved = false;

  // 演出
  private particles: Particle[] = [];
  private lastFrameMs = 0;
  private timeScale = 1;
  private slowMotionT = 0;
  private screenShakeX = 0;
  private screenShakeY = 0;
  private screenShakeIntensity = 0;

  // サウンド
  private catchSound?: HTMLAudioElement;
  private missSound?: HTMLAudioElement;
  private bgm?: HTMLAudioElement;

  // ====================================================================
  // カメラ（野手の後方から。実際の外野守備の見え方に近い視点）
  // ====================================================================
  private canvasWidth = 0;
  private canvasHeight = 0;

  private camX = 0;
  private camZ = 97;
  private readonly CAM_BEHIND = 12;
  private readonly CAM_HEIGHT = 7.0;
  private focal = 0;
  private horizonY = 0;
  /** カメラの基準の地平線位置（チルトなしの状態） */
  private baseHorizonY = 0;
  /** 基準の焦点距離（高く上がった打球では引いて全体を映す） */
  private baseFocal = 0;

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  // ====================================================================
  // ライフサイクル
  // ====================================================================
  ngOnInit(): void {
    if (!this.match) this.seoService.updateSEO({
      title: '守備キャッチ | 八戸西高校 野球部OB会',
      description: '打球の落下点を読んで走れ！奥行きのある外野守備でジャンピングキャッチ・ダイビングキャッチを決めろ。',
      keywords: '野球ゲーム,守備,外野,キャッチ,落下点,ミニゲーム',
      url: 'https://hachinohenishibaseball.com/game/catch'
    });
    this.highScore.set(this.gameScoreService.getHighScore('catch'));
    if (this.isBrowser) this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;

    this.ctx = canvas.getContext('2d')!;
    this.resizeCanvas();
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
  }

  ngOnDestroy(): void {
    releaseStage(this.ctx);
    this.park.destroy();
    if (this.animationId) cancelAnimationFrame(this.animationId);
    if (this.isBrowser && this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    this.resizeObserver?.disconnect();
    if (this.fielderAtlas) this.fielderAtlas.onload = null;

    this.stopBgm();
    [this.hitSound, this.catchSound, this.missSound].forEach(sound => sound?.pause());
  }

  @HostListener('window:blur')
  onBlur(): void {
    // Mobile browsers can briefly lose focus during a touch gesture.
    this.keys.clear();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.hidden) this.pauseGame();
  }

  private pauseGame(): void {
    // Preserve the chosen run destination. A held key or finger cannot be
    // assumed to remain down when returning from another app.
    this.keys.clear();
    this.activePointer = null;
    if (this.gameState() === 'flight' || this.gameState() === 'result') {
      this.paused.set(true);
      if (this.animationId) cancelAnimationFrame(this.animationId);
      this.bgm?.pause();
      [this.catchSound,this.hitSound,this.missSound].forEach(s => s?.pause());
    }
  }

  private resetInput(): void {
    this.keys.clear();
    this.activePointer = null;
    this.targetX = this.targetZ = null;
  }

  togglePause(): void {
    if (this.paused()) {
      this.paused.set(false);
      this.lastFrameMs = performance.now();
      this.canvasRef.nativeElement.focus({ preventScroll: true });
      this.playBgm();
      this.startLoop();
    } else this.pauseGame();
  }

  toggleSound(): void {
    this.settings.toggleSound();
    if (!this.sound()) {
      this.bgm?.pause();
      [this.catchSound, this.hitSound, this.missSound].forEach(s => s?.pause());
    } else if ((this.gameState() === 'flight' || this.gameState() === 'result') && !this.paused()) {
      this.playBgm();
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (!['flight', 'result'].includes(this.gameState()) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape' && !event.repeat) { this.togglePause(); return; }
    if (this.gameState() !== 'flight' || this.paused()) return;
    if (event.code === 'Space' && (event.target as HTMLElement)?.closest('button,a')) return;
    const k = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'].includes(k)) {
      this.keys.add(k);
      this.targetX = this.targetZ = null;
      event.preventDefault();
    } else if (event.code === 'Space') {
      if (!event.repeat) this.jump();
      event.preventDefault();
    } else if (k === 'shift' || k === 'x') {
      if (!event.repeat) this.dive();
      event.preventDefault();
    }
  }

  @HostListener('window:keyup', ['$event'])
  onKeyUp(event: KeyboardEvent): void {
    this.keys.delete(event.key.toLowerCase());
  }

  onCanvasPointer(event: PointerEvent): void {
    if (this.gameState() !== 'flight' || this.paused()) return;
    const canvas = this.canvasRef.nativeElement;
    if (event.type === 'pointerdown') {
      if (event.button !== 0 || this.activePointer !== null) return;
      this.activePointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({ preventScroll: true });
    }
    if (event.pointerId !== this.activePointer) return;
    const rect = canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) * this.canvasWidth / rect.width;
    const sy = (event.clientY - rect.top) * this.canvasHeight / rect.height;
    const ring = this.project(this.landingX, 0, this.landingZ);
    // A distant ring may be smaller than a fingertip. Snap only after it is visible.
    if (ring && this.flightT >= CATCH.reveal && Math.hypot(
      (sx - ring.x) / Math.max(23, 1.7 * ring.scale), (sy - ring.y) / Math.max(21, .8 * ring.scale)
    ) <= 1) {
      this.targetX = this.landingX; this.targetZ = this.landingZ;
    } else {
      const ground = this.screenToGround(sx, sy);
      if (!ground) return;
      const target = limitOutfield(ground.x, ground.z,undefined,this.settings.venue());
      this.targetX = target.x; this.targetZ = target.z;
    }
    this.keys.clear();
  }

  releasePointer(event: PointerEvent): void {
    if (event.pointerId === this.activePointer) this.activePointer = null;
  }

  jump(): void {
    if (this.gameState() !== 'flight' || this.paused()) return;
    if (this.jumpT >= 0 || this.diveT >= 0) return;
    this.canvasRef.nativeElement.focus({preventScroll:true});
    this.jumpT = 0;
  }

  dive(): void {
    if (this.gameState() !== 'flight' || this.paused()) return;
    if (this.diveT >= 0 || this.jumpT >= 0) return;
    this.canvasRef.nativeElement.focus({preventScroll:true});
    this.diveT = 0;
    // ダイブは現在の進行方向、止まっているならボールの方向へ
    const speed = Math.hypot(this.fvx, this.fvz);
    if (speed > 0.5) {
      this.diveDirX = this.fvx / speed;
      this.diveDirZ = this.fvz / speed;
    } else {
      let dx = this.landingX - this.fx;
      let dz = this.landingZ - this.fz;
      // At the landing marker face the approaching ball. A zero direction
      // would make both dot products zero for a dive anywhere on the field.
      if (Math.hypot(dx,dz)<.05) {
        dx=-Math.sin(this.ballSpray);
        dz=-Math.cos(this.ballSpray);
      }
      const d = Math.hypot(dx,dz);
      this.diveDirX = dx / d;
      this.diveDirZ = dz / d;
    }
    this.addDirtParticles();
  }

  // ====================================================================
  // ゲーム進行
  // ====================================================================
  startGame(): void {
    if (this.gameState() !== 'ready' && this.gameState() !== 'gameover') return;
    this.score.set(0);
    this.combo.set(0);
    this.maxCombo.set(0);
    this.catchCount.set(0);
    this.missCount.set(0);
    this.ballNumber.set(0);
    this.plays.set([]);
    this.savedRank.set(0);
    this.scoreSaved.set(false);
    this.rankingSaving.set(false);
    this.rankingRunId=undefined;
    this.nicknameError.set(null);
    this.particles = [];
    const start=this.match?.pending()?.shot.start;
    this.fx = start?.x ?? 0; this.fz = start?.z ?? 84; this.fvx = 0; this.fvz = 0;
    this.camX = 0; this.camZ = this.fz + this.CAM_BEHIND;
    this.paused.set(false);
    const canvas = this.canvasRef.nativeElement;
    if (canvas.getBoundingClientRect().top < 0 || canvas.getBoundingClientRect().bottom > window.innerHeight - 76) {
      canvas.closest('main')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    canvas.focus({ preventScroll: true });
    if (!this.hitSound) this.initSounds();
    this.playBgm();
    this.nextBall();
    this.lastFrameMs = performance.now();
    this.startLoop();
  }

  private nextBall(): void {
    this.ensureCanvasSize();

    if (this.ballNumber() >= this.totalBalls) {
      this.endGame();
      return;
    }
    this.ballNumber.update(v => v + 1);
    this.showResult.set(false);
    this.resolved = false;
    this.jumpT = this.diveT = -1;
    this.bodyYaw = Math.PI;
    this.ballTrail = [];
    this.particles = [];
    this.resetInput();
    this.nextTrail = this.flightT = this.runDistance = 0;
    this.fvx = this.fvz = this.slowMotionT = this.screenShakeX = this.screenShakeY = 0;
    this.timeScale = 1;

    const shot = this.match?.pending()?.shot ?? planFly(this.ballNumber(), this.fx, this.fz,Math.random,this.settings.venue());
    if(this.match) this.flightT=.205;
    this.windSpeed.set(Math.round(shot.wind * 10) / 10);
    this.windDirDeg.set(Math.round(shot.dir * 180 / Math.PI));
    this.windAx = shot.ax;
    this.windAz = shot.az;
    this.ballPath = shot.path;
    this.ballHangTime = shot.hangTime;
    this.ballSpray = shot.spray;
    this.meetTime = shot.meetTime;
    this.landingX = shot.meet.x;
    this.landingZ = shot.meet.z;
    this.routeLength = shot.gap;
    this.currentLaunchAngle = shot.angle;
    this.currentBattedLabel.set(shot.label);
    this.currentExitVelocity.set(Math.round(shot.ev));
    this.currentHangTime.set(Math.round(shot.hangTime * 10) / 10);
    this.currentDistance.set(Math.round(shot.distance));
    this.gameState.set('flight');
    this.setBallPosition(this.flightT);
    this.nextTrail=this.flightT;
    this.updateCamera(0);
    this.updateReadout();
    if(!this.match) this.playSound(this.hitSound);
  }

  private startLoop(): void {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    const loop = (now: number) => {
      if (this.paused() || this.gameState() === 'gameover') return;
      const raw = clamp((now - this.lastFrameMs) / 1000, 0, .1);
      this.lastFrameMs = now;
      this.updateEffects(raw);
      if (this.gameState() === 'flight') {
        // Advance runner and ball together. A single slow frame must not skip glove contact.
        for (let left = raw; left > 0 && !this.resolved; left -= CATCH.step) {
          const step = Math.min(left, CATCH.step);
          this.updateFielder(step);
          const dive = this.diveT >= 0;
          this.bodyYaw = facing(this.bodyYaw, dive ? this.diveDirX : this.fvx,
            dive ? this.diveDirZ : this.fvz, step);
          this.updateFlight(step);
        }
      } else {
        this.resultClock += raw;
        if (this.resultClock >= 1.6) {
          if(this.match) { this.match.next(); return; }
          this.nextBall();
          if (this.gameState() === 'gameover') return;
        }
      }
      if (!this.resolved) {
        this.updateCamera(raw);
        this.updateReadout();
      }
      this.updateParticles(raw * this.timeScale);
      this.drawGame();
      this.animationId = requestAnimationFrame(loop);
    };
    this.animationId = requestAnimationFrame(loop);
  }

  private updateReadout() {
    const gap = Math.hypot(this.landingX-this.fx,this.landingZ-this.fz);
    const locked = this.targetX===this.landingX && this.targetZ===this.landingZ;
    this.gapMetres.set(Math.round(gap*10)/10);
    this.ballHeight.set(Math.round(Math.max(0,this.ballY)*10)/10);
    this.cue.set(this.jumpT>=0 ? 'jumping' : this.diveT>=0 ? 'diving' :
      fieldingCue(this.meetTime-this.flightT,gap,locked));
  }

  private updateFlight(dt: number): void {
    this.flightT = Math.min(this.flightT + dt, this.ballHangTime);
    this.setBallPosition(this.flightT);
    if (this.flightT >= this.nextTrail) {
      this.ballTrail.push({ x: this.ballX, y: this.ballY, z: this.ballZ });
      if (this.ballTrail.length > 14) this.ballTrail.shift();
      this.nextTrail += 1 / 36;
    }
    const kind = this.checkCatch();
    if (!kind && this.flightT < this.ballHangTime) return;
    this.updateReadout();
    this.resolved = true;
    this.resultClock = 0;
    this.gameState.set('result');
    this.resetInput();
    if (kind) this.onCatch(kind);
    else this.onMiss();
    if(this.match) {
      const play=this.match.fieldResult(!!kind,this.flightT);
      const runs=play.scored ? '　'+play.scored+'失点' : '';
      this.resultSub.set(play.label+ runs +'　'+Math.round(this.runDistance)+'m走行');
    }
  }

  /** 経過時間 t の打球位置を求める（飛距離方向 + 風による流れ） */
  private setBallPosition(t: number): void {
    const pt = samplePath(this.ballPath, t);
    const rad = this.ballSpray;
    this.ballX = pt.d * Math.sin(rad) + 0.5 * this.windAx * t * t;
    this.ballZ = pt.d * Math.cos(rad) + 0.5 * this.windAz * t * t;
    this.ballY = pt.h;
  }

  private checkCatch(): CatchKind {
    if (this.flightT < this.ballHangTime * .5 || this.ballY <= 0) return null;
    const dist = Math.hypot(this.ballX - this.fx, this.ballZ - this.fz);
    const moving = Math.hypot(this.fvx, this.fvz) > 2.5;

    // ダイビング中: 低い打球を横っ飛びで捕る
    if (this.diveT >= 0) {
      const forward = (this.ballX - this.fx) * this.diveDirX + (this.ballZ - this.fz) * this.diveDirZ;
      const lateral = Math.abs((this.ballX - this.fx) * this.diveDirZ - (this.ballZ - this.fz) * this.diveDirX);
      if (this.diveT > .075 && this.diveT < this.DIVE_DURATION * .72 && this.ballY < 1.55 &&
          dist < 2.64 && forward >= -.5 && forward <= 2.35 && lateral <= 1.2) return 'diving';
      return null; // 着地・起き上がり中に通常捕球へ化けない
    }

    // ジャンプ中: 高い打球に届く
    if (this.jumpT >= 0 && this.jumpT < this.JUMP_DURATION) {
      const jumpHeight = this.jumpOffset();
      const reachTop = 2.35 + jumpHeight;
      if (this.ballY >= 1.8 && this.ballY <= reachTop && dist < 2.1) {
        // フェンス際のジャンピングキャッチ
        if (Math.hypot(this.ballX, this.ballZ) > fenceDistanceAt(this.ballSpray * 180 / Math.PI,this.settings.venue()) - 6) return 'fence';
        return 'jumping';
      }
      return null;
    }

    // 通常捕球: グラブの届く高さ 0.3〜2.35m
    if (this.ballY >= 0.2 && this.ballY <= 2.35 && dist < 1.8) {
      return moving ? 'running' : 'normal';
    }
    return null;
  }

  private onCatch(kind: CatchKind): void {
    this.catchCount.update(v => v + 1);
    this.combo.update(c => c + 1);
    if (this.combo() > this.maxCombo()) this.maxCombo.set(this.combo());
    this.playSound(this.catchSound);

    // 得点: 走った距離と捕球の難易度で決まる
    const base = 120;
    const runBonus = Math.round(Math.min(this.runDistance, this.routeLength) * 9);
    const kindBonus = kind === 'diving' ? 320
      : kind === 'fence' ? 400
        : kind === 'jumping' ? 200
          : kind === 'running' ? 80 : 0;
    const comboMult = 1 + Math.min(1.0, (this.combo() - 1) * 0.12);
    const points = Math.round((base + runBonus + kindBonus) * comboMult);
    this.score.update(s => s + points);

    const labels: Record<NonNullable<CatchKind>, string> = {
      normal: 'キャッチ',
      running: 'ランニングキャッチ',
      jumping: 'ジャンピングキャッチ',
      diving: 'ダイビングキャッチ',
      fence: 'フェンス際の好捕',
    };
    const label = labels[kind!];

    this.plays.update(p => [...p, {
      caught: true,
      kind,
      battedType: classifyBattedBall(this.currentLaunchAngle),
      distance: this.currentDistance(),
      hangTime: this.currentHangTime(),
      runDistance: Math.round(this.runDistance),
      points,
    }]);

    // 好捕はスローモーション演出
    if (kind === 'diving' || kind === 'fence' || kind === 'jumping') {
      this.timeScale = 0.35;
      this.slowMotionT = 0.9;
      this.screenShakeIntensity = 5;
    }

    this.addCatchParticles();
    this.showJudge(label, `+${points}点　${Math.round(this.runDistance)}m走行　${this.combo()}連続`, '#b1ffbd');
  }

  private onMiss(): void {
    const last = this.ballPath.at(-1)!;
    const speed = (last.d - samplePath(this.ballPath,last.t-.08).d)/.08;
    this.landingVelocity = {
      x: Math.sin(this.ballSpray)*speed + this.windAx*last.t,
      z: Math.cos(this.ballSpray)*speed + this.windAz*last.t,
    };
    this.missCount.update(v => v + 1);
    this.combo.set(0);
    this.playSound(this.missSound);
    this.screenShakeIntensity = 6;

    this.plays.update(p => [...p, {
      caught: false,
      kind: null,
      battedType: classifyBattedBall(this.currentLaunchAngle),
      distance: this.currentDistance(),
      hangTime: this.currentHangTime(),
      runDistance: Math.round(this.runDistance),
      points: 0,
    }]);

    this.addDirtParticles(this.ballX, this.ballZ);
    const miss = Math.hypot(this.landingX - this.fx, this.landingZ - this.fz);
    const cue = this.diveT >= 0 ? '球が低くなってから飛び込もう'
      : this.jumpT >= 0 ? '輪の中で待てば自動で捕球'
      : miss > 1.8 ? `捕球位置まであと${Math.ceil(miss)}m。早めに輪をタップ`
      : 'あと一歩。次は少し早く走り出そう';
    this.showJudge('捕球ならず', cue, '#ffbc99');
  }

  private showJudge(text: string, sub: string, color: string): void {
    this.resultText.set(text);
    this.resultSub.set(sub);
    this.resultColor.set(color);
    this.showResult.set(true);
  }

  private endGame(): void {
    this.showResult.set(false);
    this.gameState.set('gameover');
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.stopBgm();
  }

  async saveScore(): Promise<void> {
    if (this.gameState() !== 'gameover' || this.scoreSaved() || this.rankingSaving()) return;
    const trimmed = (this.nickname ?? '').trim();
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
    const result=await this.gameScoreService.publishScore('catch',sanitized,this.score(),runId);
    if(this.rankingRunId!==runId) return;
    this.rankingSaving.set(false);
    this.highScore.set(this.gameScoreService.getHighScore('catch'));
    if (result.scope === 'shared') {
      this.savedRank.set(result.rank);
      this.scoreSaved.set(true);
    } else {
      this.nicknameError.set(result.error ?? 'サーバーに保存できませんでした。');
    }
  }

  // ====================================================================
  // 野手の移動
  // ====================================================================
  private updateFielder(dt: number): void {
    if (dt <= 0) return;

    // ダイビング中は操作できない（実際のダイビングと同じ）
    if (this.diveT >= 0) {
      this.diveT += dt;
      const p = this.diveT / this.DIVE_DURATION;
      if (p < 0.55) {
        const lunge = 6.0 * (1 - p / 0.55);
        const next = limitOutfield(this.fx + this.diveDirX * lunge * dt, this.fz + this.diveDirZ * lunge * dt,undefined,this.settings.venue());
        this.runDistance += Math.hypot(next.x - this.fx, next.z - this.fz);
        this.fx = next.x; this.fz = next.z;
      }
      if (this.diveT >= this.DIVE_DURATION) this.diveT = -1;
      this.fvx = this.fvz = 0;
      return;
    }

    if (this.jumpT >= 0) {
      this.jumpT += dt;
      if (this.jumpT >= this.JUMP_DURATION) this.jumpT = -1;
    }

    // 入力方向
    let ix = 0, iz = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) ix -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) ix += 1;
    // Camera faces home plate. Up moves away from the camera, toward smaller Z.
    if (this.keys.has('arrowup') || this.keys.has('w')) iz -= 1;
    if (this.keys.has('arrowdown') || this.keys.has('s')) iz += 1;
    const auto = this.targetX !== null && this.targetZ !== null;
    if (this.targetX !== null && this.targetZ !== null) {
      ix = this.targetX - this.fx; iz = this.targetZ - this.fz;
      if (Math.hypot(ix, iz) < .06 && Math.hypot(this.fvx, this.fvz) < 2) {
        this.fx = this.targetX; this.fz = this.targetZ;
        this.targetX = this.targetZ = null;
        this.fvx = this.fvz = 0;
        return;
      }
    }
    const velocity = runVelocity(ix, iz, this.fvx, this.fvz, dt, auto);
    const next = limitOutfield(this.fx + velocity.x * dt, this.fz + velocity.z * dt,undefined,this.settings.venue());
    this.runDistance += Math.hypot(next.x - this.fx, next.z - this.fz);
    this.fvx = (next.x - this.fx) / dt; this.fvz = (next.z - this.fz) / dt;
    this.fx = next.x; this.fz = next.z;
  }

  /** ジャンプの高さ（放物線） */
  private jumpOffset(): number {
    if (this.jumpT < 0) return 0;
    const p = this.jumpT / this.JUMP_DURATION;
    // 最高到達点 約0.75m（実際のジャンプと同程度）
    return Math.max(0, 4 * 0.75 * p * (1 - p));
  }

  private updateCamera(dt: number): void {
    const w = this.canvasWidth, h = this.canvasHeight;
    const k = dt ? 1 - Math.exp(-dt * 6) : 1;
    // Depth-weighted midpoint keeps both subjects visible even on a deep fly.
    this.camZ = Math.max(this.fz, this.landingZ) + this.CAM_BEHIND;
    const df = this.camZ - this.fz, dm = this.camZ - this.landingZ;
    const db = this.camZ - this.ballZ;
    const mid = (this.fx * dm + this.landingX * df) / (df + dm);
    this.camX += (mid - this.camX) * k;
    const vertical = Math.max(0, (this.ballY - this.CAM_HEIGHT) / db);
    const floor = this.CAM_HEIGHT / Math.min(df, dm);
    const side = Math.max(.001, Math.abs(this.fx - this.camX) / df,
      Math.abs(this.landingX - this.camX) / dm, Math.abs(this.ballX - this.camX) / db);
    const top = Math.max(h * .145, 45);
    const bottom = h * .91;
    const allowed = Math.min(this.baseFocal, (bottom - top) / (vertical + floor), w * .399 / side);
    this.focal = Math.min(allowed, this.focal + (allowed - this.focal) * k);
    const minHorizon = top + vertical * this.focal;
    this.horizonY = clamp(this.horizonY + (this.baseHorizonY - this.horizonY) * k,
      minHorizon, bottom - floor * this.focal);
  }

  private setupCamera(): void {
    this.baseFocal = Math.min(this.canvasHeight * 1.025, this.canvasWidth * .89);
    this.focal = this.baseFocal;
    this.baseHorizonY = this.canvasHeight * .285;
    this.horizonY = this.baseHorizonY;
  }

  private project(x: number, y: number, z: number): { x: number; y: number; scale: number } | null {
    const depth = this.camZ - z;
    if (depth < 1.2) return null;
    const scale = this.focal / depth;
    return {
      x: this.canvasWidth / 2 + (x - this.camX) * scale,
      y: this.horizonY - (y - this.CAM_HEIGHT) * scale,
      scale,
    };
  }

  /** 画面上の点を地面（y=0）のワールド座標に戻す */
  private screenToGround(sx: number, sy: number): { x: number; z: number } | null {
    // sy = horizon + CAM_HEIGHT * scale  →  scale = (sy - horizon) / CAM_HEIGHT
    const scale = (sy - this.horizonY) / this.CAM_HEIGHT;
    if (scale <= 0.5) return null; // 地平線より上はタップ不可
    const depth = this.focal / scale;
    const z = this.camZ - depth;
    const x = this.camX + (sx - this.canvasWidth / 2) / scale;
    return { x, z };
  }

  // ====================================================================
  // 描画
  // ====================================================================
  private drawGame(): void {
    if (!this.ctx || this.canvasWidth <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    const caught = this.resolved && this.plays().at(-1)?.caught;
    if (!this.reduced && caught) {
      // Push in around the player as the glove closes, keeping the feet in frame.
      const foot = this.project(this.fx,0,this.fz);
      if (foot) {
        const f = clamp(this.resultClock/.65,0,1);
        const zoom = 1 + .26*f*f*(3-2*f);
        ctx.translate(foot.x*(1-zoom),foot.y*(1-zoom));
        ctx.scale(zoom,zoom);
      }
    }
    ctx.translate(this.screenShakeX, this.screenShakeY);
    const rendered=this.drawOutfield(false);
    if (!rendered) this.drawField();
    this.drawLandingMarker();
    this.drawBallShadow();
    if (!rendered) this.drawFielder();
    if (!this.reduced && !this.resolved) this.drawBallTrail();
    if (!rendered) this.drawBall();
    this.drawParticles();
    ctx.restore();
    this.drawHud();
  }

  refreshUniform(): void {
    if (this.fielderAtlas) this.fielderAtlas.onload = null;
    this.fielderAtlas = undefined;
    this.refreshPark();
  }

  refreshPark(): void {
    if (this.gameState() === 'ready') this.drawReadyScreen();
    else if (this.paused()) this.drawGame();
  }

  private drawOutfield(ready:boolean): boolean {
    const w=this.canvasWidth,h=this.canvasHeight;
    return renderStage(this.ctx,w,h,this.park,this.settings.venue(),()=>{
      const caught=!ready && this.resolved && !!this.plays().at(-1)?.caught;
      const slow=caught && !this.reduced && (this.jumpT>=0 || this.diveT>=0);
      const since=!ready && this.resolved ? this.resultClock-(slow?.65*Math.min(.9,this.resultClock):0) : null;
      const elapsed=since??0;
      const v=this.landingVelocity;
      const flight=since!==null&&!caught ? looseBall(this.ballX,this.ballZ,v.x,v.z,elapsed,this.settings.venue())
        : {x:this.ballX,y:this.ballY,z:this.ballZ};
      return outfieldStage(w,h,{
        x:this.camX,y:this.CAM_HEIGHT,z:this.camZ,focal:this.focal,horizon:this.horizonY,
      },{
        x:-this.fx,z:this.fz,yaw:this.bodyYaw,distance:this.runDistance,
        run:clamp(Math.hypot(this.fvx,this.fvz)/CATCH.speed,0,1),
        jump:this.jumpT<0?-1:(this.jumpT+elapsed)/this.JUMP_DURATION,
        dive:this.diveT<0?-1:(this.diveT+elapsed)/this.DIVE_DURATION,
        time:this.flightT,toCatch:this.meetTime-this.flightT,
        ball:[-flight.x,flight.y,flight.z],since,caught,ready,
      },this.uniform,this.reduced);
    });
  }

  private drawField(): void {
    if (!this.fielderAtlas) {
      const atlas = new Image();
      this.fielderAtlas = atlas;
      atlas.decoding = 'async';
      atlas.onload = () => {
        if (this.gameState() === 'ready') this.drawReadyScreen();
      };
      atlas.src = FIELDER_ATLAS[this.uniform];
    }
    const venue = this.settings.venue();
    paintPark(this.ctx, this.canvasWidth, this.canvasHeight, this.camX, this.camZ, this.project.bind(this),
      this.fielderAtlas, this.park.view(venue,'infield'), this.uniform, venue);
  }

  private drawLandingMarker(): void {
    if (this.gameState() !== 'flight' || this.flightT < CATCH.reveal) return;
    const ctx = this.ctx;
    const p = this.project(this.landingX, 0, this.landingZ);
    const f = this.project(this.fx, 0, this.fz);
    if (!p || !f) return;
    const gap = Math.hypot(this.landingX - this.fx, this.landingZ - this.fz);
    const locked = gap < 1.3 || (this.targetX === this.landingX && this.targetZ === this.landingZ);
    const color = locked ? '#b6fff6' : '#ffdf58';
    const r = clamp(1.65 * p.scale, 21, this.canvasWidth * .093);
    ctx.save();
    if (gap > 1.6) {
      ctx.strokeStyle = color; ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]); ctx.lineDashOffset = this.reduced ? 0 : -this.flightT * 30;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, .43 * r, 0, 0, Math.PI * 2);
    ctx.fillStyle = color + '40'; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = '#14392888'; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.stroke();
    const leave = clamp((this.meetTime-this.flightT)/1.4,0,1);
    if (!this.reduced && leave < 1) {
      const outer = r*(1+leave*.78);
      ctx.beginPath(); ctx.ellipse(p.x,p.y,outer,.43*outer,0,0,Math.PI*2);
      ctx.strokeStyle = '#ecffffdc'; ctx.lineWidth = 2; ctx.stroke();
    }
    if (gap > 1.4) {
      ctx.translate(p.x, p.y - r * .5 - (this.reduced ? 0 : 3 * Math.sin(this.flightT * 8)));
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-8, -10); ctx.lineTo(8, -10); ctx.lineTo(0, 0); ctx.fill();
      const label = !locked && this.ballNumber() === 1 ? 'タップ' : Math.ceil(gap) + ' m';
      ctx.fillStyle = '#102739'; ctx.beginPath(); ctx.roundRect(-26, -33, 52, 22, 5); ctx.fill();
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.font = '700 12px sans-serif';
      ctx.fillText(label, 0, -17);
    }
    ctx.restore();
  }

  /** ボールの影（高さを読むための最重要の手がかり） */
  private drawBallShadow(): void {
    if (this.gameState() !== 'flight') return;
    const p = this.project(this.ballX, 0, this.ballZ);
    if (!p) return;
    const ctx = this.ctx;
    // 高いほど影は薄く大きくなる
    const heightFactor = clamp(this.ballY / 25, 0, 1);
    const r = Math.max(2, 0.35 * p.scale * (1 + heightFactor * 1.6));
    ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - heightFactor * 0.6)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBallTrail(): void {
    const ctx = this.ctx;
    this.ballTrail.forEach((t, i) => {
      const p = this.project(t.x, t.y, t.z);
      if (!p) return;
      const alpha = (i / this.ballTrail.length) * 0.35;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, 0.0366 * p.scale * 2.5), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  private drawBall(): void {
    if (this.resolved && this.plays().at(-1)?.caught) return;
    const v = this.landingVelocity;
    const ball = this.resolved ? looseBall(this.ballX,this.ballZ,v.x,v.z,this.resultClock,this.settings.venue()) :
      {x:this.ballX,y:this.ballY,z:this.ballZ};
    const p = this.project(ball.x,ball.y,ball.z);
    if (this.resolved && p) {
      const ground = this.project(ball.x,0,ball.z);
      if (ground) {
        this.ctx.fillStyle='#04152a75';this.ctx.beginPath();
        this.ctx.ellipse(ground.x,ground.y,7,2.6,0,0,2*Math.PI);this.ctx.fill();
      }
    }
    if (!p) return;
    const ctx = this.ctx;
    // 遠くても見えるようにボールは実寸より大きめに描く
    const r = clamp(5.4 + p.scale * .13, 5.8, 12);

    const light = BALLPARK_LIGHT.fielding;
    stitchedBall(ctx,p.x,p.y,r,this.reduced ? 0 : this.flightT*11,light.ball,light.keyX,true);
  }

  private drawFielder(): void {
    const p = this.project(this.fx, 0, this.fz);
    if (!p) return;
    const ready = this.gameState() === 'ready';
    const size = ready ? this.canvasHeight * .42 :
      clamp(p.scale * 2.25, Math.max(49, .151 * this.canvasHeight), this.canvasHeight * .247);
    const reach = this.resolved && !this.plays().at(-1)?.caught ? 0 :
      clamp((this.flightT - this.meetTime + .38) * 3.7, 0, 1);
    if (this.fielderAtlas?.complete && this.fielderAtlas.naturalWidth === SHEET_WIDTH) {
      const caught = this.resolved && !!this.plays().at(-1)?.caught;
      // Integrate the replay speed on the presentation clock. Multiplying
      // the whole clock by the current rate would skip poses when slow-mo ends.
      const slow = caught && !this.reduced && (this.jumpT >= 0 || this.diveT >= 0);
      const elapsed = this.resultClock - (slow ? .65 * Math.min(.9, this.resultClock) : 0);
      paintFielderSprite(this.ctx, this.fielderAtlas, {
        x: p.x, y: p.y, height: size, vx: this.fvx, vz: this.fvz,
        distance: this.runDistance, jumpHeight: this.jumpOffset(),
        jumpPhase: this.jumpT / this.JUMP_DURATION, divePhase: this.diveT / this.DIVE_DURATION,
        diveLeft: this.diveDirX < 0, reach, ready,
        flightTime: this.flightT, elapsed: this.resolved ? elapsed : null, caught,
      });
      return;
    }
    const speed = Math.hypot(this.fvx, this.fvz) / CATCH.speed;
    const heading = this.diveT >= 0 ? (this.diveDirX < 0 ? -1 : 1) : this.fvx / CATCH.speed;
    paintPlayer(this.ctx, p.x, p.y, size, speed, this.runDistance, heading,
      this.jumpOffset(), this.diveT / this.DIVE_DURATION, reach, clamp(this.ballX - this.fx, -1, 1), this.uniform);
  }

  private drawHud(): void {
    if (this.gameState() !== 'flight') return;
    const ctx = this.ctx, scale = clamp(this.canvasWidth / 400,.89,1.42);
    const w = this.canvasWidth/scale;
    const t = Math.max(0, this.meetTime - this.flightT);
    ctx.save();
    ctx.scale(scale,scale);
    ctx.fillStyle = '#071b32db'; ctx.fillRect(0, 0, w, 36);
    ctx.fillStyle = '#ffcf72'; ctx.fillRect(0, 34, w * t / this.meetTime, 2);
    ctx.font = '700 12px sans-serif'; ctx.textBaseline = 'middle';
    const angle = this.windDirDeg() * Math.PI / 180;
    ctx.save(); ctx.translate(18, 17); ctx.rotate(angle);
    ctx.strokeStyle = '#94ddfc'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(7, 0); ctx.lineTo(1, 5);
    ctx.moveTo(7, 0); ctx.lineTo(1, -5); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#e0f6fc'; ctx.fillText(this.windSpeed().toFixed(1) + ' m/s', 33, 17);
    ctx.textAlign = 'center'; ctx.fillStyle = t < .7 ? '#ffd47a' : '#fff';
    ctx.font = 'bold 16px sans-serif'; ctx.fillText(t.toFixed(1) + ' 秒', w * .46, 17);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2fbff'; ctx.font = '700 12px sans-serif';
    ctx.fillText(this.currentBattedLabel() + '  ' + this.currentExitVelocity() + ' km/h', w - 10, 17, w * .42);
    ctx.restore();
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    this.particles.forEach(p => {
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  private drawReadyScreen(): void {
    if (!this.ctx || this.canvasWidth <= 0) return;
    this.setupCamera();
    this.camX = 0;
    this.camZ = this.fz + this.CAM_BEHIND;
    if(!this.drawOutfield(true)){
      this.drawField();
      this.drawFielder();
    }
  }

  // ====================================================================
  // 演出
  // ====================================================================
  private updateEffects(dt: number): void {
    if (this.slowMotionT > 0) {
      this.slowMotionT -= dt;
      if (this.slowMotionT <= 0) this.timeScale = 1;
    }
    if (!this.reduced && this.screenShakeIntensity > 0.1) {
      this.screenShakeX = (Math.random() - 0.5) * this.screenShakeIntensity;
      this.screenShakeY = (Math.random() - 0.5) * this.screenShakeIntensity;
      this.screenShakeIntensity *= this.reduced ? 0 : Math.pow(.9, dt * 60);
    } else {
      this.screenShakeX = this.screenShakeY = this.screenShakeIntensity = 0;
    }
  }

  private updateParticles(dt: number): void {
    const step = dt * 60;
    this.particles = this.particles.filter(p => {
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += 0.25 * step;
      p.life -= step;
      return p.life > 0;
    });
  }

  private addCatchParticles(): void {
    const p = this.project(this.ballX, this.ballY, this.ballZ);
    if (!p) return;
    const colors = ['#ffd700', '#4ade80', '#ffffff', '#7dd3fc'];
    for (let i = 0; i < 22; i++) {
      const angle = (Math.PI * 2 * i) / 22;
      const speed = 2 + Math.random() * 4;
      this.particles.push({
        x: p.x, y: p.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1,
        life: 24 + Math.random() * 14, maxLife: 38,
        color: colors[i % colors.length], size: 1.5 + Math.random() * 2.5,
      });
    }
  }

  private addDirtParticles(x = this.fx, z = this.fz): void {
    const p = this.project(x, 0, z);
    if (!p) return;
    for (let i = 0; i < 14; i++) {
      this.particles.push({
        x: p.x + (Math.random() - 0.5) * 30, y: p.y,
        vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3 - 1,
        life: 20, maxLife: 20,
        color: 'rgba(110,80,45,1)', size: 1.5 + Math.random() * 2.5,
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
    if (this.canvasHeight <= 0) this.canvasHeight = 550;
    this.setupCamera();
  }

  private resizeCanvas(): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const container = canvas.parentElement;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvasWidth===width && this.canvasHeight===height &&
        canvas.width===Math.trunc(width*dpr) && canvas.height===Math.trunc(height*dpr)) return;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    this.canvasWidth = width;
    this.canvasHeight = height;
    this.setupCamera();

    const state = this.gameState();
    if (state === 'ready') this.drawReadyScreen();
    else { this.updateCamera(0); this.drawGame(); }
  }

  // ====================================================================
  // サウンド
  // ====================================================================
  private initSounds(): void {
    const make = (src: string, volume: number) => {
      try {
        const a = new Audio(src);
        a.volume = volume;
        a.addEventListener('error', () => { /* 音源が無い場合は無音 */ });
        return a;
      } catch { return undefined; }
    };
    this.hitSound = make('assets/sounds/hit.mp3', .65);
    this.catchSound = make('assets/sounds/catch.mp3', 0.7);
    this.missSound = make('assets/sounds/miss.mp3', 0.6);
    try {
      this.bgm = new Audio('assets/sounds/background-music.mp3');
      this.bgm.loop = true;
      this.bgm.volume = 0.18;
      this.bgm.addEventListener('error', () => { this.bgm = undefined; });
    } catch { this.bgm = undefined; }
  }

  private playSound(sound?: HTMLAudioElement): void {
    if (!this.isBrowser || !this.sound() || !sound) return;
    try {
      sound.currentTime = 0;
      sound.play()?.catch(() => { /* noop */ });
    } catch { /* noop */ }
  }

  private playBgm(): void {
    if (!this.isBrowser || !this.sound() || !this.bgm) return;
    try { this.bgm.play()?.catch(() => { /* noop */ }); } catch { /* noop */ }
  }

  private stopBgm(): void {
    if (!this.bgm) return;
    this.bgm.pause();
    this.bgm.currentTime = 0;
  }

  // ====================================================================
  // テンプレート用
  // ====================================================================
  catchRate = computed(() => {
    const total = this.plays().length;
    if (total === 0) return 0;
    return Math.round((this.catchCount() / total) * 100);
  });

  totalRunDistance = computed(() => this.plays().reduce((sum, p) => sum + p.runDistance, 0));

  spectacularCatches = computed(() =>
    this.plays().filter(p => p.caught && (p.kind === 'diving' || p.kind === 'jumping' || p.kind === 'fence')).length
  );

  playMark(play: PlayRecord): string {
    if (!play.caught) return '×';
    switch (play.kind) {
      case 'diving': return 'D';
      case 'jumping': return 'J';
      case 'fence': return 'F';
      case 'running': return 'R';
      default: return '○';
    }
  }

  playTitle(play: PlayRecord): string {
    const kindLabel = !play.caught ? '落球'
      : play.kind === 'diving' ? 'ダイビングキャッチ'
        : play.kind === 'fence' ? 'フェンス際の好捕'
          : play.kind === 'jumping' ? 'ジャンピングキャッチ'
            : play.kind === 'running' ? 'ランニングキャッチ' : 'キャッチ';
    return `${kindLabel} / 飛距離${play.distance}m / 滞空${play.hangTime}s / ${play.runDistance}m走行`;
  }

  battedLabel(type: BattedBallType): string {
    return BATTED_BALL_LABEL[type];
  }
}
