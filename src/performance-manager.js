// Chooses the particle budget and rendering resolution for the device, watches the frame
// time, and steps quality down (first resolution, then particle count) if frames run slow.

export class PerformanceManager {
  constructor(settings) {
    this.s = settings;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const small = Math.min(screen.width, screen.height) < 700;
    if (cores >= 8 && mem >= 8 && !coarse) this.tier = 'high';
    else if ((cores <= 4 && mem <= 4) || (coarse && small)) this.tier = 'low';
    else this.tier = 'mid';
    this.qualityScale = 1; // reduced when frames are slow
    this.dprCap = settings.render.maxDpr * (this.tier === 'low' ? 0.75 : 1);
    this.ema = 16.7;
    this.slowFor = 0;
    this.sinceChange = 0;
    this.warmup = 2.5;
  }

  dpr() {
    return Math.max(1, Math.min(window.devicePixelRatio || 1, this.dprCap));
  }

  particleCount(env, densityFactor) {
    const P = this.s.particles;
    const n = env.cols * env.rows * P.fill * densityFactor * this.qualityScale;
    return Math.round(Math.max(P.min, Math.min(P.max[this.tier] * densityFactor, n)));
  }

  // Feed one frame; returns 'dpr', 'count' or null when a quality step is needed.
  sample(frameMs, dt) {
    if (frameMs > 250) return null; // tab switch or stall: ignore
    this.ema += (frameMs - this.ema) * 0.05;
    this.sinceChange += dt;
    if (this.sinceChange < this.warmup) return null;
    this.slowFor = this.ema > 26 ? this.slowFor + dt : 0;
    if (this.slowFor < 2.5) return null;
    this.slowFor = 0;
    this.sinceChange = 0;
    this.ema = 16.7;
    if (this.dprCap > 1 && (window.devicePixelRatio || 1) > 1) {
      this.dprCap = Math.max(1, this.dprCap - 0.5);
      return 'dpr';
    }
    if (this.qualityScale > 0.4) {
      this.qualityScale *= 0.78;
      return 'count';
    }
    return null;
  }
}
