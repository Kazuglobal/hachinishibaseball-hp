import { Injectable, signal, PLATFORM_ID, Inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export interface GameScore {
  nickname: string;
  score: number;
  date: string;
  runId?: string;
}

export interface GameScores {
  homerun: GameScore[];
  pitching: GameScore[];
  catch: GameScore[];
}

export type GameType = 'homerun' | 'pitching' | 'catch';

const STORAGE_KEY = 'hachinishi_game_scores';
const MAX_RANKINGS = 5;
export type ScoreReceipt = {scope:'shared'|'unsaved';rank:number;error?:string};
type Board = {status:'loading'|'shared'|'device';records:GameScore[]};

@Injectable({
  providedIn: 'root'
})
export class GameScoreService {
  private scores = signal<GameScores>({
    homerun: [],
    pitching: [],
    catch: []
  });
  
  private readonly boards = signal<Record<GameType, Board>>({
    homerun: {status:'loading',records:[]},
    pitching: {status:'loading',records:[]},
    catch: {status:'loading',records:[]},
  });
  private readonly boardEpoch = {homerun:0,pitching:0,catch:0};

  private isBrowser: boolean;

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
    this.loadScores();
  }

  private loadScores(): void {
    if (!this.isBrowser) return;

    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        this.scores.set({
          homerun: this.sanitizeScoreList(parsed?.homerun),
          pitching: this.sanitizeScoreList(parsed?.pitching),
          catch: this.sanitizeScoreList(parsed?.catch)
        });
      }
    } catch (e) {
      console.error('Failed to load game scores:', e);
    }
  }

  // localStorageの内容は旧形式・破損データの可能性があるため、形状を検証して不正な要素を除外する
  private sanitizeScoreList(value: unknown): GameScore[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is GameScore =>
      !!item &&
      typeof item === 'object' &&
      typeof (item as GameScore).nickname === 'string' &&
      typeof (item as GameScore).score === 'number' &&
      typeof (item as GameScore).date === 'string'
    );
  }

  private saveScores(): void {
    if (!this.isBrowser) return;
    
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.scores()));
    } catch (e) {
      console.error('Failed to save game scores:', e);
    }
  }

  getScores(gameType: GameType): GameScore[] {
    return this.scores()[gameType];
  }

  addScore(gameType: GameType, nickname: string, score: number, runId?: string): number {
    const currentScores = [...this.scores()[gameType]];
    const prior = runId ? currentScores.findIndex(s => s.runId === runId) : -1;
    if(prior>=0) return prior+1;
    const newScore: GameScore = {runId,
      nickname: nickname || '名無し',
      score,
      date: new Date().toLocaleDateString('ja-JP')
    };

    currentScores.push(newScore);
    currentScores.sort((a, b) => b.score - a.score);
    
    const trimmedScores = currentScores.slice(0, MAX_RANKINGS);
    const rank = trimmedScores.findIndex(s => s === newScore) + 1;

    this.scores.update(scores => ({
      ...scores,
      [gameType]: trimmedScores
    }));

    this.saveScores();
    
    return rank <= MAX_RANKINGS ? rank : 0;
  }

  board(game: GameType): Board {
    return this.boards()[game];
  }

  private updateBoard(game: GameType, board: Board): void {
    this.boards.update(boards => ({...boards,[game]:board}));
  }

  async refreshBoard(game: GameType): Promise<void> {
    if (!this.isBrowser) return;
    const epoch = ++this.boardEpoch[game];
    this.updateBoard(game,{status:'loading',records:[]});
    try {
      const response = await fetch('/api/game-rankings?game=' + game, {
        headers:{Accept:'application/json'}, cache:'no-store', signal:AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error('Ranking unavailable');
      const body: unknown = await response.json();
      const entries = (body as {entries?:unknown} | null)?.entries;
      if (!Array.isArray(entries)) throw new Error('Invalid board');
      if (epoch === this.boardEpoch[game]) this.updateBoard(game,{
        status:'shared',records:this.sanitizeScoreList(entries).slice(0,10),
      });
    } catch {
      if (epoch === this.boardEpoch[game]) this.updateBoard(game,{status:'device',records:[]});
    }
  }

  async publishScore(game: GameType, nickname: string, score: number, runId: string): Promise<ScoreReceipt> {
    if (!this.isBrowser) return {scope:'unsaved',rank:0};
    try {
      const response = await fetch('/api/game-rankings', {
        method:'POST',
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        cache:'no-store',
        body:JSON.stringify({game,nickname,score,runId}),
        signal:AbortSignal.timeout(8000),
      });
      if (response.status === 409) return {scope:'unsaved',rank:0,error:'同じプレーは別のニックネームで登録済みです。'};
      if (response.status === 400) return {scope:'unsaved',rank:0,error:'ニックネームは文字・数字・一部の記号で入力してください。'};
      if (!response.ok) throw new Error('Save failed');
      const body: unknown = await response.json();
      const receipt = body as {rank:number;entries:unknown} | null;
      if (!receipt || !Number.isInteger(receipt.rank) || receipt.rank < 0 || receipt.rank > 10 || !Array.isArray(receipt.entries)) {
        throw new Error('Invalid score receipt');
      }
      // The server is authoritative; a local copy keeps the existing personal-best UI working.
      this.addScore(game,nickname,score,runId);
      ++this.boardEpoch[game];
      this.updateBoard(game,{status:'shared',records:this.sanitizeScoreList(receipt.entries).slice(0,10)});
      return {scope:'shared',rank:receipt.rank};
    } catch {
      return {scope:'unsaved',rank:0,error:'サーバーでの保存を確認できませんでした。通信を確認して再度お試しください。'};
    }
  }

  getHighScore(gameType: GameType): number {
    const scores = this.scores()[gameType];
    return scores.length > 0 ? scores[0].score : 0;
  }

  getBestScore(gameType: GameType): number {
    return this.getHighScore(gameType);
  }

  isHighScore(gameType: GameType, score: number): boolean {
    const scores = this.scores()[gameType];
    if (scores.length < MAX_RANKINGS) return true;
    return score > scores[scores.length - 1].score;
  }

  clearScores(gameType: GameType): void {
    this.scores.update(scores => ({
      ...scores,
      [gameType]: []
    }));
    this.saveScores();
  }
}
