// Stage 2a — digital logic: a small network of gates (AND, XOR, OR, NAND, AND, NOT) whose
// output drives the gate of a MOSFET drawn in cross-section. Signals travel the wires as
// packets of bright (green) binary characters.

import { TINT, PULSE } from '../shape-generator.js';
import { gray, linear, roundRect, text } from './draw-kit.js';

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
  let G;
  let M;
  if (!portrait) {
    G = { x: W * 0.05, y: H * 0.16, w: W * 0.52, h: H * 0.68 };
    M = { x: W * 0.6, y: H * 0.2, w: W * 0.35, h: H * 0.6 };
  } else {
    G = { x: W * 0.04, y: H * 0.08, w: W * 0.92, h: H * 0.44 };
    M = { x: W * 0.08, y: H * 0.58, w: W * 0.84, h: H * 0.34 };
  }
  // MOSFET box with a fixed aspect
  let mw = Math.min(M.w, M.h * 1.3);
  let mh = mw / 1.3;
  const mx = M.x + (M.w - mw) / 2;
  const my = M.y + (M.h - mh) / 2;

  const gw = Math.min(G.w * 0.15, G.h * 0.2);
  const gh = gw * 0.78;
  const colX = [G.x + G.w * 0.1, G.x + G.w * 0.42, G.x + G.w * 0.7];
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
  const inv = add('not', G.x + G.w * 0.9 - gw * 0.55, 0.5, gw * 0.55, gh * 0.62);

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
  // output -> transistor gate terminal
  const gateCx = mx + mw * 0.5;
  const termY = my + mh * 0.06;
  const out = [inv.x + inv.w + inv.h * 0.22, inv.y + inv.h / 2];
  if (!portrait) wires.push([out[0], out[1], gateCx, out[1], gateCx, termY]);
  else wires.push([out[0], out[1], out[0] + cellW * 3, out[1], out[0] + cellW * 3, my - cellH * 3, gateCx, my - cellH * 3, gateCx, termY]);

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
        ctx.fillStyle = linear(ctx, g.x, g.y, g.x + g.w * 0.4, g.y + g.h, [[0, 0.7], [0.55, 0.42], [1, 0.22]]);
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
      // logic levels on the inputs, written in large digits
      for (const [x, y, s] of inputs) text(ctx, env, s, x, y, cellH * 3.4, 0.9, 'left', 800, cellW);
    },
  };

  const wiresLayer = {
    tint: TINT.base,
    pulse: PULSE.signal,
    phase: (x, y) => x + y * 0.35,
    draw(ctx) {
      ctx.strokeStyle = gray(0.62);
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

  // MOSFET cross-section
  const subY = my + mh * 0.46;
  const wellW = mw * 0.27;
  const wellH = mh * 0.17;
  const sX = mx + mw * 0.08;
  const dX = mx + mw * 0.65;
  const mosLayer = {
    tint: TINT.base,
    draw(ctx) {
      // substrate: deeper is darker
      ctx.fillStyle = linear(ctx, 0, subY, 0, my + mh, [[0, 0.4], [1, 0.1]]);
      ctx.fillRect(mx, subY, mw, mh - (subY - my));
      ctx.strokeStyle = gray(0.55);
      ctx.lineWidth = cellH * 0.9;
      ctx.strokeRect(mx, subY, mw, mh - (subY - my));
      // gate oxide and polysilicon gate
      ctx.fillStyle = gray(0.98);
      ctx.fillRect(mx + mw * 0.31, subY - mh * 0.045, mw * 0.38, mh * 0.045);
      ctx.fillStyle = linear(ctx, 0, my + mh * 0.24, 0, subY, [[0, 0.95], [1, 0.6]]);
      ctx.fillRect(mx + mw * 0.33, my + mh * 0.24, mw * 0.34, mh * 0.17);
      // metal contacts and lines
      ctx.fillStyle = gray(0.8);
      ctx.fillRect(sX + wellW * 0.35, my + mh * 0.16, wellW * 0.3, subY - my - mh * 0.16);
      ctx.fillRect(dX + wellW * 0.35, my + mh * 0.16, wellW * 0.3, subY - my - mh * 0.16);
      ctx.fillRect(gateCx - mw * 0.04, my + mh * 0.06, mw * 0.08, mh * 0.18);
      ctx.fillStyle = gray(0.7);
      ctx.fillRect(mx, my + mh * 0.16, sX + wellW * 0.65 - mx, cellH * 1.2);
      ctx.fillRect(dX + wellW * 0.35, my + mh * 0.16, mx + mw - dX - wellW * 0.35, cellH * 1.2);
      // terminal letters
      const px = Math.max(cellH * 4.4, mh * 0.13);
      text(ctx, env, 'S', sX + wellW * 0.5, my + mh * 0.06, px, 1, 'center', 800, cellW);
      text(ctx, env, 'D', dX + wellW * 0.5, my + mh * 0.06, px, 1, 'center', 800, cellW);
      text(ctx, env, 'G', gateCx + mw * 0.08, my + mh * 0.12, px * 0.85, 0.9, 'left', 800, cellW);
      text(ctx, env, 'P-SI', mx + mw * 0.04, my + mh * 0.9, Math.max(cellH * 2.4, mh * 0.07), 0.5, 'left', 700);
    },
  };
  const wellLayer = {
    tint: TINT.cyan,
    mix: 2,
    draw(ctx) {
      for (const x of [sX, dX]) {
        roundRect(ctx, x, subY - 1, wellW, wellH, wellH * 0.6);
        ctx.fillStyle = linear(ctx, 0, subY, 0, subY + wellH, [[0, 0.85], [1, 0.5]]);
        ctx.fill();
      }
      text(ctx, env, 'N+', sX + wellW * 0.5, subY + wellH * 0.5, Math.max(cellH * 2.2, wellH * 0.45), 0.25);
      text(ctx, env, 'N+', dX + wellW * 0.5, subY + wellH * 0.5, Math.max(cellH * 2.2, wellH * 0.45), 0.25);
    },
  };
  // the channel: electrons flowing from source to drain
  const channelLayer = {
    tint: TINT.base,
    pulse: PULSE.signal,
    phase: (x) => x * 2.5,
    draw(ctx) {
      ctx.fillStyle = gray(0.55);
      ctx.fillRect(sX + wellW * 0.9, subY + cellH * 0.3, dX - sX - wellW * 0.8, cellH * 1.4);
    },
  };

  return {
    layers: [wiresLayer, gatesLayer, mosLayer, wellLayer, channelLayer],
    activity: 0.35,
    ambient: 0.15,
  };
}
