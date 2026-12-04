// Binary particle engine.
//
// Every visible character is one particle with its own position, velocity, brightness,
// glyph (0 or 1), colour, target and transition timing. Data is kept in typed arrays
// (structure of arrays) so the frame loop allocates nothing.
//
// Each particle holds two targets: the one it is leaving (prev) and the one it is moving to
// (cur). Both are functions of time (a grid cell that may sway, a slot in a scrolling row of
// the binary field, a point flowing along a path), so a particle keeps its old motion until
// its own delayed departure, then travels along a bowed, eased trajectory to a target that
// is itself moving. On top of that, a damped spring carries a velocity/acceleration offset
// (the pointer pushes characters aside and they settle back).

import { TAU, mod, smootherstep } from './util.js';

export const KIND = { FROZEN: 0, STATIC: 1, UNIVERSE: 2, PATH: 3 };

class Bank {
  constructor(n) {
    this.kind = new Uint8Array(n);
    this.a = new Float32Array(n); // STATIC/FROZEN x | UNIVERSE slot | PATH index
    this.b = new Float64Array(n); // UNIVERSE x offset | PATH s offset (wrap bookkeeping)
    this.c = new Float32Array(n); // STATIC/FROZEN y | PATH speed (arc fraction / s)
    this.d = new Float32Array(n); // PATH lateral offset
    this.base = new Float32Array(n);
    this.tint = new Uint8Array(n);
    this.mix = new Uint8Array(n);
    this.pulse = new Uint8Array(n);
    this.phase = new Float32Array(n);
    this.group = new Uint8Array(n);
    this.state = null;
  }
}

function makeTf() {
  return { on: false, cx: 0, cy: 0, cos: 1, sin: 0, dx: 0, dy: 0 };
}

export class ParticleEngine {
  constructor(maxN, rng, motion) {
    this.maxN = maxN;
    this.rng = rng;
    this.motion = motion;
    // Live state
    this.x = new Float32Array(maxN); // position without pointer offset
    this.y = new Float32Array(maxN);
    this.b = new Float32Array(maxN); // brightness
    this.ox = new Float32Array(maxN); // spring offset
    this.oy = new Float32Array(maxN);
    this.vx = new Float32Array(maxN); // spring velocity
    this.vy = new Float32Array(maxN);
    this.ch = new Uint8Array(maxN); // 0 -> '0', 1 -> '1'
    this.tintNow = new Uint8Array(maxN);
    this.mixNow = new Uint8Array(maxN);
    // Output for the renderer
    this.rx = new Float32Array(maxN);
    this.ry = new Float32Array(maxN);
    this.variant = new Uint8Array(maxN);
    // Transition timing
    this.delay = new Float32Array(maxN);
    this.dur = new Float32Array(maxN).fill(1);
    this.arc = new Float32Array(maxN);
    this.prev = new Bank(maxN);
    this.cur = new Bank(maxN);
    this.t0 = -1e9;
    this.trans = { swirl: 0, dissolve: 0, end: -1e9 };
    this.count = 0; // particles that belong to the artwork
    this.loopCount = 0; // particles still drawn (includes ones fading out)
    this.field = null;
    this.env = null;
    this.flipRate = 0.2;
    this.pointer = { x: 0, y: 0, active: false };
    this.tfC = makeTf();
    this.tfP = makeTf();
    this._p = new Float32Array(4);
    // scratch outputs of evalTarget
    this._x = 0;
    this._y = 0;
    this._b = 0;
    this._t = 0;
    this._m = 0;
  }

  setEnv(env, field) {
    this.env = env;
    this.field = field;
  }

  // Puts every particle where it is now, as a frozen target, settled.
  freezeAll() {
    const bank = this.cur;
    for (let i = 0; i < this.maxN; i++) {
      bank.kind[i] = KIND.FROZEN;
      bank.a[i] = this.x[i];
      bank.c[i] = this.y[i];
      bank.base[i] = i < this.loopCount ? this.b[i] : 0;
      bank.tint[i] = this.tintNow[i];
      bank.mix[i] = this.mixNow[i];
      bank.group[i] = 0;
      bank.pulse[i] = 0;
    }
    bank.state = null;
    this.t0 = -1e9;
  }

  // Starts a new transition at time t: the current targets become the ones being left.
  // A particle still travelling is frozen where it is, so nothing jumps.
  beginTransition(t) {
    const old = this.cur;
    for (let i = 0; i < this.maxN; i++) {
      if (t < this.t0 + this.delay[i] + this.dur[i]) {
        old.kind[i] = KIND.FROZEN;
        old.a[i] = this.x[i];
        old.c[i] = this.y[i];
        old.base[i] = i < this.loopCount ? this.b[i] : 0;
        old.tint[i] = this.tintNow[i];
        old.mix[i] = this.mixNow[i];
        old.group[i] = 0;
        old.pulse[i] = 0;
      }
    }
    this.cur = this.prev;
    this.prev = old;
    this.t0 = t;
    return this.cur;
  }

  // Per-state motion of static targets (the UAV sways a little).
  computeTf(state, t, tf) {
    if (state && state.transform) {
      tf.on = true;
      state.transform(t, tf);
    } else tf.on = false;
  }

  pulseMul(kind, phase, t) {
    switch (kind) {
      case 1: {
        // signal: short packets travelling along wires (phase = distance)
        const u = mod(phase * 0.0032 - t * 0.42, 1);
        const z = (u - 0.5) * 12;
        const g = Math.exp(-z * z);
        if (g > 0.3) {
          this._t = 3;
          this._m = g > 0.65 ? 3 : 2;
        }
        return 0.55 + 1.2 * g;
      }
      case 2: {
        // outward: data leaving the chip along its traces
        const u = mod(phase * 0.0042 - t * 0.33, 1);
        const z = (u - 0.5) * 9;
        const g = Math.exp(-z * z);
        if (g > 0.35) {
          this._t = 1;
          this._m = g > 0.7 ? 3 : 2;
        }
        return 0.72 + 0.8 * g;
      }
      case 3: {
        // sweep: a radar beam turning around the compass (phase = bearing)
        const d = mod(t * 0.8 - phase, TAU);
        return 0.72 + 0.6 * Math.exp(-d * 1.5);
      }
      case 4:
        return 0.72 + 0.28 * Math.sin(t * 2.6 + phase);
      default:
        return 1;
    }
  }

  // Evaluates target i of a bank at time t into this._x/_y/_b/_t/_m.
  evalTarget(bank, i, t, tf, settled) {
    const kind = bank.kind[i];
    this._t = bank.tint[i];
    this._m = bank.mix[i];
    if (kind === KIND.STATIC) {
      let x = bank.a[i];
      let y = bank.c[i];
      if (bank.group[i] && tf.on) {
        const dx = x - tf.cx;
        const dy = y - tf.cy;
        x = tf.cx + dx * tf.cos - dy * tf.sin + tf.dx;
        y = tf.cy + dx * tf.sin + dy * tf.cos + tf.dy;
      }
      this._x = x;
      this._y = y;
      const pk = bank.pulse[i];
      this._b = pk ? bank.base[i] * this.pulseMul(pk, bank.phase[i], t) : bank.base[i];
    } else if (kind === KIND.UNIVERSE) {
      const F = this.field;
      const j = bank.a[i];
      let x = F.x0[j] + F.v[j] * t + bank.b[i];
      if (settled) {
        if (x >= F.right) {
          bank.b[i] -= F.Wd;
          x -= F.Wd;
        } else if (x < F.left) {
          bank.b[i] += F.Wd;
          x += F.Wd;
        }
      }
      const y = F.y[j];
      let b = bank.base[i] * F.base[j] * F.intensity(x, y, t);
      const st = bank.state;
      if (st && st.I) {
        const env = this.env;
        const col = Math.floor((x - env.ox) / env.cellW);
        const row = Math.floor((y - env.oy) / env.cellH);
        if (col >= 0 && col < env.cols && row >= 0 && row < env.rows) {
          const s = st.I[row * env.cols + col] * 2.2;
          b *= s >= 1 ? 0 : 1 - s;
        }
      }
      this._x = x;
      this._y = y;
      this._b = b;
      this._t = F.tint[j];
      this._m = F.mix[j];
    } else if (kind === KIND.PATH) {
      const P = bank.state.paths[bank.a[i]];
      let s = bank.c[i] * t + bank.b[i];
      if (settled && (s >= 1 || s < 0)) {
        const k = Math.floor(s);
        bank.b[i] -= k;
        s -= k;
      }
      const o = this._p;
      P.eval(s, o);
      const d = bank.d[i];
      this._x = o[0] + o[2] * d;
      this._y = o[1] + o[3] * d;
      let b = bank.base[i];
      if (P.fade) {
        const e = s < 0.05 ? s / 0.05 : s > 0.95 ? (1 - s) / 0.05 : 1;
        b *= e < 0 ? 0 : e;
      }
      const pk = bank.pulse[i];
      if (pk) b *= this.pulseMul(pk, bank.phase[i] + s * P.length, t);
      this._b = b;
    } else {
      this._x = bank.a[i];
      this._y = bank.c[i];
      this._b = bank.base[i];
    }
  }

  update(t, dt, colorOn) {
    const n = this.loopCount;
    const { prev, cur, tfC, tfP } = this;
    this.computeTf(cur.state, t, tfC);
    this.computeTf(prev.state, t, tfP);
    const { delay, dur, arc, x, y, b, ox, oy, vx, vy, rx, ry, variant, ch, tintNow, mixNow } = this;
    const env = this.env;
    const ccx = env.W / 2;
    const ccy = env.H / 2;
    const swirl = this.trans.swirl;
    const dissolve = this.trans.dissolve;
    const t0 = this.t0;
    const P = this.pointer;
    const pr = this.motion.pointerRadius;
    const pr2 = pr * pr;
    const pf = this.motion.pointerForce;
    const k = this.motion.spring;
    const c = this.motion.damping;
    const flipP = this.flipRate * dt;
    const rng = this.rng;
    const inTransition = t < this.trans.end;

    for (let i = 0; i < n; i++) {
      let X;
      let Y;
      let B;
      let T;
      let M;
      const p = inTransition ? (t - t0 - delay[i]) / dur[i] : 1;
      if (p >= 1) {
        this.evalTarget(cur, i, t, tfC, true);
        X = this._x;
        Y = this._y;
        B = this._b;
        T = this._t;
        M = this._m;
      } else if (p <= 0) {
        this.evalTarget(prev, i, t, tfP, false);
        X = this._x;
        Y = this._y;
        B = this._b;
        T = this._t;
        M = this._m;
      } else {
        this.evalTarget(prev, i, t, tfP, false);
        const px = this._x;
        const py = this._y;
        const pb = this._b;
        const pt = this._t;
        const pm = this._m;
        this.evalTarget(cur, i, t, tfC, false);
        const e = smootherstep(p);
        const s = Math.sin(Math.PI * e);
        const dx = this._x - px;
        const dy = this._y - py;
        X = px + dx * e - dy * arc[i] * s;
        Y = py + dy * e + dx * arc[i] * s;
        if (swirl !== 0) {
          const ang = swirl * s;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const qx = X - ccx;
          const qy = Y - ccy;
          X = ccx + qx * ca - qy * sa;
          Y = ccy + qx * sa + qy * ca;
        }
        B = (pb + (this._b - pb) * e) * (1 - dissolve * s) + 0.1 * s;
        if (e < 0.5) {
          T = pt;
          M = pm;
        } else {
          T = this._t;
          M = this._m;
        }
        // Information in transit glows electric blue.
        const bm = Math.round(s * 2.4);
        if (bm > M) {
          T = 2;
          M = bm > 3 ? 3 : bm;
        }
      }

      // Spring offset: velocity and acceleration driven by the pointer.
      let fx = 0;
      let fy = 0;
      if (P.active) {
        const ddx = X + ox[i] - P.x;
        const ddy = Y + oy[i] - P.y;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < pr2 && d2 > 1e-4) {
          const d = Math.sqrt(d2);
          const f = (pf * (1 - d / pr)) / d;
          fx = ddx * f;
          fy = ddy * f;
        }
      }
      if (fx !== 0 || ox[i] !== 0 || vx[i] !== 0) {
        vx[i] += (fx - k * ox[i] - c * vx[i]) * dt;
        ox[i] += vx[i] * dt;
        if (Math.abs(ox[i]) < 0.01 && Math.abs(vx[i]) < 0.01) ox[i] = vx[i] = 0;
      }
      if (fy !== 0 || oy[i] !== 0 || vy[i] !== 0) {
        vy[i] += (fy - k * oy[i] - c * vy[i]) * dt;
        oy[i] += vy[i] * dt;
        if (Math.abs(oy[i]) < 0.01 && Math.abs(vy[i]) < 0.01) oy[i] = vy[i] = 0;
      }

      if (rng() < flipP) ch[i] ^= 1;

      x[i] = X;
      y[i] = Y;
      b[i] = B > 1 ? 1 : B;
      tintNow[i] = T;
      mixNow[i] = M;
      rx[i] = X + ox[i];
      ry[i] = Y + oy[i];
      variant[i] = colorOn && M > 0 && T > 0 ? 1 + (T - 1) * 3 + (M - 1) : 0;
    }
    if (!inTransition) this.loopCount = this.count;
  }
}
