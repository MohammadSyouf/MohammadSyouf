// What the processor runs: a small neural network. Activations travel along the
// connections from the inputs on the left to the decision on the right.

import { TINT, PULSE } from '../shape-generator.js';
import { hash2 } from '../util.js';
import { gray, line, radial } from './draw-kit.js';

export function buildNetwork(env) {
  const { W, H, cellH, minDim, portrait } = env;
  const sizes = portrait ? [4, 6, 6, 4, 1] : [5, 8, 9, 8, 5, 1];
  const x0 = W * (portrait ? 0.1 : 0.12);
  const x1 = W * (portrait ? 0.88 : 0.88);
  const span = H * (portrait ? 0.62 : 0.78);
  const layers = sizes.map((n, l) => {
    const x = x0 + ((x1 - x0) * l) / (sizes.length - 1);
    const h = span * Math.min(1, n / Math.max(...sizes) + 0.06);
    return Array.from({ length: n }, (_, k) => ({ x, y: H / 2 + (n > 1 ? (k / (n - 1) - 0.5) * h : 0), v: 0.55 + 0.45 * hash2(k * 3 + 1, l + 5) }));
  });
  const edges = [];
  for (let l = 0; l + 1 < layers.length; l++)
    for (const a of layers[l]) {
      // each neuron feeds its three nearest neighbours, and now and then a distant one
      const near = [...layers[l + 1]].sort((p, q) => Math.abs(p.y - a.y) - Math.abs(q.y - a.y));
      near.forEach((b, i) => {
        if (i < 3 || hash2(Math.round(a.y), Math.round(b.y) + l) > 0.9) edges.push([a, b, 0.34 + 0.4 * hash2(i + l * 7, Math.round(a.y))]);
      });
    }
  const r = Math.max(cellH * 1.9, minDim * 0.021);

  const wires = {
    tint: TINT.base,
    pulse: PULSE.signal,
    phase: (x) => x * 0.9,
    draw(ctx) {
      ctx.lineWidth = cellH * 0.85;
      for (const [a, b, v] of edges) {
        ctx.strokeStyle = gray(v);
        line(ctx, a.x, a.y, b.x, b.y);
      }
    },
  };
  const nodes = (list, tint, mix, scale) => ({
    tint,
    mix,
    draw(ctx) {
      for (const { x, y, v } of list) {
        const R = r * scale;
        ctx.beginPath();
        ctx.arc(x, y, R * 1.45, 0, Math.PI * 2);
        ctx.fillStyle = gray(0.05);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fillStyle = radial(ctx, x - R * 0.3, y - R * 0.3, 0, x, y, R, [[0, 1], [1, v]]);
        ctx.fill();
      }
    },
  });
  const inner = layers.slice(1, -1).flat();
  return {
    layers: [wires, nodes(inner, TINT.base, 0, 1), nodes(layers[0], TINT.cyan, 3, 1), nodes(layers.at(-1), TINT.amber, 3, 1.9)],
    activity: 0.5,
    ambient: 0.12,
  };
}
