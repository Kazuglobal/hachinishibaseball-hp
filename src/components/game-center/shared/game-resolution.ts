type Moment = 'setup' | 'delivery' | 'field';

/** Adjust only the drawing buffer. CSS pixels, camera projection, game
 * clocks and hit testing stay unchanged. Never resize during a delivery. */
export class GameResolution {
  private elapsed = 0;
  private readonly delays: number[] = [];
  private limited = false;

  /** Called once per display callback, before any deliberate idle throttling.
   * Ignore isolated stalls (loading a tab or resuming from the background). */
  sample(ms: number, moment: Moment): boolean {
    if (ms <= 0) return false;
    // One long stall counts once. Consecutive frames above 100 ms must
    // still trigger a reduction even when fewer than ten frames fit in 1s.
    this.elapsed += Math.min(100, ms);
    if (ms > 23) {
      if (this.delays.length === 3) this.delays.shift();
      this.delays.push(this.elapsed);
    }
    if (moment === 'delivery') return false;
    // Three late frames within a third of a second can be spread out,
    // especially while both players first move into the stride.
    const last = this.delays[this.delays.length - 1] ?? 0;
    if (!this.limited && this.delays.length === 3 && this.elapsed - this.delays[0] <= 330) {
      this.limited = true;
    } else if (this.limited && moment === 'setup' && this.elapsed - last >= 3000) {
      this.limited = false;
    } else {
      return false;
    }
    this.delays.length = this.elapsed = 0;
    return true;
  }

  density(width: number, height: number, device: number): number {
    const full = Math.min(2, device || 1);
    if (!this.limited) return full;
    // A phone-sized field keeps more than one sample per logical pixel.
    const floor = Math.min(1, .85 * full);
    return Math.min(full, Math.max(floor, Math.sqrt(210000 / (width * height))));
  }

  resize(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
    const canvas = ctx.canvas;
    const scale = this.density(width, height, window.devicePixelRatio);
    const w = Math.max(1, Math.trunc(width * scale));
    const h = Math.max(1, Math.trunc(height * scale));
    const changed = canvas.width !== w || canvas.height !== h;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
    return changed;
  }
}
