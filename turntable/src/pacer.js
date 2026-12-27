/* pacer.js — keeps the view smooth and cheap on a GPU it has to share.

   Two levers. Frame rate: full speed only while something is being handled or
   is on the move, 30 fps while a record just spins. Resolution: stepped down
   when frames arrive late, and back up, more cautiously each time, when there
   is room again. */

const STEPS = [1, 0.85, 0.7, 0.55];

export class Pacer {
  constructor(onScale) {
    this.onScale = onScale;
    this.level = 0;
    this.late = 0; this.good = 0; this.patience = 6;
    this.busyUntil = performance.now() + 4000;
    this.lastDraw = 0;
    this.wasFast = false;
  }

  wake(ms = 2500) { this.busyUntil = Math.max(this.busyUntil, performance.now() + ms); }

  /* Is it time to draw? Returns false to skip this display refresh. */
  due(now, moving) {
    this.fast = moving || now < this.busyUntil;
    if (!this.fast && now - this.lastDraw < 31) return false;
    const gap = now - this.lastDraw;
    this.lastDraw = now;
    if (this.fast && this.wasFast && gap < 250) this.judge(gap);
    this.wasFast = this.fast;
    return true;
  }

  judge(gap) {
    if (gap > 24) { this.late += gap; this.good = 0; }
    else { this.late = Math.max(0, this.late - gap * 0.5); this.good += gap; }
    if (this.late > 450 && this.level < STEPS.length - 1) {
      this.level++; this.patience = Math.min(120, this.patience * 2); this.apply();
    } else if (this.good > this.patience * 1000 && this.level > 0) {
      this.level--; this.apply();
    }
  }

  apply() { this.late = this.good = 0; this.onScale(STEPS[this.level]); }
}
