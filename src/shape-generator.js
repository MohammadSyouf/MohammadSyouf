// Shape construction engine.
//
// A shape is described by invisible guides: grey-level "layers" drawn with Canvas 2D at the
// resolution of the character grid (one pixel per character cell), and polylines that
// particles flow along. Nothing drawn here is ever shown. The guide is read back as an
// intensity per cell, and particles are placed on cells by ordered dithering:
// bright cells get a character with high probability and high brightness, dim cells are
// sparse and faint. The visible picture exists only as binary characters.

import { clamp, ign, hash2 } from './util.js';

export const TINT = { base: 0, cyan: 1, blue: 2, green: 3, amber: 4, rose: 5 };
export const PULSE = { none: 0, signal: 1, outward: 2, sweep: 3, blink: 4 };

// ----------------------------------------------------------------------------------------
// Paths: polylines resampled to equal arc length, with normals, for flowing particles.

export class Path {
  constructor(points, { fade = true } = {}) {
    const n = points.length >> 1;
    const cum = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const dx = points[2 * i] - points[2 * i - 2];
      const dy = points[2 * i + 1] - points[2 * i - 1];
      cum[i] = cum[i - 1] + Math.hypot(dx, dy);
    }
    const len = cum[n - 1] || 1;
    const M = clamp(Math.round(len / 2), 64, 4096);
    this.M = M;
    this.length = len;
    this.fade = fade;
    this.px = new Float32Array(M);
    this.py = new Float32Array(M);
    this.nx = new Float32Array(M);
    this.ny = new Float32Array(M);
    let seg = 1;
    for (let k = 0; k < M; k++) {
      const d = (k / (M - 1)) * len;
      while (seg < n - 1 && cum[seg] < d) seg++;
      const d0 = cum[seg - 1];
      const d1 = cum[seg];
      const t = d1 > d0 ? (d - d0) / (d1 - d0) : 0;
      const x0 = points[2 * seg - 2];
      const y0 = points[2 * seg - 1];
      const x1 = points[2 * seg];
      const y1 = points[2 * seg + 1];
      this.px[k] = x0 + (x1 - x0) * t;
      this.py[k] = y0 + (y1 - y0) * t;
    }
    for (let k = 0; k < M; k++) {
      const a = Math.max(0, k - 1);
      const b = Math.min(M - 1, k + 1);
      let tx = this.px[b] - this.px[a];
      let ty = this.py[b] - this.py[a];
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      this.nx[k] = -ty;
      this.ny[k] = tx;
    }
  }

  // Writes position and normal at arc fraction s (clamped) into out[0..3].
  eval(s, out) {
    const f = clamp(s, 0, 1) * (this.M - 1);
    const i = Math.min(this.M - 2, Math.floor(f));
    const t = f - i;
    out[0] = this.px[i] + (this.px[i + 1] - this.px[i]) * t;
    out[1] = this.py[i] + (this.py[i + 1] - this.py[i]) * t;
    out[2] = this.nx[i];
    out[3] = this.ny[i];
  }
}

// Polyline helpers for shape modules.
export function cubic(p0, p1, p2, p3, n, out = []) {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    out.push(a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]);
  }
  return out;
}

// ----------------------------------------------------------------------------------------
// Raster: draws each guide layer at grid resolution and keeps the brightest per cell.

export class ShapeRaster {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  rasterize(env, layers) {
    const { cols, rows, cellW, cellH, ox, oy } = env;
    const n = cols * rows;
    const cv = this.canvas;
    if (cv.width !== cols || cv.height !== rows) {
      cv.width = cols;
      cv.height = rows;
    }
    const ctx = this.ctx;
    const I = new Float32Array(n);
    const owner = new Int16Array(n).fill(-1);
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, cols, rows);
      // CSS pixels -> cells: one canvas pixel per character cell.
      ctx.setTransform(1 / cellW, 0, 0, 1 / cellH, -ox / cellW, -oy / cellH);
      ctx.save();
      layer.draw(ctx, env);
      ctx.restore();
      const data = ctx.getImageData(0, 0, cols, rows).data;
      const gain = layer.gain ?? 1;
      for (let c = 0, k = 0; c < n; c++, k += 4) {
        const v = ((data[k] * data[k + 3]) / 65025) * gain;
        if (v > I[c] + 1e-3) {
          I[c] = v > 1 ? 1 : v;
          owner[c] = li;
        }
      }
    }
    return { I, owner };
  }
}

// ----------------------------------------------------------------------------------------
// Dithered sampling of the raster into static targets.

function sampleStatic(env, raster, layers, budget, cfg) {
  const { cols, rows, cellW, cellH, ox, oy } = env;
  const { I, owner } = raster;
  const n = cols * rows;
  const gamma = cfg.gamma;
  const Ig = new Float32Array(n);
  const thr = new Float32Array(n);
  let candidates = 0;
  for (let c = 0; c < n; c++) {
    const v = I[c] < 0.035 ? 0 : Math.pow(I[c], gamma);
    Ig[c] = v;
    if (v > 0) candidates++;
    const col = c % cols;
    const row = (c / cols) | 0;
    thr[c] = ign(col, row);
  }
  const count = (a) => {
    let k = 0;
    for (let c = 0; c < n; c++) if (Ig[c] > 0 && thr[c] < a * Ig[c]) k++;
    return k;
  };
  const want = Math.min(budget, candidates);
  // Scale occupancy so the shape uses its budget, without over-filling past maxDensity.
  let lo = 0;
  let hi = cfg.maxDensity;
  if (count(hi) <= want) lo = hi;
  else {
    for (let it = 0; it < 22; it++) {
      const mid = (lo + hi) / 2;
      if (count(mid) > want) hi = mid;
      else lo = mid;
    }
  }
  const a = lo;
  const k = count(a);
  const out = {
    count: k,
    x: new Float32Array(k),
    y: new Float32Array(k),
    base: new Float32Array(k),
    tint: new Uint8Array(k),
    mix: new Uint8Array(k),
    pulse: new Uint8Array(k),
    phase: new Float32Array(k),
    group: new Uint8Array(k),
  };
  let j = 0;
  for (let c = 0; c < n; c++) {
    if (!(Ig[c] > 0 && thr[c] < a * Ig[c])) continue;
    const col = c % cols;
    const row = (c / cols) | 0;
    const x = ox + (col + 0.5) * cellW;
    const y = oy + (row + 0.5) * cellH;
    const layer = layers[owner[c]];
    out.x[j] = x;
    out.y[j] = y;
    out.base[j] = 0.16 + 0.84 * Math.pow(I[c], 0.85);
    out.tint[j] = layer.tint ?? 0;
    out.mix[j] = layer.tint ? (layer.mix ?? 2) : 0;
    out.pulse[j] = layer.pulse ?? 0;
    out.phase[j] = layer.phase ? layer.phase(x, y) : 0;
    out.group[j] = layer.group ?? 0;
    j++;
  }
  return out;
}

// ----------------------------------------------------------------------------------------
// Flow targets: particles laid along paths in lanes, like lines of text that follow a curve.

function samplePaths(env, flows, budget) {
  const { cellW, cellH } = env;
  let want = 0;
  for (const f of flows) want += Math.floor(f.path.length / cellW) * f.lanes * f.fill;
  const scale = want > budget ? budget / want : 1;
  const tmp = [];
  flows.forEach((f, pi) => {
    const L = f.path.length;
    const slots = Math.floor(L / cellW);
    const fill = f.fill * scale;
    const speed = f.speed / L; // arc fraction per second
    for (let lane = 0; lane < f.lanes; lane++) {
      const lateral = (lane - (f.lanes - 1) / 2) * cellH * (f.laneGap ?? 1);
      for (let j = 0; j < slots; j++) {
        if (hash2(j * 7 + pi * 131, lane * 17 + pi) >= fill) continue;
        const s0 = (j + (lane % 2) * 0.5) / slots;
        let b = f.base;
        if (f.dash) {
          const u = (((s0 * L) / f.dash.period + (f.dash.offset ?? 0)) % 1 + 1) % 1;
          b *= u < f.dash.duty ? 1 : f.dash.low;
        }
        if (f.profile) b *= 1 - f.profile * Math.abs(lateral) / (cellH * Math.max(1, f.lanes / 2));
        tmp.push(pi, s0, speed, lateral, b, f.tint ?? 0, f.tint ? (f.mix ?? 2) : 0, f.pulse ?? 0);
      }
    }
  });
  const k = tmp.length / 8;
  const out = {
    count: k,
    path: new Uint16Array(k),
    s0: new Float32Array(k),
    speed: new Float32Array(k),
    lateral: new Float32Array(k),
    base: new Float32Array(k),
    tint: new Uint8Array(k),
    mix: new Uint8Array(k),
    pulse: new Uint8Array(k),
  };
  for (let i = 0; i < k; i++) {
    const o = i * 8;
    out.path[i] = tmp[o];
    out.s0[i] = tmp[o + 1];
    out.speed[i] = tmp[o + 2];
    out.lateral[i] = tmp[o + 3];
    out.base[i] = tmp[o + 4];
    out.tint[i] = tmp[o + 5];
    out.mix[i] = tmp[o + 6];
    out.pulse[i] = tmp[o + 7];
  }
  return out;
}

const EMPTY_STATIC = { count: 0 };
const EMPTY_PATHS = { count: 0 };

// Builds a shape definition into particle targets for `count` particles.
export function buildState(name, def, env, count, raster, cfg) {
  const shapeBudget = Math.floor(count * cfg.shapeShare);
  if (def.universe) {
    return {
      name, universe: true, ambient: 1, activity: def.activity ?? 0.25,
      I: null, paths: [], flowTargets: EMPTY_PATHS, staticTargets: EMPTY_STATIC, transform: null,
    };
  }
  const flows = def.flows ?? [];
  const flowTargets = flows.length
    ? samplePaths(env, flows, Math.floor(shapeBudget * (def.flowShare ?? 0.45)))
    : EMPTY_PATHS;
  const layers = def.layers ?? [];
  const r = layers.length ? raster.rasterize(env, layers) : { I: new Float32Array(env.cols * env.rows), owner: null };
  const staticTargets = layers.length
    ? sampleStatic(env, r, layers, shapeBudget - flowTargets.count, cfg)
    : EMPTY_STATIC;
  // Guide intensity used to keep the ambient field out of the structure; flows add to it lightly.
  return {
    name,
    universe: false,
    ambient: def.ambient ?? 0.17,
    activity: def.activity ?? 0.2,
    I: r.I,
    paths: flows.map((f) => f.path),
    flowTargets,
    staticTargets,
    transform: def.transform ?? null,
  };
}
