// The binary universe: rows of binary text scrolling like ticker tapes at different speeds,
// grouped into bands, with words and gaps. Their brightness is read from a slow, organic
// intensity field, so the field itself is a typographic halftone that the text moves through.
// The same slots form the faint ambient field behind every other structure.

import { smoothstep } from './util.js';

export class UniverseField {
  constructor(env, count, rng, noise, cfg) {
    this.env = env;
    this.noise = noise;
    const { W, H, cellW, cellH, rows, oy } = env;
    const m = cellW * 6;
    this.m = m;
    this.Wd = W + 2 * m;
    this.left = -m;
    this.right = W + m;
    this.W = W;
    this.H = H;
    this.inv = 1 / env.minDim;
    this.cx = (W / 2) * this.inv;
    this.cy = (H / 2) * this.inv;
    this.fadeIn = cellW * 4;

    const cap = Math.floor(this.Wd / cellW);
    const x0 = (this.x0 = new Float32Array(count));
    const y = (this.y = new Float32Array(count));
    const v = (this.v = new Float32Array(count));
    const base = (this.base = new Float32Array(count));
    const tint = (this.tint = new Uint8Array(count));
    const mix = (this.mix = new Uint8Array(count));

    // Bands of rows that share a direction; density varies band to band.
    const rowW = new Float32Array(rows);
    const rowV = new Float32Array(rows);
    const rowB = new Float32Array(rows);
    let r = 0;
    let dir = rng() < 0.5 ? -1 : 1;
    while (r < rows) {
      const size = 2 + Math.floor(rng() * 6);
      const bandSpeed = cellW * (0.5 + 2.6 * rng());
      const bandDensity = 0.25 + Math.pow(noise.n2(r * 0.07 + 3.3, 1.7), 1.4) * 1.2;
      for (let k = 0; k < size && r < rows; k++, r++) {
        rowV[r] = dir * bandSpeed * (0.85 + 0.3 * rng());
        rowW[r] = bandDensity * (0.7 + 0.6 * rng());
        rowB[r] = 0.72 + 0.28 * rng();
      }
      dir = -dir;
    }
    let sumW = 0;
    for (let i = 0; i < rows; i++) sumW += rowW[i];
    const perRow = new Int32Array(rows);
    let assigned = 0;
    for (let i = 0; i < rows; i++) {
      perRow[i] = Math.min(cap, Math.floor((count * rowW[i]) / sumW));
      assigned += perRow[i];
    }
    for (let i = 0; assigned < count; i = (i + 1) % rows) {
      if (perRow[i] < cap) {
        perRow[i]++;
        assigned++;
      }
    }

    // Within a row: choose slots by a clustered score so the text breaks into words.
    const score = new Float32Array(cap);
    const order = new Uint32Array(cap);
    let s = 0;
    for (let row = 0; row < rows; row++) {
      const k = perRow[row];
      if (!k) continue;
      for (let c = 0; c < cap; c++) {
        score[c] = 0.62 * noise.n2(c * 0.13 + row * 3.71, row * 0.5) + 0.38 * rng();
        order[c] = c;
      }
      order.sort((a, b) => score[a] - score[b]);
      const yy = oy + (row + 0.5) * cellH;
      for (let q = 0; q < k && s < count; q++, s++) {
        const c = order[q];
        x0[s] = -m + (c + 0.5) * cellW;
        y[s] = yy;
        v[s] = rowV[row];
        base[s] = rowB[row];
        const h = rng();
        if (h < cfg.greenSlots) {
          tint[s] = 3;
          mix[s] = 2;
        } else if (h < cfg.greenSlots + cfg.accentRows) {
          tint[s] = 1;
          mix[s] = 1;
        }
      }
    }
    this.count = count;

    // A fixed random order of slots: the first k are used when only k slots are needed,
    // which keeps a sparse ambient field evenly spread.
    this.order = new Uint32Array(count);
    for (let i = 0; i < count; i++) this.order[i] = i;
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = this.order[i];
      this.order[i] = this.order[j];
      this.order[j] = t;
    }
  }

  // Wrapped x of slot j at time t (in [left, right)).
  wrappedX(j, t) {
    const raw = this.x0[j] + this.v[j] * t;
    return ((((raw - this.left) % this.Wd) + this.Wd) % this.Wd) + this.left;
  }

  // The field's brightness at (x, y, t).
  intensity(x, y, t) {
    const nx = x * this.inv;
    const ny = y * this.inv;
    const n = this.noise.fbm2(nx * 2.1 + t * 0.022, ny * 2.9 - t * 0.013);
    const dx = nx - this.cx;
    const dy = (ny - this.cy) * 1.25;
    const r = Math.sqrt(dx * dx + dy * dy);
    const wave = 0.5 + 0.5 * Math.cos(r * 15 - t * 0.55 + n * 5);
    // folded noise makes long bright ribbons, like light on silk
    const w = this.noise.n2(nx * 1.3 - t * 0.03 + n * 1.6, ny * 2.2 + t * 0.018 + n * 1.2);
    const ridge = 1 - Math.abs(2 * w - 1);
    const v = 0.3 * n + 0.24 * wave * n + 0.7 * ridge * ridge;
    const I = smoothstep(0.2, 0.86, v);
    let fade = 1;
    if (x < this.fadeIn) fade = smoothstep(-this.fadeIn * 0.5, this.fadeIn, x);
    else if (x > this.W - this.fadeIn) fade = smoothstep(this.W + this.fadeIn * 0.5, this.W - this.fadeIn, x);
    return (0.05 + 0.95 * I) * fade;
  }
}
