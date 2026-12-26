import { Injectable, signal } from '@angular/core';

export type Venue = 'night' | 'school';
const PARK_KEY = 'hachinishi.game.venue.v1';
const SOUND_KEY = 'hachinishi.game.sound.v1';

function load(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* In-memory settings still work. */ }
}

@Injectable({ providedIn: 'root' })
export class GameSettings {
  readonly venue = signal<Venue>(load(PARK_KEY) === 'school' ? 'school' : 'night');
  readonly sound = signal(load(SOUND_KEY) !== 'off');

  chooseVenue(value: Venue) {
    this.venue.set(value);
    save(PARK_KEY, value);
  }

  toggleSound() {
    this.sound.update(on => !on);
    save(SOUND_KEY, this.sound() ? 'on' : 'off');
  }
}
