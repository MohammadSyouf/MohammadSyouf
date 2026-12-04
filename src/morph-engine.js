// Morphing engine: hands every particle a new target and a trajectory to it.
//
// Pairing: particles and targets are each sorted along the same 1-D key (a Hilbert curve,
// x, y, angle or radius) and matched rank for rank. Neighbours stay neighbours, so the
// characters flow as coordinated streams instead of crossing at random.
// Timing: departures are staggered by position (a sweep, a radial wave, or scattered), so
// a structure dissolves gradually rather than switching.

import { KIND } from './particle-engine.js';
import { clamp, hilbert, mod } from './util.js';

const SHIFT = 65536; // keys are packed as key * SHIFT + index into one Float64 for a native sort

function keyOf(kind, x, y, env) {
  const { W, H } = env;
  switch (kind) {
    case 'x':
      return Math.round(clamp((x / W + 0.5) / 2, 0, 1) * 1048575) + (Math.round(clamp(y / H, 0, 1) * 15));
    case 'y':
      return Math.round(clamp((y / H + 0.5) / 2, 0, 1) * 1048575);
    case 'angle':
      return Math.round(((Math.atan2(y - H / 2, x - W / 2) + Math.PI) / (2 * Math.PI)) * 1048575);
    case 'radius':
      return Math.round(clamp(Math.hypot(x - W / 2, y - H / 2) / Math.hypot(W, H), 0, 1) * 1048575);
    default: {
      const s = Math.max(W, H);
      const hx = clamp(Math.floor((x / s) * 256), 0, 255);
      const hy = clamp(Math.floor((y / s) * 256), 0, 255);
      return hilbert(256, hx, hy);
    }
  }
}

function delayKey(kind, x, y, env, rng) {
  const { W, H } = env;
  const rmax = Math.hypot(W, H) / 2;
  switch (kind) {
    case 'x':
      return clamp(x / W, 0, 1);
    case '-x':
      return clamp(1 - x / W, 0, 1);
    case 'y':
      return clamp(y / H, 0, 1);
    case 'radial-in':
      return clamp(1 - Math.hypot(x - W / 2, y - H / 2) / rmax, 0, 1);
    case 'radial-out':
      return clamp(Math.hypot(x - W / 2, y - H / 2) / rmax, 0, 1);
    default:
      return rng();
  }
}

export class MorphEngine {
  constructor(engine, rng) {
    this.engine = engine;
    this.rng = rng;
    const n = engine.maxN;
    this.pk = new Float64Array(n);
    this.tk = new Float64Array(n);
    this.tx = new Float32Array(n);
    this.ty = new Float32Array(n);
    this.src = new Uint32Array(n); // target index -> source table entry
    this.p4 = new Float32Array(4);
  }

  // Sends the first `count` particles to the targets of `built`, starting at time t.
  // Particles from count to loopCount fade out where they are.
  morph(built, params, t, count) {
    const E = this.engine;
    const F = E.field;
    const env = E.env;
    const rng = this.rng;
    const cur = E.beginTransition(t);
    cur.state = built;
    const prevLoop = E.loopCount;
    E.count = count;
    E.loopCount = Math.max(prevLoop, count);

    const S = built.staticTargets;
    const Fl = built.flowTargets;
    const nS = S.count;
    const nP = Fl.count;
    const nU = Math.max(0, count - nS - nP);
    const total = nS + nP + nU;
    const tx = this.tx;
    const ty = this.ty;
    const src = this.src;
    const p4 = this.p4;

    // Target positions now (for pairing).
    let j = 0;
    for (let i = 0; i < nS; i++, j++) {
      tx[j] = S.x[i];
      ty[j] = S.y[i];
      src[j] = i;
    }
    for (let i = 0; i < nP; i++, j++) {
      built.paths[Fl.path[i]].eval(mod(Fl.s0[i] + Fl.speed[i] * t, 1), p4);
      tx[j] = p4[0] + p4[2] * Fl.lateral[i];
      ty[j] = p4[1] + p4[3] * Fl.lateral[i];
      src[j] = i;
    }
    for (let i = 0; i < nU; i++, j++) {
      const slot = F.order[i % F.count];
      tx[j] = F.wrappedX(slot, t);
      ty[j] = F.y[slot];
      src[j] = slot;
    }

    const pk = this.pk.subarray(0, count);
    const tk = this.tk.subarray(0, total);
    for (let i = 0; i < count; i++) pk[i] = keyOf(params.key, E.x[i], E.y[i], env) * SHIFT + i;
    for (let i = 0; i < total; i++) tk[i] = keyOf(params.key, tx[i], ty[i], env) * SHIFT + i;
    pk.sort();
    tk.sort();

    const T = params.duration;
    const stagger = params.stagger;
    let end = t;
    for (let r = 0; r < count; r++) {
      const i = pk[r] % SHIFT;
      const tj = tk[r] % SHIFT;
      const si = src[tj];
      // timing
      const dk = delayKey(params.delayKey, E.x[i], E.y[i], env, rng);
      const d = stagger * T * (0.82 * dk + 0.18 * rng());
      const du = (1 - stagger) * T * (0.78 + 0.22 * rng());
      E.delay[i] = d;
      E.dur[i] = du;
      E.arc[i] = params.arc * (rng() < 0.5 ? -1 : 1) * (0.4 + 0.6 * rng());
      const tS = t + d + du;
      if (tS > end) end = tS;
      cur.group[i] = 0;
      cur.pulse[i] = 0;
      cur.phase[i] = 0;
      if (tj < nS) {
        cur.kind[i] = KIND.STATIC;
        cur.a[i] = S.x[si];
        cur.c[i] = S.y[si];
        cur.base[i] = S.base[si];
        cur.tint[i] = S.tint[si];
        cur.mix[i] = S.mix[si];
        cur.pulse[i] = S.pulse[si];
        cur.phase[i] = S.phase[si];
        cur.group[i] = S.group[si];
        E.ch[i] = rng() < 0.3 + 0.45 * S.base[si] ? 0 : 1;
      } else if (tj < nS + nP) {
        cur.kind[i] = KIND.PATH;
        cur.a[i] = Fl.path[si];
        cur.c[i] = Fl.speed[si];
        // offset chosen so the particle is inside the path (0..1) at the moment it arrives
        const raw = Fl.s0[si] + Fl.speed[si] * tS;
        cur.b[i] = Fl.s0[si] + (mod(raw, 1) - raw);
        cur.d[i] = Fl.lateral[si];
        cur.base[i] = Fl.base[si];
        cur.tint[i] = Fl.tint[si];
        cur.mix[i] = Fl.mix[si];
        cur.pulse[i] = Fl.pulse[si];
        E.ch[i] = rng() < 0.5 ? 0 : 1;
      } else {
        cur.kind[i] = KIND.UNIVERSE;
        cur.a[i] = si;
        // offset chosen so the slot is in its wrapped range at the moment of arrival
        const raw = F.x0[si] + F.v[si] * tS;
        cur.b[i] = F.wrappedX(si, tS) - raw;
        cur.base[i] = built.universe ? 1 : built.ambient;
        cur.tint[i] = F.tint[si];
        cur.mix[i] = F.mix[si];
        E.ch[i] = rng() < 0.5 ? 0 : 1;
      }
    }
    // Particles leaving the artwork (density lowered): fade where they are.
    for (let i = count; i < E.loopCount; i++) {
      cur.kind[i] = KIND.FROZEN;
      cur.a[i] = E.x[i];
      cur.c[i] = E.y[i];
      cur.base[i] = 0;
      E.delay[i] = 0;
      E.dur[i] = T * 0.6;
    }
    E.trans.swirl = params.swirl ?? 0;
    E.trans.dissolve = params.dissolve ?? 0;
    E.trans.end = Math.max(end, t + T * 0.6);
    E.flipRate = built.activity;
  }
}
