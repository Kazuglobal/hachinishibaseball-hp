import { Injectable, signal } from '@angular/core';
import { UNIFORMS, type HomeUniform } from './uniform-preference';

export type SelectableVenue = 'koshien' | 'school';
/** Retain the original fence geometry only when replaying old games. */
export type Venue = SelectableVenue | 'night';
const PARK_KEY = 'hachinishi.game.venue.v1';
const UNIFORM_KEY = 'hachinishi.game.uniform.v1';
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

function preferredUniform(): HomeUniform {
  const saved = load(UNIFORM_KEY);
  if (saved === 'pinstripe') save(UNIFORM_KEY, 'classic-pinstripe');
  return UNIFORMS.find(kit => kit.id === saved)?.id ?? 'classic-pinstripe';
}

@Injectable({ providedIn: 'root' })
export class GameSettings {
  readonly venue = signal<SelectableVenue>(preferredVenue());
  readonly uniform = signal<HomeUniform>(preferredUniform());
  readonly sound = signal(load(SOUND_KEY) !== 'off');

  chooseVenue(value: SelectableVenue) {
    this.venue.set(value);
    save(PARK_KEY, value);
  }

  chooseUniform(value: HomeUniform) {
    this.uniform.set(value);
    save(UNIFORM_KEY, value);
  }

  toggleSound() {
    this.sound.update(on => !on);
    save(SOUND_KEY, this.sound() ? 'on' : 'off');
  }
}
