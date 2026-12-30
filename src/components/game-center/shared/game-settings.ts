import { Injectable, signal } from '@angular/core';

export type SelectableVenue = 'koshien' | 'school';
/** Retain the original fence geometry only when replaying old games. */
export type Venue = SelectableVenue | 'night';
const PARK_KEY = 'hachinishi.game.venue.v1';
const SOUND_KEY = 'hachinishi.game.sound.v1';

function load(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* In-memory settings still work. */ }
}

function preferredVenue(): SelectableVenue {
  const saved = load(PARK_KEY);
  return saved === 'night' || saved === 'koshien' ? 'koshien' : 'school';
}

@Injectable({ providedIn: 'root' })
export class GameSettings {
  readonly venue = signal<SelectableVenue>(preferredVenue());
  readonly sound = signal(load(SOUND_KEY) !== 'off');

  chooseVenue(value: SelectableVenue) {
    this.venue.set(value);
    save(PARK_KEY, value);
  }

  toggleSound() {
    this.sound.update(on => !on);
    save(SOUND_KEY, this.sound() ? 'on' : 'off');
  }
}
