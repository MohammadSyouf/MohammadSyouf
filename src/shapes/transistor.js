// One switch: a MOSFET in cross-section. Metal contacts reach the source and drain wells,
// the gate sits on a thin bright oxide, and electrons stream from source to drain through
// the channel the gate has opened.

import { TINT, Path } from '../shape-generator.js';
import { gray, linear, roundRect, text } from './draw-kit.js';

export function buildTransistor(env) {
  const { W, H, cellW, cellH, portrait } = env;
  const mw = Math.min(W * (portrait ? 0.9 : 0.72), H * 1.16);
  const mh = Math.min(H * 0.7, mw * (portrait ? 0.95 : 0.62));
  const mx = (W - mw) / 2;
  const my = (H - mh) / 2 + H * 0.02;
  const at = (fx, fy) => [mx + mw * fx, my + mh * fy];
  const subY = my + mh * 0.52;
  const [sX] = at(0.1, 0);
  const wellW = mw * 0.26;
  const dX = mx + mw - mw * 0.1 - wellW;
  const wellH = mh * 0.2;
  const mid = mx + mw / 2;
  const lw = cellH * 1.05;
  const sC = sX + wellW * 0.42;
  const dC = dX + wellW * 0.58;
  const cw = wellW * 0.3; // contact width
  const metalY = my + mh * 0.2;

  const silicon = {
    tint: TINT.base,
    draw(ctx) {
      ctx.fillStyle = linear(ctx, 0, subY, 0, my + mh, [[0, 0.4], [1, 0.1]]);
      ctx.fillRect(mx, subY, mw, my + mh - subY);
      ctx.strokeStyle = gray(0.7);
      ctx.lineWidth = lw;
      ctx.strokeRect(mx, subY, mw, my + mh - subY);
    },
  };

  const metal = {
    tint: TINT.base,
    draw(ctx) {
      for (const [x, dir] of [[sC, -1], [dC, 1]]) {
        ctx.fillStyle = linear(ctx, x - cw / 2, 0, x + cw / 2, 0, [[0, 0.5], [0.35, 0.95], [1, 0.45]]);
        ctx.fillRect(x - cw / 2, metalY, cw, subY - metalY);
        // the line it belongs to runs off the screen
        ctx.fillStyle = linear(ctx, 0, metalY, 0, metalY + mh * 0.07, [[0, 0.9], [1, 0.5]]);
        const end = dir < 0 ? -W * 0.05 : W * 1.05;
        ctx.fillRect(Math.min(end, x + (dir < 0 ? cw / 2 : -cw / 2)), metalY, Math.abs(end - x) + cw / 2, Math.max(mh * 0.07, cellH * 2));
      }
      // gate: oxide, polysilicon with spacers, and its contact
      ctx.fillStyle = gray(1);
      ctx.fillRect(mid - mw * 0.17, subY - Math.max(cellH * 1.6, mh * 0.03), mw * 0.34, Math.max(cellH * 1.6, mh * 0.03));
      ctx.fillStyle = linear(ctx, mid - mw * 0.15, 0, mid + mw * 0.15, 0, [[0, 0.42], [0.3, 0.88], [1, 0.4]]);
      ctx.fillRect(mid - mw * 0.145, my + mh * 0.29, mw * 0.29, subY - my - mh * 0.29 - mh * 0.045);
      ctx.fillStyle = gray(0.9);
      ctx.fillRect(mid - cw * 0.4, -H * 0.05, cw * 0.8, my + mh * 0.29 + H * 0.05);
      const px = Math.max(cellH * (portrait ? 8 : 11), mh * (portrait ? 0.12 : 0.17));
      const ty = metalY - px * 0.55;
      text(ctx, env, 'S', sC, ty, px, 1, 'center', 700);
      text(ctx, env, 'D', dC, ty, px, 1, 'center', 700);
      text(ctx, env, 'G', mid + cw * 0.4 + px * 0.5, ty, px, 1, 'center', 700);
    },
  };

  const wells = {
    tint: TINT.cyan,
    mix: 3,
    draw(ctx) {
      for (const x of [sX, dX]) {
        roundRect(ctx, x, subY - 1, wellW, wellH, wellH * 0.5);
        ctx.fillStyle = linear(ctx, 0, subY, 0, subY + wellH, [[0, 0.8], [1, 0.42]]);
        ctx.fill();
      }
    },
  };

  const pts = [sC, metalY, sC, subY + wellH * 0.2, sX + wellW * 0.8, subY + cellH * 1.8, dX + wellW * 0.2, subY + cellH * 1.8, dC, subY + wellH * 0.2, dC, metalY];
  const flows = [
    {
      path: new Path(pts, { fade: true }),
      lanes: 3,
      fill: 1,
      speed: cellW * 22,
      base: 1,
      dash: { period: cellW * 12, duty: 0.6, low: 0.35 },
      tint: TINT.green,
      mix: 3,
    },
  ];
  return { layers: [silicon, wells, metal], flows, flowShare: 0.25, activity: 0.35, ambient: 0.14 };
}
