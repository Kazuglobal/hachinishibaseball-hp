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
export type ScoreReceipt = {scope:'shared'|'device'|'unsaved';rank:number};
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

  board(_game: GameType): Board {
    return {status:'device',records:[]};
  }

  refreshBoard(_game: GameType): Promise<void> {
    return Promise.resolve();
  }

  async publishScore(game: GameType, nickname: string, score: number, runId?: string): Promise<ScoreReceipt> {
    const localRank=this.addScore(game,nickname,score,runId);
    try {
      if(localRank>0 && this.sanitizeScoreList(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')?.[game])
          .some(s=>s.runId===runId && s.nickname===nickname && s.score===score)) {
        return {scope:'device',rank:localRank};
      }
    } catch { /* unavailable browser storage */ }
    return {scope:'unsaved',rank:0};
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
