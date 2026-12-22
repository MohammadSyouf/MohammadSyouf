// Digital logic: a small network of gates (AND, XOR, OR, NAND, AND, OR, NOT) working out one
// answer. Signals travel the wires as packets of bright (green) binary characters.

import { TINT, PULSE } from '../shape-generator.js';
import { gray, linear } from './draw-kit.js';

function gatePath(ctx, type, x, y, w, h) {
  ctx.beginPath();
  const body = type === 'nand' || type === 'not' ? w * 0.84 : w;
  if (type === 'and' || type === 'nand') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + body - h / 2, y);
    ctx.arc(x + body - h / 2, y + h / 2, h / 2, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (type === 'or' || type === 'xor') {
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.62, y, x + w, y + h / 2);
    ctx.quadraticCurveTo(x + w * 0.62, y + h, x, y + h);
    ctx.quadraticCurveTo(x + w * 0.3, y + h / 2, x, y);
    ctx.closePath();
  } else if (type === 'not') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + body, y + h / 2);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  }
}

function gateOut(g) {
  return [g.x + g.w + (g.type === 'nand' || g.type === 'not' ? g.h * 0.02 : 0), g.y + g.h / 2];
}

function gateIn(g, k) {
  return [g.x + (g.type === 'or' || g.type === 'xor' ? g.w * 0.12 : 0), g.y + g.h * (k === 0 ? 0.27 : 0.73)];
}

export function buildLogic(env) {
  const { W, H, cellW, cellH, portrait } = env;
  const G = portrait
    ? { x: W * 0.05, y: H * 0.18, w: W * 0.9, h: H * 0.56 }
    : { x: W * 0.07, y: H * 0.13, w: W * 0.86, h: H * 0.74 };

  const gw = Math.min(G.w * 0.16, G.h * 0.29);
  const gh = gw * 0.78;
  const colX = [G.x + G.w * 0.09, G.x + G.w * 0.36, G.x + G.w * 0.61];
  const gates = [];
  const add = (type, col, fy, w = gw, h = gh) => {
    const g = { type, x: col, y: G.y + fy * G.h - h / 2, w, h };
    gates.push(g);
    return g;
  };
  const g0 = add('and', colX[0], 0.16);
  const g1 = add('xor', colX[0], 0.5);
  const g2 = add('or', colX[0], 0.84);
  const g3 = add('nand', colX[1], 0.33);
  const g4 = add('and', colX[1], 0.67);
  const g5 = add('or', colX[2], 0.5);
  const inv = add('not', G.x + G.w * 0.88 - gw * 0.6, 0.5, gw * 0.6, gh * 0.7);

  // Orthogonal wires: [from, to, jog index]
  const wires = [];
  const route = (a, b, jog) => {
    const midx = (a[0] + b[0]) / 2 + jog * cellW * 2.6;
    wires.push([a[0], a[1], midx, a[1], midx, b[1], b[0], b[1]]);
  };
  route(gateOut(g0), gateIn(g3, 0), 0);
  route(gateOut(g1), gateIn(g3, 1), -1);
  route(gateOut(g1), gateIn(g4, 0), 1);
  route(gateOut(g2), gateIn(g4, 1), 0);
  route(gateOut(g3), gateIn(g5, 0), 0);
  route(gateOut(g4), gateIn(g5, 1), 0);
  route(gateOut(g5), [inv.x, inv.y + inv.h / 2], 0);
  // inputs
  const inX = G.x + G.w * 0.02;
  const bits = ['1', '0', '1', '1', '0', '1'];
  const inputs = [];
  [g0, g1, g2].forEach((g, gi) => {
    for (let k = 0; k < 2; k++) {
      const p = gateIn(g, k);
      wires.push([inX + cellW * 3, p[1], p[0], p[1]]);
      inputs.push([inX, p[1], bits[gi * 2 + k]]);
    }
  });
  // the output runs to a lamp at the right
  const out = [inv.x + inv.w + inv.h * 0.22, inv.y + inv.h / 2];
  const lamp = [G.x + G.w * 0.98, out[1]];
  wires.push([out[0], out[1], lamp[0], lamp[1]]);

  const lw = cellH * 1.05;

  const gatesLayer = {
    tint: TINT.base,
    draw(ctx) {
      for (const g of gates) {
        if (g.type === 'xor') {
          ctx.strokeStyle = gray(0.9);
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(g.x - g.w * 0.13, g.y);
          ctx.quadraticCurveTo(g.x + g.w * 0.17, g.y + g.h / 2, g.x - g.w * 0.13, g.y + g.h);
          ctx.stroke();
        }
        gatePath(ctx, g.type, g.x, g.y, g.w, g.h);
        ctx.fillStyle = linear(ctx, g.x, g.y, g.x + g.w * 0.4, g.y + g.h, [[0, 0.85], [0.5, 0.42], [1, 0.2]]);
        ctx.fill();
        ctx.strokeStyle = gray(0.95);
        ctx.lineWidth = lw;
        ctx.stroke();
        if (g.type === 'nand' || g.type === 'not') {
          const r = g.h * (g.type === 'not' ? 0.16 : 0.1);
          ctx.beginPath();
          ctx.arc(g.x + g.w * 0.84 + r, g.y + g.h / 2, r, 0, Math.PI * 2);
          ctx.strokeStyle = gray(0.95);
          ctx.stroke();
        }
      }
      // logic levels on the inputs: a lit terminal is 1, a dim one is 0
      for (const [x, y, s] of inputs) {
        ctx.beginPath();
        ctx.arc(x + cellW * 1.5, y, cellH * 1.8, 0, Math.PI * 2);
        ctx.fillStyle = gray(s === '1' ? 1 : 0.4);
        ctx.fill();
      }
    },
  };

  const wiresLayer = {
    tint: TINT.base,
    pulse: PULSE.signal,
    phase: (x, y) => x + y * 0.35,
    draw(ctx) {
      ctx.strokeStyle = gray(0.8);
      ctx.lineWidth = lw;
      ctx.lineJoin = 'miter';
      for (const w of wires) {
        ctx.beginPath();
        ctx.moveTo(w[0], w[1]);
        for (let i = 2; i < w.length; i += 2) ctx.lineTo(w[i], w[i + 1]);
        ctx.stroke();
      }
      // fan-out junction
      const j = gateOut(g1);
      ctx.fillStyle = gray(0.95);
      ctx.beginPath();
      ctx.arc(j[0] + cellW * 2, j[1], cellH * 0.9, 0, Math.PI * 2);
      ctx.fill();
    },
  };

  const lampLayer = {
    tint: TINT.green,
    mix: 3,
    pulse: PULSE.blink,
    phase: () => 0,
    draw(ctx) {
      const r = Math.max(cellH * 2.4, gh * 0.24);
      ctx.beginPath();
      ctx.arc(lamp[0], lamp[1], r, 0, Math.PI * 2);
      ctx.fillStyle = gray(1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lamp[0], lamp[1], r * 1.8, 0, Math.PI * 2);
      ctx.strokeStyle = gray(0.5);
      ctx.lineWidth = lw * 0.8;
      ctx.stroke();
    },
  };

  return {
    layers: [wiresLayer, gatesLayer, lampLayer],
    activity: 0.35,
    ambient: 0.15,
  };
}
