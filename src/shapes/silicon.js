// Stage 2b — the microprocessor: a package with pins on four sides, PCB traces fanning out
// to the edges of the screen, and the die inside it: four cores (register files, ALU,
// standard-cell logic), an SRAM cache array and the buses between them. Shading on the
// package and blocks is what the dithering turns into typographic halftone.

import { TINT, PULSE } from '../shape-generator.js';
import { hash2 } from '../util.js';
import { gray, linear, radial, roundRect } from './draw-kit.js';

export function buildChip(env) {
  const { W, H, cellW, cellH, portrait } = env;
  const cx = W / 2;
  const cy = H / 2;
  const P = portrait ? Math.min(W * 0.8, H * 0.46) : Math.min(H * 0.7, W * 0.46);
  const x0 = cx - P / 2;
  const y0 = cy - P / 2;
  const pinN = P > 520 ? 14 : P > 340 ? 11 : 8;
  const pinLen = P * 0.075;
  const pinT = Math.max(cellH * 1.05, P * 0.022);
  const span = P * 0.78;
  const pitch = span / (pinN - 1);
  const ds = P * 0.6;
  const dx0 = cx - ds / 2;
  const dy0 = cy - ds / 2;
  const lw = cellH * 0.95;

  // Pins and their traces: [side, k] -> pin rectangle and a trace polyline to off-screen.
  const pins = [];
  const traces = [];
  const sides = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  sides.forEach(([sx, sy], side) => {
    for (let k = 0; k < pinN; k++) {
      const o = -span / 2 + k * pitch;
      const along = k - (pinN - 1) / 2;
      let px;
      let py;
      if (sx !== 0) {
        px = sx < 0 ? x0 - pinLen : x0 + P;
        py = cy + o - pinT / 2;
        pins.push([px, py, pinLen, pinT]);
        const ex = sx < 0 ? x0 - pinLen : x0 + P + pinLen;
        const ey = cy + o;
        const l1 = P * (0.04 + 0.1 * hash2(k, side));
        const diag = P * 0.035 * Math.abs(along);
        const dir = Math.sign(along) || 0;
        const xa = ex + sx * l1;
        const xb = xa + sx * diag;
        const yb = ey + dir * diag;
        const xe = sx < 0 ? -W * 0.05 : W * 1.05;
        traces.push([ex, ey, xa, ey, xb, yb, xe, yb]);
      } else {
        px = cx + o - pinT / 2;
        py = sy < 0 ? y0 - pinLen : y0 + P;
        pins.push([px, py, pinT, pinLen]);
        const ex = cx + o;
        const ey = sy < 0 ? y0 - pinLen : y0 + P + pinLen;
        const l1 = P * (0.03 + 0.08 * hash2(k, side));
        const diag = P * 0.05 * Math.abs(along);
        const dir = Math.sign(along) || 0;
        const ya = ey + sy * l1;
        const yb = ya + sy * diag;
        const xb = ex + dir * diag;
        const ye = sy < 0 ? -H * 0.05 : H * 1.05;
        traces.push([ex, ey, ex, ya, xb, yb, xb, ye]);
      }
    }
  });

  const traceLayer = {
    tint: TINT.base,
    pulse: PULSE.outward,
    phase: (x, y) => Math.hypot(x - cx, y - cy),
    draw(ctx) {
      ctx.strokeStyle = gray(0.55);
      ctx.lineWidth = lw * 0.95;
      for (const t of traces) {
        ctx.beginPath();
        ctx.moveTo(t[0], t[1]);
        for (let i = 2; i < t.length; i += 2) ctx.lineTo(t[i], t[i + 1]);
        ctx.stroke();
      }
      // vias at the first bend
      ctx.fillStyle = gray(0.85);
      traces.forEach((t, i) => {
        if (i % 3 !== 0) return;
        ctx.beginPath();
        ctx.arc(t[2], t[3], cellH * 0.95, 0, Math.PI * 2);
        ctx.fill();
      });
    },
  };

  const packageLayer = {
    tint: TINT.base,
    draw(ctx) {
      ctx.fillStyle = gray(0.92);
      for (const p of pins) ctx.fillRect(p[0], p[1], p[2], p[3]);
      roundRect(ctx, x0, y0, P, P, P * 0.05);
      ctx.fillStyle = radial(ctx, x0 + P * 0.25, y0 + P * 0.22, P * 0.05, cx, cy, P * 0.8, [[0, 0.36], [0.6, 0.17], [1, 0.08]]);
      ctx.fill();
      ctx.strokeStyle = gray(0.75);
      ctx.lineWidth = lw * 1.1;
      ctx.stroke();
      roundRect(ctx, x0 + P * 0.035, y0 + P * 0.035, P * 0.93, P * 0.93, P * 0.035);
      ctx.strokeStyle = gray(0.3);
      ctx.lineWidth = lw * 0.8;
      ctx.stroke();
      // the die sits in a dark cavity (layers combine by maximum, so the package must leave it dark)
      ctx.fillStyle = gray(0.04);
      ctx.fillRect(dx0 - P * 0.02, dy0 - P * 0.02, ds + P * 0.04, ds + P * 0.04);
      // pin-1 marker
      ctx.fillStyle = gray(0.9);
      ctx.beginPath();
      ctx.arc(x0 + P * 0.09, y0 + P * 0.09, P * 0.022, 0, Math.PI * 2);
      ctx.fill();
    },
  };

  // die geometry
  const m = ds * 0.06;
  const gap = ds * 0.05;
  const coreW = (ds - 2 * m - gap) / 2;
  const coreH = ds * 0.25;
  const cores = [];
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++) cores.push([dx0 + m + c * (coreW + gap), dy0 + m + r * (coreH + gap), coreW, coreH]);
  const cacheY = dy0 + m + 2 * coreH + gap * 2;
  const cacheH = dy0 + ds - m - cacheY;

  const dieLayer = {
    tint: TINT.cyan,
    mix: 1,
    draw(ctx) {
      ctx.fillStyle = gray(0.1);
      ctx.fillRect(dx0, dy0, ds, ds);
      ctx.strokeStyle = gray(0.92);
      ctx.lineWidth = lw * 1.1;
      ctx.strokeRect(dx0, dy0, ds, ds);
      cores.forEach(([x, y, w, h], ci) => {
        ctx.strokeStyle = gray(0.8);
        ctx.lineWidth = lw;
        ctx.strokeRect(x, y, w, h);
        // register file: one bright row in two
        ctx.fillStyle = gray(0.78);
        for (let yy = y + cellH * 1.6; yy < y + h * 0.48; yy += cellH * 2) ctx.fillRect(x + w * 0.07, yy, w * 0.5, cellH * 0.95);
        // ALU
        ctx.fillStyle = linear(ctx, x + w * 0.64, y, x + w * 0.94, y + h * 0.5, [[0, 0.95], [1, 0.5]]);
        ctx.fillRect(x + w * 0.64, y + h * 0.1, w * 0.29, h * 0.38);
        // standard cells: a field of small blocks of varying density
        const cs = cellW * 2;
        for (let yy = y + h * 0.58; yy < y + h - cellH; yy += cellH * 1.5) {
          for (let xx = x + w * 0.06; xx < x + w * 0.94 - cs; xx += cs) {
            const v = hash2(Math.round(xx), Math.round(yy) + ci * 977);
            if (v < 0.25) continue;
            ctx.fillStyle = gray(0.18 + v * 0.45);
            ctx.fillRect(xx, yy, cs * 0.8, cellH * 1.1);
          }
        }
      });
      // SRAM cache: a regular array, every other cell, with decoder columns
      ctx.strokeStyle = gray(0.75);
      ctx.lineWidth = lw;
      ctx.strokeRect(dx0 + m, cacheY, ds - 2 * m, cacheH);
      let col = 0;
      for (let xx = dx0 + m + cellW * 1.5; xx < dx0 + ds - m - cellW * 1.5; xx += cellW * 2, col++) {
        const dec = col % 9 === 0;
        ctx.fillStyle = gray(dec ? 0.9 : 0.66);
        for (let yy = cacheY + cellH * 1.4; yy < cacheY + cacheH - cellH * 1.2; yy += cellH * (dec ? 1 : 2))
          ctx.fillRect(xx, yy, cellW * 1.0, cellH * 0.95);
      }
    },
  };

  const busLayer = {
    tint: TINT.base,
    pulse: PULSE.signal,
    phase: (x, y) => Math.hypot(x - cx, y - (dy0 + m + coreH + gap / 2)) * 1.6,
    draw(ctx) {
      ctx.strokeStyle = gray(0.88);
      ctx.lineWidth = lw * 1.1;
      const bx = dx0 + m + coreW + gap / 2;
      const by = dy0 + m + coreH + gap / 2;
      ctx.beginPath();
      ctx.moveTo(bx, dy0 + m);
      ctx.lineTo(bx, cacheY);
      ctx.moveTo(dx0 + m, by);
      ctx.lineTo(dx0 + ds - m, by);
      for (const fx of [0.25, 0.75]) {
        const xx = dx0 + m + fx * (ds - 2 * m);
        ctx.moveTo(xx, cacheY - gap);
        ctx.lineTo(xx, cacheY);
      }
      ctx.moveTo(dx0 + m, cacheY - gap / 2);
      ctx.lineTo(dx0 + ds - m, cacheY - gap / 2);
      ctx.stroke();
    },
  };

  return {
    layers: [traceLayer, packageLayer, dieLayer, busLayer],
    activity: 0.45,
    ambient: 0.13,
  };
}
