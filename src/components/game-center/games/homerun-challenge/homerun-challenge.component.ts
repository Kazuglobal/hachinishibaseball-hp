import { readUniformPreference } from '../../shared/uniform-preference';
import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { Component, ChangeDetectionStrategy, signal, computed, inject, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewInit, PLATFORM_ID, Inject, HostListener } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { GameScoreService } from '../../../../services/game-score.service';
import { SEOService } from '../../../../services/seo.service';
import { handSign, readHandedness, saveHandedness, type Hand } from '../../shared/handedness';
import { HandednessComponent } from '../../shared/handedness.component';
import { GameResultComponent } from '../../shared/game-result.component';
import {
  FIELD,
  PitchType,
  ZonePoint,
  breakOffsetAt,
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

import { BATTING, choosePitch, randomStream, flightClock, moundDeliveryDepth, FRONT_PLANT_PHASE, contactForBatter, pitchFlightX } from './batting';
import { PITCHER_HAND_BALL_RADIUS } from '../strike-pitching/pitch-model';
import { battingLoad, swingPhase } from '../../shared/player-motion';
import { drawBallpark, drawPitcher, drawBatter, drawFlight } from './ballpark';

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
}

@Component({
  selector: 'app-homerun-challenge',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, GameResultComponent, HandednessComponent],
  templateUrl: './homerun-challenge.component.html',
  styleUrl: './homerun-challenge.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HomerunChallengeComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  private ctx!: CanvasRenderingContext2D;
  private animationId = 0;
  private isBrowser: boolean;
  private resizeHandler?: () => void;
  private resizeObserver?: ResizeObserver;
  private jobs: { due: number; fn: () => void }[] = [];
  private pausedAt = 0;
  private pausedDuration = 0;
  private seed = 0;
  private pitchRandom = randomStream(0);
  private contactRandom = randomStream(0);
  private readonly uniform = readUniformPreference();
  readonly handedness = signal(readHandedness('homerun'));
  private bgLayer?: HTMLCanvasElement;
  private lightingSkyline?: HTMLImageElement;
  private lightingClay?: HTMLImageElement;
  private lightingDestroyed = false;

  private lastFrame = 0;
  private frameStep = 1;
  private manualAim = false;
  private flightTime = 0;
  private clearedFence = false;
  private reduceMotion = false;
  readonly paused = signal(false);
  readonly muted = signal(false);
  readonly tip = signal('');

  private seoService = inject(SEOService);
  private gameScoreService = inject(GameScoreService);

  // ====================================================================
  // ゲーム進行（実際の野球と同じ打席／カウント制）
  // ====================================================================
  gameState = signal<GameState>('ready');
  /** 何打席目か */
  atBat = signal(0);
  readonly totalAtBats = BATTING.appearances;
  balls = signal(0);
  strikes = signal(0);
  outs = signal(0);
  score = signal(0);
  atBatResults = signal<AtBatRecord[]>([]);
  pitchLog = signal<PitchRecord[]>([]);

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
  /** バットが振り始めてからミートポイントに到達するまでの時間（実際の打者と同じ約130ms） */
  private readonly BAT_LAG_MS = BATTING.swingLagMs;
  private swingStartMs = 0;
  private isSwinging = false;
  private swingResolved = false;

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
  private frameCount = 0;
  private screenShakeX = 0;
  private screenShakeY = 0;
  private screenShakeIntensity = 0;
  private impactFlashAlpha = 0;
  // サウンド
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
  private readonly CAM_BACK = 9.0;
  private readonly CAM_HEIGHT = 1.7;
  /** リリースポイント: 投手板の1.4m前、高さ1.85m、三塁側に0.35m（右投手） */
  private readonly RELEASE = { x: -0.35, y: 1.85, z: FIELD.MOUND_TO_PLATE - 1.4 };
  /** 打者の立ち位置（右打者は三塁側＝カメラから見て左） */
  private readonly BATTER_X = -0.85;

  private focal = 0;
  private horizonY = 0;

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  // ====================================================================
  // ライフサイクル
  // ====================================================================
  ngOnInit(): void {
    this.seoService.updateSEO({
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

    this.ctx = canvas.getContext('2d')!;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resizeCanvas();
    this.lightingSkyline = this.loadLightingImage('ballpark-skyline.webp');
    this.lightingClay = this.loadLightingImage('ballpark-clay.webp');

    this.resizeHandler = () => this.resizeCanvas();
    window.addEventListener('resize', this.resizeHandler);

    const container = canvas.parentElement;
    if (container && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(container);
    }
  }

  private loadLightingImage(file: string): HTMLImageElement {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (this.lightingDestroyed) return;
      this.bgLayer = undefined;
      this.drawGame();
    };
    img.src = `assets/images/game/${file}`;
    return img;
  }

  ngOnDestroy(): void {
    this.lightingDestroyed = true;
    if (this.lightingSkyline) this.lightingSkyline.onload = null;
    if (this.lightingClay) this.lightingClay.onload = null;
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
      this.pausedAt = performance.now();
      this.paused.set(true);
      this.stopAudio();
      cancelAnimationFrame(this.animationId);
    } else {
      this.pausedDuration += performance.now() - this.pausedAt;
      this.paused.set(false);
      this.playBgm();
      this.startLoop();
    }
  }

  private stopAudio() {
    [this.bgm, this.swingSound, this.hitSound, this.missSound, this.foulSound, this.homerunSound].forEach(a => a?.pause());
  }

  toggleSound() {
    this.muted.update(value => !value);
    if (this.muted()) this.stopAudio();
    else if (!this.paused() && !['ready','gameover'].includes(this.gameState())) this.playBgm();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.code === 'Escape' && !event.repeat) { this.togglePause(); return; }
    if (!this.canSwing() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLElement && event.target.closest('button:not(.swing),a,input')) return;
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

  private canSwing(): boolean {
    return !this.paused() && (this.gameState() === 'pitching' || this.gameState() === 'windup')
      && !this.isSwinging && !this.pitchDecided;
  }

  onCanvasPointer(event: PointerEvent): void {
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
    const amount = this.manualAim ? BATTING.tapAssist : BATTING.buttonAssist;
    if (this.now() >= this.pitchStartMs + BATTING.guideDelayMs) {
      this.meetX.update(v => v + (this.pitchLocation.x - v) * amount);
      this.meetY.update(v => v + (this.pitchLocation.y - v) * amount);
    }
    this.isSwinging = true;
    this.swingResolved = false;
    this.swingStartMs = this.now();
    this.playSound(this.swingSound);
    this.addSwingParticles();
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
    this.isSwinging=false;
    this.gameState.set('ready');
    if (this.isBrowser) requestAnimationFrame(()=>this.resizeCanvas());
  }

  startGame(repeat = false): void {
    if (this.gameState() !== 'ready' && this.gameState() !== 'gameover') return;

    this.clearTimeouts();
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
    this.nextAtBat();
  }

  private nextAtBat(): void {
    if (this.atBat() >= this.totalAtBats) {
      this.endGame();
      return;
    }
    this.atBat.update(v => v + 1);
    this.pitchRandom = randomStream(this.seed ^ Math.imul(this.atBat(), 1597334677));
    this.contactRandom = randomStream(this.seed ^ Math.imul(this.atBat(), 3266489909));
    this.balls.set(0);
    this.strikes.set(0);
    this.meetX.set(0);
    this.meetY.set(0);
    this.nextPitch();
  }

  private nextPitch(): void {
    this.ensureCanvasSize();

    this.showResultMessage.set(false);
    this.lastPlay.set(null);
    this.swingTiming.set(null);
    this.revealPitch.set(false);
    this.isSwinging = false;
    this.swingResolved = false;
    this.passedPlate = false;
    this.pitchDecided = false;
    this.pitchProgress = 0;
    this.particles = [];
    this.ballTrail = [];
    this.meetX.set(0);
    this.meetY.set(0);
    this.manualAim = false;
    this.flightTraj = null;
    this.flightDone = false;
    this.flightTime = 0;
    this.clearedFence = false;
    this.tip.set('');

    const selected = choosePitch(this.atBat(), this.balls(), this.strikes(), this.pitchRandom);
    this.pitch = selected.pitch;
    const x=selected.location.x;
    this.pitchLocation = this.handedness().pitcher === 'left' && x
      ? {...selected.location,x:-x} : selected.location;
    this.pitchSpeedKmh = selected.speedKmh;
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
    const loop = () => {
      if (this.paused()) return;
      const now = this.now();
      this.frameStep = clamp((now - this.lastFrame) * .06, 0, 3);
      this.lastFrame = now;
      this.frameCount += this.frameStep;
      const due = this.jobs.filter(job => job.due <= now);
      if (due.length) {
        this.jobs = this.jobs.filter(job => job.due > now);
        due.forEach(job => job.fn());
      }
      const state = this.gameState();
      if (state === 'gameover' || state === 'ready') { this.animationId = 0; return; }
      this.updateEffects();
      if (state === 'windup' || state === 'pitching') this.updatePitch();
      else if (state === 'flying') this.updateFlight();
      this.updateParticles();
      this.drawGame();
      this.animationId = requestAnimationFrame(loop);
    };
    loop();
  }

  private updatePitch(): void {
    const now = this.now();

    if (this.gameState() === 'windup') {
      if (now >= this.pitchStartMs) {
        this.gameState.set('pitching');
      } else {
        // ワインドアップ中でも早打ちできる（早すぎれば当然タイミングを外す）
        this.resolveSwingIfDue(now);
        return;
      }
    }

    this.pitchProgress = clamp((now - this.pitchStartMs) / this.pitchFlightMs, 0, 1.6);

    // 過去の時刻から軌跡を再構成。画面のリフレッシュレートで長さを変えない。
    this.ballTrail.length = 0;
    if (this.pitchProgress <= 1.15 && !this.pitchDecided) {
      for (let i = 1; i <= 10; i++) {
        const p = this.pitchProgress - i * 9 / this.pitchFlightMs;
        if (p <= 0) break;
        this.ballTrail.push({ ...this.ballScreenPos(p), alpha: 1 - i / 11 });
      }
    }

    this.resolveSwingIfDue(now);

    // 本塁通過後の見送り判定
    if (!this.passedPlate && this.pitchProgress >= 1 && !this.isSwinging && !this.pitchDecided) {
      this.passedPlate = true;
      this.onTakenPitch();
    }
  }

  /** バットがミートポイントに到達したタイミングで当たり判定を行う */
  private resolveSwingIfDue(now: number): void {
    if (!this.isSwinging || this.swingResolved || this.pitchDecided) return;

    const elapsed = now - this.swingStartMs;
    if (elapsed < this.BAT_LAG_MS) return;

    this.swingResolved = true;
    this.pitchDecided = true;
    const contactTimeMs = this.swingStartMs + this.BAT_LAG_MS;
    const plateTimeMs = this.pitchStartMs + this.pitchFlightMs;
    // ＋が振り遅れ、－が早すぎ
    const timingErrorMs = contactTimeMs - plateTimeMs;

    // ミートポイントとボールのズレ（cm換算）
    const zoneHalfWidthCm = (FIELD.ZONE_WIDTH / 2) * 100;
    const zoneHalfHeightCm = ((FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM) / 2) * 100;
    const horizontalMissCm = (this.meetX() - this.pitchLocation.x) * zoneHalfWidthCm;
    const verticalMissCm = (this.meetY() - this.pitchLocation.y) * zoneHalfHeightCm;

    // タッチ操作は指で狙う分だけ精度が落ちるため、モバイルは判定を少し甘くする
    const assist = this.isMobile ? 0.68 : 1;

    const contact = contactForBatter({
      timingErrorMs: timingErrorMs * assist,
      verticalMissCm: verticalMissCm * assist,
      horizontalMissCm: horizontalMissCm * assist,
      pitchSpeedKmh: this.pitchSpeedKmh,
      power: 1.025,
    }, this.handedness().batter, this.contactRandom);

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
    this.tip.set(contact.whiff && absTiming * assist < SWING_WINDOW_MS
      ? 'バットが' + (Math.abs(verticalMissCm) / 9 >= Math.abs(horizontalMissCm) / 22 ? vertical : horizontal)
      : absTiming < 15 ? 'タイミングぴったり' : timing);

    if (contact.whiff) {
      this.playSound(this.missSound);
      this.screenShakeIntensity = 3;
      this.addStrike('空振り');
      return;
    }

    const play = resolveBattedBall(contact, this.contactRandom);
    this.lastPlay.set(play);
    this.impactFlash(play.outcome);
    this.addContactParticles(play.outcome);

    if (play.outcome === 'foul') {
      this.playSound(this.foulSound);
      this.onFoul(play);
      return;
    }

    // インプレー: 打球の飛翔を描画
    this.playSound(this.hitSound);
    this.startFlight(play);
  }

  private logPitch(called: 'strike' | 'ball' | 'swing'): void {
    this.pitchLog.update(log => [
      ...log,
      { location: { ...this.pitchLocation }, pitch: this.pitch, speedKmh: this.pitchSpeedKmh, called },
    ]);
  }

  /** 見送った場合の球審の判定 */
  private onTakenPitch(): void {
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
      this.later(() => this.nextPitch(), 900);
    }
  }

  private onFoul(play: PlayResult): void {
    // 実際のルール通り、2ストライクからのファウルはカウントしない
    const full = this.strikes() === 2;
    if (!full) this.strikes.update(s => s + 1);
    this.showCall('ファウル', full ? 'カウントは変わりません' : '');
    this.later(() => this.nextPitch(), 1100);
  }

  private startFlight(play: PlayResult): void {
    this.flightTraj = play.trajectory;
    this.flightSpray = play.sprayAngleDeg;
    this.flightStartMs = this.now();
    this.flightDone = false;
    this.ballTrail = [];
    this.gameState.set('flying');
  }

  private updateFlight(): void {
    if (!this.flightTraj) { this.finishFlight(); return; }
    const {fraction, time} = flightClock(this.now() - this.flightStartMs, this.flightTraj);
    this.flightTime = time;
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
    const sub = play.battedType ? `${BATTED_BALL_LABEL[play.battedType]}・${play.hangTime}秒滞空` : '';
    this.finishAtBat(play.outcome, OUTCOME_LABEL[play.outcome], points[play.outcome] + bonus, sub);
  }

  private finishAtBat(outcome: PlayOutcome, label: string, points: number, sub = ''): void {
    const play = this.lastPlay();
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
    }]);

    if (outcome === 'out' || outcome === 'strikeout') {
      this.outs.update(o => o + 1);
    }

    this.gameState.set('result');

    this.later(() => {
      this.showResultMessage.set(false);
      this.nextAtBat();
    }, outcome === 'homerun' ? 2600 : 1900);
  }

  private showCall(text: string, sub: string): void {
    this.lastOutcomeLabel.set(text);
    this.lastOutcomeSub.set(sub);
    this.showResultMessage.set(true);
    this.later(() => this.showResultMessage.set(false), 800);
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
    // 画面比にかかわらずホームベースを画面の下から約9%に固定する。
    this.focal = this.canvasHeight * 0.36 * this.CAM_BACK;
    this.horizonY = this.canvasHeight * 0.30;
  }

  /** ワールド座標（x=左右, y=高さ, z=本塁からの距離）を画面座標へ */
  private project(x: number, y: number, z: number): { x: number; y: number; scale: number } {
    const depth = Math.max(0.35, z + this.CAM_BACK);
    const scale = this.focal / depth;
    return {
      x: this.canvasWidth / 2 + x * scale,
      y: this.horizonY - (y - this.CAM_HEIGHT) * scale,
      scale,
    };
  }

  /** ストライクゾーン正規化座標 → ワールド座標（本塁上） */
  private zoneToWorld(p: ZonePoint): { x: number; y: number } {
    return {
      x: p.x * (FIELD.ZONE_WIDTH / 2),
      y: (FIELD.ZONE_TOP + FIELD.ZONE_BOTTOM) / 2 + p.y * ((FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM) / 2),
    };
  }

  /** 画面座標 → ストライクゾーン正規化座標（タップ位置の解釈） */
  private screenToZone(sx: number, sy: number): ZonePoint {
    const scale = this.focal / this.CAM_BACK;
    const worldX = (sx - this.canvasWidth / 2) / scale;
    const worldY = this.CAM_HEIGHT - (sy - this.horizonY) / scale;
    const midHeight = (FIELD.ZONE_TOP + FIELD.ZONE_BOTTOM) / 2;
    return {
      x: worldX / (FIELD.ZONE_WIDTH / 2),
      y: (worldY - midHeight) / ((FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM) / 2),
    };
  }

  /** 投球の進行度から画面上のボール位置と半径を求める */
  private ballScreenPos(progress: number): { x: number; y: number; r: number; z: number } {
    const p = clamp(progress, 0, 1.4);
    const target = this.zoneToWorld(this.pitchLocation);
    const brk = breakOffsetAt(this.pitch, Math.min(1, p));

    // リリース点から本塁へ直線補間
    const z = this.RELEASE.z * (1 - p);
    const baseX = pitchFlightX(this.RELEASE.x,target.x,brk.x,p,this.handedness().pitcher);
    const baseY = this.RELEASE.y + (target.y - this.RELEASE.y) * p;

    // 重力による弧（始点と終点が決まった放物線は直線より上を通る）。
    // 到達時間0.44秒なら中間点で約24cm浮いて見える＝実際の「投球は落ちながら来る」見え方になる。
    const T = this.pitchFlightMs / 1000;
    const gravityArc = (9.81 / 2) * T * T * p * (1 - p);

    const proj = this.project(baseX, baseY + brk.y + gravityArc, Math.max(-1.5, z));
    // Flatten the hand-to-air transition. Keep the same trajectory and the
    // same size as the ball held in the pitcher's hand on the release frame.
    const gripR = PITCHER_HAND_BALL_RADIUS/100;
    const r = (gripR+(0.0366-gripR)*Math.min(1, p*4)) * proj.scale;
    return { x: proj.x, y: proj.y, r, z };
  }

  private drawGame(): void {
    if (!this.ctx || this.canvasWidth <= 0) return;
    const c = this.ctx, w = this.canvasWidth, h = this.canvasHeight;
    const state = this.gameState();
    const now = this.now();
    c.save();
    if (!this.reduceMotion) c.translate(this.screenShakeX, this.screenShakeY);
    const play = this.lastPlay();
    if (this.flightTraj && play && now - this.flightStartMs >= BATTING.presentationMs) {
      const pos = drawFlight(c,w,h,play,this.flightTime);
      if (!this.clearedFence && play.outcome === 'homerun' && pos.distance > fenceDistanceAt(this.flightSpray)) {
        this.clearedFence = true;
        this.playSound(this.homerunSound);
        if (!this.reduceMotion) for(let i=0;i<5;i++) this.addFireworkParticles(pos.x,pos.y);
      }
    } else {
      if (!this.bgLayer) {
        this.bgLayer = document.createElement('canvas');
        this.bgLayer.width = c.canvas.width; this.bgLayer.height = c.canvas.height;
        const bg = this.bgLayer.getContext('2d')!;
        bg.scale(c.canvas.width/w,c.canvas.height/h);
        drawBallpark(bg,w,h,this.focal/this.CAM_BACK,this.lightingSkyline,this.lightingClay);
      }
      c.drawImage(this.bgLayer,0,0,w,h);
      const phase = state === 'ready' ? 0 : 1 + (now - this.pitchStartMs) / this.windupMs;
      const rubber=this.project(0,0,FIELD.MOUND_TO_PLATE);
      const runUp=FIELD.MOUND_TO_PLATE-this.RELEASE.z;
      const body=this.project(0,0,this.RELEASE.z+moundDeliveryDepth(phase,runUp));
      const plant=this.project(0,0,this.RELEASE.z+moundDeliveryDepth(FRONT_PLANT_PHASE,runUp));
      const idle = this.reduceMotion ? 0 : Math.sin(now * .0031);
      const hands=this.handedness();
      // The photo model is visible from the batter's side as well. The
      // existing three choices keep the original opposing team's kit.
      drawPitcher(c,body,rubber,plant,phase,idle,hands.pitcher,this.uniform);
      const batterX=this.BATTER_X*handSign(hands.batter);
      const batter = this.project(batterX,0,0);
      const dt = now - this.swingStartMs;
      const swing = this.isSwinging ? swingPhase(dt-this.BAT_LAG_MS,this.BAT_LAG_MS) : 0;
      const aim = this.zoneToWorld({x:this.meetX(),y:this.meetY()});
      const load = state === 'ready' ? 0 : battingLoad(now-this.pitchStartMs-this.pitchFlightMs);
      drawBatter(c,batter.x,batter.y,batter.scale,load,swing,
        (aim.x-batterX)*100,aim.y*100,-idle,this.uniform,hands.batter);
      if (!this.flightTraj) {
        this.drawStrikeZone();
        this.drawMeetCursor();
        if (state === 'pitching') {
          this.drawBallTrail();
          this.drawPitchedBall();
        }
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

  /** ストライクゾーン（本塁上の枠） */
  private drawStrikeZone(): void {
    const ctx = this.ctx;
    const tl = this.project(-FIELD.ZONE_WIDTH / 2, FIELD.ZONE_TOP, 0);
    const br = this.project(FIELD.ZONE_WIDTH / 2, FIELD.ZONE_BOTTOM, 0);
    const x = tl.x, y = tl.y, w = br.x - tl.x, h = br.y - tl.y;

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);

    // 3×3の分割線
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (w / 3) * i, y);
      ctx.lineTo(x + (w / 3) * i, y + h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y + (h / 3) * i);
      ctx.lineTo(x + w, y + (h / 3) * i);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 投球後、収束する輪と芯を同時に表示。重なるのはボール到達ではなく振り始めの時刻。 */
  private drawMeetCursor(): void {
    const c = this.ctx;
    const elapsed = this.now() - this.pitchStartMs;
    const show = this.gameState() === 'pitching' && elapsed > BATTING.guideDelayMs;
    const target = show ? this.pitchLocation : {x:0,y:0};
    const world = this.zoneToWorld(target);
    const p = this.project(world.x,world.y,0);
    const f = show ? clamp((elapsed - BATTING.guideDelayMs) /
      (this.pitchFlightMs-this.BAT_LAG_MS-BATTING.guideDelayMs),0,1) : 0;
    const radius = Math.max(10,.105*p.scale);
    c.save();
    c.strokeStyle = '#ffe280'; c.lineWidth = 2.2;
    c.beginPath(); c.arc(p.x,p.y,radius,0,2*Math.PI); c.stroke();
    if (show && !this.pitchDecided) {
      c.strokeStyle = f>.82 ? '#ffdf63' : '#ffffff';
      c.lineWidth = f>.82 ? 4 : 2;
      c.beginPath(); c.arc(p.x,p.y,radius*(1+2.2*(1-f)),0,2*Math.PI); c.stroke();
    }
    if (this.manualAim) {
      const aim = this.zoneToWorld({x:this.meetX(),y:this.meetY()});
      const m = this.project(aim.x,aim.y,0);
      c.strokeStyle='#6ffaff'; c.lineWidth=2;
      c.beginPath(); c.moveTo(m.x-7,m.y); c.lineTo(m.x+7,m.y);
      c.moveTo(m.x,m.y-7); c.lineTo(m.x,m.y+7); c.stroke();
    }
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
    const grad = ctx.createRadialGradient(pos.x + light.keyX * pos.r * .34,
      pos.y - pos.r * .31, pos.r * .08, pos.x, pos.y, pos.r);
    light.ball.forEach((color,i) => grad.addColorStop([0,.32,.63,.85,1][i],color));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, pos.r, 0, Math.PI * 2);
    ctx.fill();

    if (pos.r > 5) {
      ctx.strokeStyle = '#d32f2f';
      ctx.lineWidth = Math.max(1, pos.r * 0.12);
      const spin = this.frameCount * 0.35;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, pos.r * 0.72, spin, spin + Math.PI * 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, pos.r * 0.72, spin + Math.PI, spin + Math.PI * 1.7);
      ctx.stroke();
    }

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
    this.ballTrail.forEach(t => {
      ctx.globalAlpha = t.alpha * 0.45;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(t.x, t.y, Math.max(0.8, t.r * 0.7), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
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

  private updateEffects(): void {
    if (this.screenShakeIntensity > 0.1) {
      this.screenShakeX = (Math.random() - 0.5) * this.screenShakeIntensity;
      this.screenShakeY = (Math.random() - 0.5) * this.screenShakeIntensity;
      this.screenShakeIntensity *= 0.88 ** this.frameStep;
    } else {
      this.screenShakeX = this.screenShakeY = this.screenShakeIntensity = 0;
    }
    if (this.impactFlashAlpha > 0) {
      this.impactFlashAlpha *= 0.85 ** this.frameStep;
      if (this.impactFlashAlpha < 0.01) this.impactFlashAlpha = 0;
    }
  }

  private impactFlash(outcome: PlayOutcome): void {
    if (outcome === 'homerun') {
      this.screenShakeIntensity = 22;
      this.impactFlashAlpha = 0.7;
    } else if (outcome === 'foul') {
      this.screenShakeIntensity = 6;
      this.impactFlashAlpha = 0.2;
    } else {
      this.screenShakeIntensity = 12;
      this.impactFlashAlpha = 0.35;
    }
  }

  private updateParticles(): void {
    this.particles = this.particles.filter(p => {
      p.x += p.vx * this.frameStep;
      p.y += p.vy * this.frameStep;
      p.vy += 0.22 * this.frameStep;
      p.life -= this.frameStep;
      return p.life > 0;
    });
  }

  private addSwingParticles(): void {
    const p = this.project(-0.4, 1.0, 0.2);
    for (let i = 0; i < 8; i++) {
      this.particles.push({
        x: p.x, y: p.y,
        vx: (Math.random() - 0.2) * 6,
        vy: (Math.random() - 0.5) * 4,
        life: 14, maxLife: 14,
        color: 'rgba(255,255,255,0.55)',
        size: 1.5 + Math.random() * 2,
      });
    }
  }

  private addContactParticles(outcome: PlayOutcome): void {
    const world = this.zoneToWorld({ x: this.meetX(), y: this.meetY() });
    const p = this.project(world.x, world.y, 0);
    const count = outcome === 'homerun' ? 34 : 16;
    const colors = outcome === 'homerun'
      ? ['#ffd700', '#ff8c00', '#ffffff']
      : ['#ffffff', '#d9e6ff'];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count;
      const speed = 2 + Math.random() * 6;
      this.particles.push({
        x: p.x, y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 22 + Math.random() * 14, maxLife: 36,
        color: colors[i % colors.length],
        size: 1.5 + Math.random() * 3,
      });
    }
  }

  private addFireworkParticles(x: number, y: number): void {
    const colors = ['#ffd700', '#ff6b6b', '#4ecdc4', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 3;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 20, maxLife: 20,
        color: colors[i % colors.length],
        size: 1.5 + Math.random() * 2,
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

  private resizeCanvas(): void {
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
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.bgLayer = undefined;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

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
    this.swingSound = make('assets/sounds/bat-swing.mp3', 0.6);
    this.homerunSound = make('assets/sounds/homerun.mp3', 0.8);
    this.hitSound = make('assets/sounds/hit.mp3', 0.7);
    this.foulSound = make('assets/sounds/foul.mp3', 0.6);
    this.missSound = make('assets/sounds/miss.mp3', 0.6);
    try {
      this.bgm = new Audio('assets/sounds/background-music.mp3');
      this.bgm.loop = true;
      this.bgm.volume = 0.35;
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

  outcomeClass(outcome: PlayOutcome): string {
    switch (outcome) {
      case 'homerun': return 'bg-gradient-to-br from-yellow-400 to-orange-500 border-yellow-300 text-black';
      case 'triple':
      case 'double': return 'bg-gradient-to-br from-emerald-500 to-emerald-700 border-emerald-400 text-white';
      case 'single': return 'bg-gradient-to-br from-green-500 to-green-700 border-green-400 text-white';
      case 'walk': return 'bg-gradient-to-br from-sky-500 to-sky-700 border-sky-400 text-white';
      case 'strikeout': return 'bg-gradient-to-br from-red-600 to-red-800 border-red-400 text-white';
      default: return 'bg-gradient-to-br from-gray-600 to-gray-800 border-gray-500 text-white';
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
