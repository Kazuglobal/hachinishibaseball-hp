import { readUniformPreference } from '../../shared/uniform-preference';
import { Component, ChangeDetectionStrategy, signal, computed, inject, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewInit, PLATFORM_ID, Inject, HostListener } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { GameScoreService } from '../../../../services/game-score.service';
import { SEOService } from '../../../../services/seo.service';
import { GameResultComponent } from '../../shared/game-result.component';
import { HandednessComponent } from '../../shared/handedness.component';
import { handSign, readHandedness, saveHandedness, type Hand } from '../../shared/handedness';
import {
  FIELD,
  PITCH_TYPE_LIST,
  PitchType,
  ZonePoint,
  pitchFlightTime,

  isStrike,
  BATTER_LINEUP,
  BatterProfile,
  batterWillSwing,
  batterSwingResult,
  PlayResult,
  OUTCOME_LABEL,
  BATTED_BALL_LABEL,
  clamp,
} from '../../shared/baseball-physics';

import { BALLPARK_LIGHT } from '../../shared/ballpark-light.generated';
import { PitchScene } from './pitch-scene';
import { PHOTO_WINDUP_MS } from './reference-pitch-motion';
import {
  battedSprayRadians, controlSweepMs, meterAt, missCm, pitchDisplayRadius, pitchLanePosition,
  POWER_SWEEP_MS, resolveRelease, SET_MS, SWING_MS,
} from './pitch-model';

// MP3ごとの音量差を補正。投球・スイングの風切り音がBGMに埋もれないようにする。
const EFFECT_GAIN = { pitch: 1.55, 'bat-swing': 1.25, catch: .86, perfect: .65, foul: .85, hit: .85 };
type PitchEffect = keyof typeof EFFECT_GAIN;

type GameState =
  | 'ready'      // 開始前
  | 'selectType' // 球種選択
  | 'aiming'     // コース指定
  | 'power'      // 球威メーター
  | 'control'    // 制球メーター
  | 'throwing'   // 投球中
  | 'result'     // 判定表示
  | 'gameover';

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; color: string; size: number;
}

/** 1球の記録（配球チャート） */
interface PitchRecord {
  aim: ZonePoint;
  actual: ZonePoint;
  pitch: PitchType;
  speedKmh: number;
  judge: string;
}

@Component({
  selector: 'app-strike-pitching',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, GameResultComponent, HandednessComponent],
  templateUrl: './strike-pitching.component.html',
  styleUrl: './strike-pitching.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StrikePitchingComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('handsControl', {read: ElementRef}) private handsControl?: ElementRef<HTMLElement>;

  private ctx!: CanvasRenderingContext2D;
  private animationId = 0;
  private isBrowser: boolean;
  private resizeHandler?: () => void;
  private resizeObserver?: ResizeObserver;
  private pendingTimeouts: number[] = [];

  private seoService = inject(SEOService);
  private gameScoreService = inject(GameScoreService);

  // ====================================================================
  // ゲーム状態（1イニング＝3アウトを取るまで）
  // ====================================================================
  gameState = signal<GameState>('ready');
  score = signal(0);
  balls = signal(0);
  strikes = signal(0);
  outs = signal(0);
  runs = signal(0);
  pitchCount = signal(0);
  /** スタミナ 0〜100。減ると球速と制球が落ちる（実際の投手と同じ） */
  stamina = signal(100);
  /** 塁状況 [一塁, 二塁, 三塁] */
  bases = signal<[boolean, boolean, boolean]>([false, false, false]);

  batterIndex = signal(0);
  currentBatter = signal<BatterProfile>(BATTER_LINEUP[0]);
  strikeouts = signal(0);
  hitsAllowed = signal(0);
  walksAllowed = signal(0);
  /** ストライク率算出用 */
  strikeThrown = signal(0);

  pitchLog = signal<PitchRecord[]>([]);
  judgeText = signal('');
  judgeSub = signal('');
  judgeColor = signal('#ffffff');
  showJudge = signal(false);

  readonly hands = signal(readHandedness('pitching'));
  readonly pitchTypes = PITCH_TYPE_LIST;
  selectedPitchType = signal<PitchType>(PITCH_TYPE_LIST[0]);

  /** 狙ったコース（ゾーン正規化座標） */
  aim = signal<ZonePoint>({ x: 0, y: 0 });
  /** 実際にボールが到達したコース */
  private actual: ZonePoint = { x: 0, y: 0 };

  /** メーター値 0〜100 */
  meter = signal(0);
  private meterStart = 0;
  private sweepMs = POWER_SWEEP_MS;
  private hiddenSince: number | null = null;
  private lastFrame = 0;
  private lastDraw = 0;
  private scene!: PitchScene;
  private stadium!: HTMLCanvasElement;
  private backstop?: HTMLImageElement;
  private contact: 'foul' | PlayResult | null = null;
  private releaseSoundPlayed = false;
  private reducedMotion = false;
  private now = 0;
  readonly distanceFromAim = signal(0);
  readonly lastPitches = computed(() => this.pitchLog().slice().reverse());
  readonly soundOn = signal(true);
  readonly zoneNames = ['左高め','高め','右高め','左','真ん中','右','左低め','低め','右低め'];
  /** 決定した球威（0〜100） */
  powerValue = signal(0);
  /** 制球メーターの停止位置（50が中央＝完璧） */
  controlValue = signal(50);

  currentSpeed = signal(0);

  // ゲームオーバー
  nickname = '';
  savedRank = signal(0);
  scoreSaved = signal(false);
  rankingSaving = signal(false);
  private rankingRunId?: string;
  highScore = signal(0);
  nicknameError = signal<string | null>(null);

  // 投球アニメーション
  private pitchStartMs = 0;
  private pitchFlightMs = 0;
  private pitchProgress = 0;
  private throwResolved = false;
  /** この球で打者が振ると決めたか（リリース時に決定し、描画と判定で共有する） */
  private batterWillSwing = false;
  private batterSwung = false;


  private particles: Particle[] = [];

  private screenShakeX = 0;
  private screenShakeY = 0;
  private screenShakeIntensity = 0;
  private impactFlashAlpha = 0;
  private mittShake = 0;

  // サウンド
  private audioContext?: AudioContext;
  private readonly effects = new Map<PitchEffect, AudioBuffer>();
  private readonly activeEffects = new Set<AudioBufferSourceNode>();
  private readonly mediaFallback = new Map<PitchEffect, HTMLAudioElement>();
  private bgm?: HTMLAudioElement;

  // ====================================================================
  // カメラ（投手の後方＝実際の中継のセンターカメラに近い画角）
  // ====================================================================
  private canvasWidth = 0;
  private canvasHeight = 0;

  /** カメラは投手板の10m後方、高さ2.1m */
  private readonly CAM_BACK = 10;
  private readonly CAM_HEIGHT = 2.1;
  /** カメラから本塁までの距離 */
  private get plateDepth(): number { return FIELD.MOUND_TO_PLATE + this.CAM_BACK; }
  /** リリースポイントのカメラからの距離 */
  private get releaseDepth(): number { return this.CAM_BACK + 1.5; }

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
      title: 'ストライクピッチング | 八戸西高校 野球部OB会',
      description: '球種とコースを選び、球威と制球のメーターを止めて投げ分けろ！打者を3人抑えて無失点に。',
      keywords: '野球ゲーム,ピッチング,投球,変化球,ミニゲーム',
      url: 'https://hachinohenishibaseball.com/game/pitching'
    });
    this.highScore.set(this.gameScoreService.getHighScore('pitching'));
    if (this.isBrowser) this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;

    this.ctx = canvas.getContext('2d')!;
    this.scene = new PitchScene(this.ctx, readUniformPreference());
    this.resizeCanvas();

    const backstop = this.backstop = new Image();
    backstop.decoding = 'async';
    backstop.onload = () => {
      if (this.canvasWidth > 0) this.cacheStadium(canvas);
    };
    backstop.src = 'assets/images/game/pitch-backstop.webp';

    this.resizeHandler = () => this.resizeCanvas();
    window.addEventListener('resize', this.resizeHandler);

    const container = canvas.parentElement;
    if (container && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(container);
    }
  }

  ngOnDestroy(): void {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.clearTimeouts();
    if (this.isBrowser && this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    this.resizeObserver?.disconnect();
    if (this.backstop) this.backstop.onload = null;
    this.pauseAudio();
    void this.audioContext?.close().catch(() => {});
    this.audioContext = undefined;
    this.effects.clear();
  }

  private clearTimeouts(): void {
    this.pendingTimeouts.forEach(id => clearTimeout(id));
    this.pendingTimeouts = [];
  }

  private later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.pendingTimeouts = this.pendingTimeouts.filter(t => t !== id);
      fn();
    }, ms);
    this.pendingTimeouts.push(id);
  }

  // ====================================================================
  // 入力
  // ====================================================================
  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    const now = performance.now();
    if (document.hidden) {
      this.hiddenSince = now;
      this.pauseAudio();
    } else if (this.hiddenSince !== null) {
      const pause = now - this.hiddenSince;
      this.hiddenSince = null;
      this.meterStart += pause;
      this.pitchStartMs += pause;
      this.lastFrame = now;
      this.resumeAudio();
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (this.gameState() !== 'power' && this.gameState() !== 'control') return;
    if (event.target instanceof Element && event.target.closest('a, input, button:not(.meter-stop)')) return;
    event.preventDefault();
    if (!event.repeat) this.stopMeterAndAdvance();
  }

  selectPitchType(pitch: PitchType): void {
    if (this.gameState() !== 'selectType') return;
    this.resumeAudio();
    this.selectedPitchType.set(pitch);
    this.gameState.set('aiming');
  }

  onCanvasPointer(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    const state = this.gameState();
    if (state === 'power' || state === 'control') {
      event.preventDefault();
      this.stopMeterAndAdvance();
      return;
    }
    if (state !== 'aiming') return;
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    const p = this.screenToZone((event.clientX - rect.left) * this.canvasWidth / rect.width,
      (event.clientY - rect.top) * this.canvasHeight / rect.height);
    this.aim.set({ x: clamp(p.x, -1.7, 1.7), y: clamp(p.y, -1.7, 1.7) });
    this.startPowerMeter();
  }

  /** 9分割ゾーンのボタンから狙う（モバイル向けの補助UI） */
  aimZone(zone: number): void {
    if (this.gameState() !== 'aiming') return;
    const row = Math.floor((zone - 1) / 3);
    const col = (zone - 1) % 3;
    this.aim.set({ x: (col - 1) * (2 / 3), y: (1 - row) * (2 / 3) });
    this.startPowerMeter();
  }

  // ====================================================================
  // メーター（球威 → 制球 の2段階。実際の投球も「力の入れ具合」と「リリースの精度」）
  // ====================================================================
  private startPowerMeter(): void {
    this.meterStart = performance.now();
    this.sweepMs = POWER_SWEEP_MS;
    this.meter.set(0);
    this.gameState.set('power');
  }

  stopMeterAndAdvance(): void {
    const now = performance.now();
    if (now < this.meterStart || document.hidden) return;
    this.resumeAudio();
    // 画面に出ている位置を採用し、押した後の次フレームを判定に使わない。
    if (this.gameState() === 'power') {
      this.powerValue.set(Math.round(this.meter()));
      this.gameState.set('control');
      this.meter.set(0);
      this.meterStart = now + SET_MS;
      this.sweepMs = controlSweepMs(this.powerValue(), this.stamina());
    } else if (this.gameState() === 'control') {
      this.controlValue.set(Math.round(this.meter()));
      this.throwBall();
    }
  }

  // ====================================================================
  // 投球
  // ====================================================================
  setHand(role: 'pitcher' | 'batter', hand: Hand): void {
    if (this.gameState() !== 'ready') return;
    this.hands.update(hands => ({...hands, [role]: hand}));
    saveHandedness('pitching', this.hands());
    this.drawGame();
  }

  changeHandsAfterGame(): void {
    if (this.gameState() !== 'gameover' || this.rankingSaving()) return;
    this.resetMatch();
    this.preparePitch();
    this.gameState.set('ready');
    this.drawGame();
    if (this.isBrowser) this.animationId = requestAnimationFrame(() => {
      this.handsControl?.nativeElement.querySelector<HTMLInputElement>('input:checked')?.focus();
    });
  }

  startGame(): void {
    if (this.gameState() !== 'ready' && this.gameState() !== 'gameover') return;
    this.resetMatch();
    this.nextPitch();
    this.resumeAudio();
    this.startLoop();
  }

  private resetMatch(): void {
    this.clearTimeouts();
    this.score.set(0);
    this.balls.set(0);
    this.strikes.set(0);
    this.outs.set(0);
    this.runs.set(0);
    this.pitchCount.set(0);
    this.stamina.set(100);
    this.bases.set([false, false, false]);
    this.batterIndex.set(0);
    this.currentBatter.set(BATTER_LINEUP[0]);
    this.strikeouts.set(0);
    this.hitsAllowed.set(0);
    this.walksAllowed.set(0);
    this.strikeThrown.set(0);
    this.pitchLog.set([]);
    this.savedRank.set(0);
    this.scoreSaved.set(false);
    this.rankingSaving.set(false);
    this.rankingRunId=undefined;
    this.nicknameError.set(null);
    this.particles = [];
    this.currentSpeed.set(0);
  }

  private nextPitch(): void {
    this.ensureCanvasSize();
    this.preparePitch();
    this.gameState.set('selectType');
  }

  private preparePitch(): void {
    this.showJudge.set(false);
    this.throwResolved = false;
    this.batterSwung = false;
    this.batterWillSwing = false;
    this.pitchProgress = 0;
    this.aim.set({ x: 0, y: 0 });
    this.contact = null;
  }

  private throwBall(): void {
    const pitch = this.selectedPitchType();
    const release = resolveRelease(pitch, this.aim(), this.powerValue(), this.controlValue(), this.stamina(),
      this.hands().pitcher);
    const speed = release.speed;
    this.currentSpeed.set(speed);
    this.actual = release.actual;
    this.distanceFromAim.set(missCm(this.aim(), this.actual));
    // 打者が振るかどうかはこの時点で決定し、スイング動作と判定で同じ結果を使う
    this.batterWillSwing = batterWillSwing(
      this.currentBatter(), this.actual, pitch, this.strikes(), this.balls(),
    );
    this.batterSwung = false;

    this.pitchFlightMs = pitchFlightTime(speed) * 1000;
    this.pitchStartMs = performance.now() + PHOTO_WINDUP_MS;
    this.releaseSoundPlayed = false;
    this.pitchProgress = 0;
    this.pitchCount.update(v => v + 1);
    this.stamina.update(s => Math.max(0, s - (this.powerValue() > 75 ? 3 : 2)));

    this.gameState.set('throwing');
  }

  private startLoop(): void {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.lastFrame = performance.now();
    const loop = (now: number) => {
      const state = this.gameState();
      if (state === 'ready' || state === 'gameover') return;
      this.animationId = requestAnimationFrame(loop);
      if (document.hidden) return;
      this.now = now;
      const dt = clamp((now - this.lastFrame) / (1000 / 60), 0, 4);
      this.lastFrame = now;
      if (state === 'power' || state === 'control') {
        this.meter.set(meterAt(now - this.meterStart, this.sweepMs));
      }
      this.updateEffects(dt);
      if (state === 'throwing') this.updateThrow();
      this.updateParticles(dt);
      // 変化の少ない構えは30fps以下。メーターと投球は描画同期。
      if ((state === 'selectType' || state === 'aiming') && now - this.lastDraw < 32) return;
      this.lastDraw = now;
      this.drawGame();
    };
    this.animationId = requestAnimationFrame(loop);
  }

  private updateThrow(): void {
    this.pitchProgress = (this.now - this.pitchStartMs) / this.pitchFlightMs;
    if (this.pitchProgress >= 0 && !this.releaseSoundPlayed) {
      this.releaseSoundPlayed = true;
      this.playSound('pitch');
    }
    if (this.batterWillSwing && !this.batterSwung &&
        this.now >= this.pitchStartMs + this.pitchFlightMs - SWING_MS) {
      this.batterSwung = true;
      this.playSound('bat-swing');
    }
    if (!this.throwResolved && this.pitchProgress >= 1) {
      this.throwResolved = true;
      this.onPitchArrived();
    }
  }

  /** ボールが本塁に到達したときの判定 */
  private onPitchArrived(): void {
    const pitch = this.selectedPitchType();
    const batter = this.currentBatter();
    const speed = this.currentSpeed();
    const inZone = isStrike(this.actual);

    this.mittShake = this.reducedMotion ? 0 : 6;
    this.screenShakeIntensity = this.reducedMotion ? 0 : 2.5;

    const willSwing = this.batterWillSwing;

    // 狙い通りに決まったかのボーナス
    const aimError = Math.hypot(this.actual.x - this.aim().x, this.actual.y - this.aim().y);
    const pinpoint = aimError < 0.25;

    if (!willSwing) {
      this.playSound('catch');
      if (inZone && pinpoint) this.playSound('perfect', .075);
      // 見送り
      if (inZone) {
        this.strikeThrown.update(v => v + 1);
        this.addScore(pinpoint ? 200 : 130);
        this.recordPitch('見逃しストライク');
        this.judge('ストライク', '見逃し', '#facc15');
        this.addStrike();
      } else {
        this.addScore(-20);
        this.recordPitch('ボール');
        this.judge('ボール', '', '#38bdf8');
        this.addBall();
      }
      return;
    }

    // 打者がスイング
    this.strikeThrown.update(v => v + 1);
    const result = batterSwingResult(batter, this.actual, pitch, speed);

    if (result.kind === 'whiff') {
      this.playSound('catch');
      if (pinpoint) this.playSound('perfect', .075);
      this.addScore(pinpoint ? 220 : 170);
      this.recordPitch('空振り');
      this.judge('空振り', 'スイング＆ミス', '#f87171');
      this.addParticles('#facc15', 22);
      this.addStrike();
      return;
    }

    if (result.kind === 'foul') {
      this.contact = 'foul';
      this.playSound('foul');
      this.addScore(40);
      this.recordPitch('ファウル');
      this.judge('ファウル', this.strikes() >= 2 ? 'カウントは変わりません' : '', '#fb923c');
      // 2ストライクからのファウルはカウントしない
      if (this.strikes() < 2) this.strikes.update(s => s + 1);
      this.later(() => this.nextPitch(), 1200);
      return;
    }

    // インプレー
    const play = result.result!;
    this.contact = play;
    this.playSound('hit');
    this.recordPitch(OUTCOME_LABEL[play.outcome]);
    this.onBallInPlay(play);
  }

  private onBallInPlay(play: PlayResult): void {
    const sub = play.battedType
      ? `${BATTED_BALL_LABEL[play.battedType]}・${play.exitVelocityKmh}km/h・${play.distance}m`
      : '';

    if (play.outcome === 'out') {
      this.addScore(350);
      this.judge('アウト', sub, '#4ade80');
      this.addParticles('#4ade80', 16);
      this.recordOut();
      return;
    }

    // 被安打
    this.hitsAllowed.update(v => v + 1);
    this.impactFlashAlpha = this.reducedMotion ? 0 : .12;
    this.screenShakeIntensity = this.reducedMotion ? 0 : 6;

    const advance = play.outcome === 'homerun' ? 4
      : play.outcome === 'triple' ? 3
        : play.outcome === 'double' ? 2 : 1;

    const penalty = play.outcome === 'homerun' ? -600
      : play.outcome === 'triple' ? -350
        : play.outcome === 'double' ? -250 : -150;
    this.addScore(penalty);

    this.advanceRunners(advance, true);
    this.judge(OUTCOME_LABEL[play.outcome], sub, play.outcome === 'homerun' ? '#f43f5e' : '#fbbf24');
    this.nextBatter();
  }

  private addStrike(): void {
    this.strikes.update(s => s + 1);
    if (this.strikes() >= 3) {
      this.strikeouts.update(v => v + 1);
      this.addScore(600);
      this.later(() => {
        this.judge('三振！', 'バッターアウト', '#22d3ee');
        this.recordOut();
      }, 700);
    } else {
      this.later(() => this.nextPitch(), 1100);
    }
  }

  private addBall(): void {
    this.balls.update(b => b + 1);
    if (this.balls() >= 4) {
      this.walksAllowed.update(v => v + 1);
      this.addScore(-250);
      this.later(() => {
        this.judge('フォアボール', '押し出しに注意', '#38bdf8');
        this.advanceRunners(1, false);
        this.nextBatter();
      }, 700);
    } else {
      this.later(() => this.nextPitch(), 1000);
    }
  }

  /**
   * 走者を進める。
   * @param baseCount 打者が進む塁数（4=本塁打）
   * @param hit 安打かどうか（四球のときは押し出しのみ）
   */
  private advanceRunners(baseCount: number, hit: boolean): void {
    const [first, second, third] = this.bases();
    let scored = 0;
    let b1 = false, b2 = false, b3 = false;

    if (!hit) {
      // 四球: 埋まっている塁だけ押し出す
      if (first && second && third) scored++;
      b3 = third || (first && second);
      b2 = second || first;
      b1 = true;
    } else if (baseCount >= 4) {
      scored += 1 + (first ? 1 : 0) + (second ? 1 : 0) + (third ? 1 : 0);
    } else {
      const runners = [first ? 1 : 0, second ? 2 : 0, third ? 3 : 0].filter(v => v > 0);
      const landing: number[] = [];
      for (const r of runners) {
        const dest = r + baseCount;
        if (dest >= 4) scored++;
        else landing.push(dest);
      }
      landing.push(baseCount);
      b1 = landing.includes(1);
      b2 = landing.includes(2);
      b3 = landing.includes(3);
    }

    this.bases.set([b1, b2, b3]);
    if (scored > 0) {
      this.runs.update(r => r + scored);
      this.addScore(-200 * scored);
    }
  }

  private recordOut(): void {
    this.outs.update(o => o + 1);
    if (this.outs() >= 3) {
      // 三者凡退ボーナス
      if (this.hitsAllowed() === 0 && this.walksAllowed() === 0) this.addScore(800);
      this.later(() => this.endGame(), 1500);
    } else {
      this.nextBatter();
    }
  }

  private nextBatter(): void {
    this.later(() => {
      if (this.outs() >= 3) return;
      this.balls.set(0);
      this.strikes.set(0);
      this.batterIndex.update(i => (i + 1) % BATTER_LINEUP.length);
      this.currentBatter.set(BATTER_LINEUP[this.batterIndex()]);
      this.nextPitch();
    }, 1600);
  }

  private addScore(points: number): void {
    this.score.update(s => Math.max(0, s + points));
  }

  private judge(text: string, sub: string, color: string): void {
    this.judgeText.set(text);
    this.judgeSub.set(sub);
    this.judgeColor.set(color);
    this.showJudge.set(true);
    this.gameState.set('result');
  }

  private recordPitch(judgeLabel: string): void {
    this.pitchLog.update(log => [...log, {
      aim: { ...this.aim() },
      actual: { ...this.actual },
      pitch: this.selectedPitchType(),
      speedKmh: this.currentSpeed(),
      judge: judgeLabel,
    }]);
  }

  private endGame(): void {
    this.gameState.set('gameover');
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.pauseAudio();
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
    const result=await this.gameScoreService.publishScore('pitching',sanitized,this.score(),runId);
    if(this.rankingRunId!==runId) return;
    this.rankingSaving.set(false);
    this.highScore.set(this.gameScoreService.getHighScore('pitching'));
    if (result.scope === 'shared') {
      this.savedRank.set(result.rank);
      this.scoreSaved.set(true);
    } else {
      this.nicknameError.set(result.error ?? 'サーバーに保存できませんでした。');
    }
  }

  // ====================================================================
  // 3D投影
  // ====================================================================
  private setupCamera(): void {
    this.focal = this.canvasHeight / 3 * this.plateDepth;
    this.horizonY = this.canvasHeight / 15;
  }

  /** ワールド座標（x=左右, y=高さ, depth=カメラからの距離）を画面へ */
  private project(x: number, y: number, depth: number): { x: number; y: number; scale: number } {
    const d = Math.max(0.5, depth);
    const scale = this.focal / d;
    return {
      x: this.canvasWidth / 2 + x * scale,
      y: this.horizonY - (y - this.CAM_HEIGHT) * scale,
      scale,
    };
  }

  private zoneToWorld(p: ZonePoint): { x: number; y: number } {
    return {
      x: p.x * (FIELD.ZONE_WIDTH / 2),
      y: (FIELD.ZONE_TOP + FIELD.ZONE_BOTTOM) / 2 + p.y * ((FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM) / 2),
    };
  }

  private screenToZone(sx: number, sy: number): ZonePoint {
    const scale = this.focal / this.plateDepth;
    const worldX = (sx - this.canvasWidth / 2) / scale;
    const worldY = this.CAM_HEIGHT - (sy - this.horizonY) / scale;
    const midHeight = (FIELD.ZONE_TOP + FIELD.ZONE_BOTTOM) / 2;
    return {
      x: worldX / (FIELD.ZONE_WIDTH / 2),
      y: (worldY - midHeight) / ((FIELD.ZONE_TOP - FIELD.ZONE_BOTTOM) / 2),
    };
  }

  /** 投球の進行度から画面位置を求める */
  private ballScreenPos(progress: number): { x: number; y: number; r: number } {
    const p = clamp(progress, 0, 1.2);
    const depth = this.releaseDepth + (this.plateDepth - this.releaseDepth) * p;
    const pos = pitchLanePosition(this.selectedPitchType(), this.zoneToWorld(this.actual),
      p, this.pitchFlightMs / 1000, this.hands().pitcher);
    const proj = this.project(pos.x, pos.y, depth);
    const plateRadius = Math.max(2,this.focal/this.plateDepth*.0366);
    return { x: proj.x, y: proj.y, r: pitchDisplayRadius(p,this.canvasHeight,plateRadius) };
  }

  // ====================================================================
  // 描画
  // ====================================================================
  private drawGame(): void {
    if (!this.ctx || this.canvasWidth <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(this.screenShakeX, this.screenShakeY);

    ctx.drawImage(this.stadium, 0, 0, this.canvasWidth, this.canvasHeight);
    const state = this.gameState();
    const active = state === 'throwing' || state === 'result' || state === 'gameover';
    const ms = active ? this.now - this.pitchStartMs : -1000;
    const unit = this.canvasHeight / 360;
    const release = this.ballScreenPos(0);
    const pos = this.ballScreenPos(1);
    const a = this.zoneToWorld(this.aim());
    const aim = this.project(a.x, a.y, this.plateDepth);
    const follow = active ? clamp((this.pitchProgress - .52) / .48, 0, 1) : 0;
    const idle = this.reducedMotion ? 0 : Math.sin(this.now * .0035);
    ctx.save();
    ctx.scale(unit, unit);
    const sinceCrossing = ms - this.pitchFlightMs;
    const close = this.throwResolved && !this.contact
      ? clamp(sinceCrossing / 145, 0, 1) : 0;
    const called = !this.batterWillSwing && this.throwResolved && isStrike(this.actual);
    const gloveX = this.contact ? aim.x : aim.x + (pos.x - aim.x) * follow;
    const gloveY = this.contact ? aim.y : aim.y + (pos.y - aim.y) * follow;
    this.scene.battery(gloveX / unit, gloveY / unit, this.contact ? 0 : this.mittShake,
      idle, close, called);
    const {pitcher, batter} = this.hands(), centerX = this.canvasWidth / (2 * unit);
    this.scene.batter(ms - this.pitchFlightMs, pos.x / unit, pos.y / unit,
      this.batterWillSwing, this.throwResolved && !this.contact, idle, batter, centerX);
    this.scene.pitcher(ms, release.x / unit, release.y / unit, idle, pitcher, centerX);
    ctx.restore();
    this.drawStrikeZone();
    if (state === 'power' || state === 'control' || state === 'result') {
      this.drawAimReticle();
    }
    if ((state === 'throwing' && this.pitchProgress >= 0) || state === 'result') {
      this.drawBall();
    }

    this.drawParticles();
    this.drawScoreboard();

    if (this.impactFlashAlpha > 0) {
      ctx.fillStyle = `rgba(255,80,80,${this.impactFlashAlpha})`;
      ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);
    }
    ctx.restore();
  }

  private drawStrikeZone(): void {
    const ctx = this.ctx;
    const tl = this.project(-FIELD.ZONE_WIDTH / 2, FIELD.ZONE_TOP, this.plateDepth);
    const br = this.project(FIELD.ZONE_WIDTH / 2, FIELD.ZONE_BOTTOM, this.plateDepth);
    const x = tl.x, y = tl.y, w = br.x - tl.x, h = br.y - tl.y;

    ctx.save();
    // 半透明の面（中継のストライクゾーン表示と同じ見せ方）
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(x + (w / 3) * i, y); ctx.lineTo(x + (w / 3) * i, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + (h / 3) * i); ctx.lineTo(x + w, y + (h / 3) * i); ctx.stroke();
    }
    ctx.restore();
  }

  /** 狙いのレティクル */
  private drawAimReticle(): void {
    const ctx = this.ctx;
    const target = this.zoneToWorld(this.aim());
    const p = this.project(target.x, target.y, this.plateDepth);
    const pulse = this.reducedMotion ? .85 : .78 + Math.sin(this.now * .008) * .18;

    ctx.save();
    ctx.strokeStyle = `rgba(255,80,80,${pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - 16, p.y); ctx.lineTo(p.x - 5, p.y);
    ctx.moveTo(p.x + 5, p.y); ctx.lineTo(p.x + 16, p.y);
    ctx.moveTo(p.x, p.y - 16); ctx.lineTo(p.x, p.y - 5);
    ctx.moveTo(p.x, p.y + 5); ctx.lineTo(p.x, p.y + 16);
    ctx.stroke();
    ctx.restore();
  }

  private drawBall(): void {
    const ctx = this.ctx;
    const p = clamp(this.pitchProgress, 0, 1);
    const pos = this.ballScreenPos(p);
    const elapsed = Math.max(0, this.now - this.pitchStartMs - this.pitchFlightMs);
    if (this.contact) {
      // 打球の初動を実際の打球速度・角度で追う。ファウルは打者の引っ張り側へ。
      const foul = this.contact === 'foul';
      const flight = this.contact === 'foul' ? null : this.contact;
      const t = elapsed / 1000;
      if (t > .46) return;
      const v = (flight?.exitVelocityKmh ?? 96) / 3.6;
      const angle = (flight?.launchAngleDeg ?? 26) * Math.PI / 180;
      const spray = battedSprayRadians(flight?.sprayAngleDeg ?? 67, this.hands().batter);
      const depth = this.plateDepth - v * Math.cos(angle) * Math.cos(spray) * t;
      const start = this.zoneToWorld(this.actual);
      const x = start.x + v * Math.cos(angle) * Math.sin(spray) * t;
      const y = Math.max(.037, start.y + v * Math.sin(angle) * t - 4.905 * t * t);
      const batted = this.project(x, y, depth);
      ctx.strokeStyle = foul ? 'rgba(255,192,125,.55)' : 'rgba(255,250,221,.55)';
      ctx.lineWidth = pos.r * 1.35;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(batted.x, batted.y);
      ctx.stroke();
      pos.x = batted.x;
      pos.y = batted.y;
      pos.r = batted.scale * .0366;
    } else if (this.throwResolved) {
      if (elapsed > 92) return; // ミットが閉じたら球を手前に浮かせない。
      pos.y += this.mittShake * this.canvasHeight / 360;
    }

    // 軌跡
    for (let i = 1; i <= 8 && elapsed < 120; i++) {
      const tp = Math.max(0, p - i * 0.035);
      const tPos = this.ballScreenPos(tp);
      ctx.globalAlpha = 0.35 * (1 - i / 9) * (1 - elapsed / 120);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tPos.x, tPos.y, tPos.r * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = !this.contact && this.throwResolved ? 1 - elapsed / 100 : 1;

    const light = BALLPARK_LIGHT.pitching;
    const grad = ctx.createRadialGradient(pos.x + light.keyX * pos.r * .34, pos.y - pos.r * .37, 0, pos.x, pos.y, pos.r);
    const stops = [0, .32, .63, .85, 1];
    light.ball.forEach((color, i) => grad.addColorStop(stops[i], color));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, pos.r, 0, Math.PI * 2);
    ctx.fill();

    if (pos.r > 5) {
      ctx.strokeStyle = '#ad392d';
      ctx.lineWidth = Math.max(1, pos.r * 0.13);
      const spin = Math.min(this.now, this.pitchStartMs + this.pitchFlightMs) * .027;
      ctx.save(); ctx.translate(pos.x,pos.y); ctx.rotate(spin);
      for (const side of [-1,1]) {
        ctx.beginPath(); ctx.moveTo(side*pos.r*.56,-pos.r*.76);
        ctx.quadraticCurveTo(side*pos.r*.07,0,side*pos.r*.56,pos.r*.76); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** 球場のスコアボード風の表示 */
  private drawScoreboard(): void {
    const ctx = this.ctx;
    const scale = clamp(this.canvasWidth / 390, .84, 1.32);
    const w = this.canvasWidth / scale;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(8, 8, 78, 56, 6);
    ctx.fill();

    const rows: [string, number, number, string][] = [
      ['B', this.balls(), 3, '#4ade80'],
      ['S', this.strikes(), 2, '#facc15'],
      ['O', this.outs(), 2, '#ef4444'],
    ];
    ctx.font = 'bold 11px Arial';
    rows.forEach(([label, value, max, color], row) => {
      const ly = 26 + row * 15;
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'left';
      ctx.fillText(label, 20, ly + 3);
      for (let i = 0; i < max; i++) {
        ctx.beginPath();
        ctx.arc(38 + i * 16, ly, 5, 0, Math.PI * 2);
        ctx.fillStyle = i < value ? color : 'rgba(255,255,255,0.15)';
        ctx.fill();
      }
    });

    // 走者表示（ダイヤモンド型）
    const dx = w - 42, dy = 34, r = 10;
    const [b1, b2, b3] = this.bases();
    const drawBase = (cx: number, cy: number, on: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = on ? '#facc15' : 'rgba(255,255,255,0.2)';
      ctx.fillRect(-r / 2, -r / 2, r, r);
      ctx.restore();
    };
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(w - 76, 8, 68, 56, 6);
    ctx.fill();
    drawBase(dx + 12, dy, b1);       // 一塁（右）
    drawBase(dx, dy - 12, b2);        // 二塁（上）
    drawBase(dx - 12, dy, b3);        // 三塁（左）
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`失点 ${this.runs()}`, dx, 56);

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

  private updateEffects(dt: number): void {
    if (this.screenShakeIntensity > 0.1) {
      this.screenShakeX = (Math.random() - 0.5) * this.screenShakeIntensity;
      this.screenShakeY = (Math.random() - 0.5) * this.screenShakeIntensity;
      this.screenShakeIntensity *= Math.pow(.86, dt);
    } else {
      this.screenShakeX = this.screenShakeY = this.screenShakeIntensity = 0;
    }
    if (this.impactFlashAlpha > 0) {
      this.impactFlashAlpha *= Math.pow(.86, dt);
      if (this.impactFlashAlpha < 0.01) this.impactFlashAlpha = 0;
    }
    if (this.mittShake > 0) this.mittShake *= Math.pow(.82, dt);
  }

  private updateParticles(dt: number): void {
    this.particles = this.particles.filter(p => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += .18 * dt; p.life -= dt;
      return p.life > 0;
    });
  }

  private addParticles(color: string, count: number): void {
    if (this.reducedMotion) return;
    const target = this.zoneToWorld(this.actual);
    const p = this.project(target.x, target.y, this.plateDepth);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count;
      const speed = 1.5 + Math.random() * 4;
      this.particles.push({
        x: p.x, y: p.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 20 + Math.random() * 14, maxLife: 34,
        color, size: 1.5 + Math.random() * 2.5,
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
    if (this.canvasHeight <= 0) this.canvasHeight = 600;
    this.setupCamera();
  }

  private resizeCanvas(): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const container = canvas.parentElement;
    if (!container) return;

    const width = container.clientWidth;
    if (width <= 0) return;
    const height = width * .75;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (width === this.canvasWidth && canvas.width === Math.trunc(width * dpr)) return;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    this.canvasWidth = width;
    this.canvasHeight = height;
    this.setupCamera();

    this.cacheStadium(canvas);
  }

  private cacheStadium(canvas: HTMLCanvasElement): void {
    this.stadium = document.createElement('canvas');
    this.stadium.width = canvas.width;
    this.stadium.height = canvas.height;
    const field = this.stadium.getContext('2d')!;
    field.scale(canvas.width / 480, canvas.height / 360);
    const image = this.backstop;
    new PitchScene(field).stadium(image?.complete && image.naturalWidth ? image : undefined);
    this.drawGame();
  }

  toggleSound(): void {
    this.soundOn.update(v => !v);
    if (this.soundOn()) this.resumeAudio();
    else this.pauseAudio();
  }

  /** STARTのタップ中に起動。投球の判定フレームで初めてplayするとSafari等で拒否される。 */
  private resumeAudio(): void {
    if (!this.isBrowser || !this.soundOn() || document.hidden ||
        this.gameState() === 'ready' || this.gameState() === 'gameover') return;
    if (!this.bgm) {
      this.bgm = new Audio('assets/sounds/background-music.mp3');
      this.bgm.volume = .18;
      this.bgm.loop = true;
      try {
        this.audioContext = new AudioContext({ latencyHint: 'interactive' });
      } catch { /* Web Audio非対応時は既存のHTML Audioを利用する。 */ }
      const context = this.audioContext;
      for (const name of Object.keys(EFFECT_GAIN) as PitchEffect[]) {
        const url = 'assets/sounds/' + name + '.mp3';
        if (context) {
          void fetch(url).then(response => {
            if (!response.ok) throw new Error('sound unavailable');
            return response.arrayBuffer();
          }).then(data => context.decodeAudioData(data)).then(buffer => {
            if (context === this.audioContext) this.effects.set(name, buffer);
          }).catch(() => { /* 読み込み中・失敗時はその場で短い代替音を生成 */ });
        } else {
          const audio = new Audio(url);
          audio.volume = Math.min(1, EFFECT_GAIN[name]);
          this.mediaFallback.set(name, audio);
        }
      }
    }
    // 画面復帰時などに再生が拒否された場合も次の操作で再試行する。
    if (this.audioContext && this.audioContext.state !== 'running') {
      void this.audioContext.resume().catch(() => {});
    }
    if (this.bgm.paused && !this.bgm.error) void this.bgm.play().catch(() => {});
  }

  private playSound(name: PitchEffect, delay = 0): void {
    if (!this.soundOn() || document.hidden) return;
    const context = this.audioContext;
    if (!context) {
      const media = this.mediaFallback.get(name);
      if (!media) return;
      media.currentTime = 0;
      void media.play().catch(() => {});
      return;
    }
    if (context.state !== 'running') return; // 復帰後に過去の音を鳴らさない
    const source = context.createBufferSource();
    source.buffer = this.effects.get(name) ?? this.shortCue(context, name);
    const gain = context.createGain();
    gain.gain.value = EFFECT_GAIN[name];
    source.connect(gain).connect(context.destination);
    this.activeEffects.add(source);
    source.onended = () => {
      this.activeEffects.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start(context.currentTime + delay);
  }

  /** 通信が遅い初球もリリースと捕球に同期。ゲームの乱数列は消費しない。 */
  private shortCue(context: AudioContext, name: PitchEffect): AudioBuffer {
    const air = name === 'pitch' || name === 'bat-swing';
    const length = air ? .16 : .12;
    const buffer = context.createBuffer(1, Math.round(context.sampleRate * length), context.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = 27, noise = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / context.sampleRate;
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      noise = .67 * noise + .33 * (seed / 2147483648 - 1);
      const hz = name === 'perfect' ? 988 : name === 'catch' ? 176 : 330;
      samples[i] = air
        ? .15 * noise * Math.sin(Math.PI * t / length) ** 2
        : (.2 * Math.sin(2 * Math.PI * hz * t) + (name === 'perfect' ? 0 : .32 * noise)) * Math.exp(-38 * t);
    }
    return buffer;
  }

  private pauseAudio(): void {
    this.bgm?.pause();
    this.mediaFallback.forEach(audio => audio.pause());
    this.activeEffects.forEach(source => source.stop());
    this.activeEffects.clear();
  }

  // ====================================================================
  // テンプレート用
  // ====================================================================
  zones = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  /** ストライク率（%） */
  strikePercentage = computed(() => {
    const total = this.pitchCount();
    if (total === 0) return 0;
    return Math.round((this.strikeThrown() / total) * 100);
  });

  /** 制球メーターの中央からのズレ（表示用） */
  controlAccuracy = computed(() => Math.max(0, 100 - Math.abs(this.controlValue() - 50) * 2));

  /** 選択中の球種の球速レンジ表示 */
  speedRangeLabel(pitch: PitchType): string {
    return `${pitch.speedKmh[0]}〜${pitch.speedKmh[1]}km/h`;
  }

  /** 画面で見える変化方向。内外角ではなく画面上の左右で示す。 */
  breakLabel(pitch: PitchType): string {
    const bx = pitch.break.x * handSign(this.hands().pitcher), by = pitch.break.y;
    const parts: string[] = [];
    if (Math.abs(by) >= 0.15) parts.push(by < 0 ? '落ちる' : '伸びる');
    if (Math.abs(bx) >= 0.15) parts.push(bx < 0 ? '左へ' : '右へ');
    return parts.length ? parts.join('・') : '素直';
  }

  chartX(p: ZonePoint): number { return 50 + p.x * 20; }
  chartY(p: ZonePoint): number { return 50 - p.y * 20; }

  /** 配球チャートの点の色（判定で色分け） */
  chartColor(rec: PitchRecord): string {
    if (rec.judge === 'ボール') return '#38bdf8';
    if (rec.judge.includes('ストライク') || rec.judge === '空振り') return '#facc15';
    if (rec.judge === 'ファウル') return '#fb923c';
    if (rec.judge === 'アウト') return '#4ade80';
    return '#f43f5e';
  }
}
