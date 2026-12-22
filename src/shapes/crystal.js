// The material: a silicon crystal (the diamond-cubic lattice, every atom bonded to four
// others) and the wafer sliced from it, printed with a grid of dies.

import { TINT, PULSE } from '../shape-generator.js';
import { hash2 } from '../util.js';
import { gray, line, radial, shade } from './draw-kit.js';

const RAD = Math.PI / 180;

// Atoms of n x n x n unit cells, centred on the origin, in units of the cell edge.
function diamondCubic(n) {
  const basis = [
    [0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5],
    [0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75],
  ];
  const atoms = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++)
      for (let k = 0; k <= n; k++)
        for (const [a, b, c] of basis) {
          const p = [i + a, j + b, k + c];
          if (p.every((v) => v <= n + 1e-6)) atoms.push(p.map((v) => v - n / 2));
        }
  return atoms;
}

export function buildLattice(env) {
  const { W, H, cellH, minDim, portrait } = env;
  const n = 2;
  const S = portrait ? W * 0.32 : H * 0.345;
  const C = [W / 2, H / 2];
  const yaw = 24 * RAD;
  const pitch = 17 * RAD;
  const cam = 6;
  const project = ([x, y, z]) => {
    const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
    const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
    const y1 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
    const f = cam / (cam + z2);
    return { x: C[0] + x1 * S * f, y: C[1] + y1 * S * f, z: z2, f };
  };
  const bonded = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.44; // neighbours sit at 0.433
  const all = diamondCubic(n);
  // atoms cut loose at the faces (fewer than two bonds) are left out
  const atoms = all.filter((a) => all.filter((b) => b !== a && bonded(a, b)).length > 1);
  const pts = atoms.map(project);
  const near = (z) => Math.max(0, Math.min(1, 0.5 - z / 3)); // 1 at the front, 0 at the back
  const bonds = [];
  for (let i = 0; i < atoms.length; i++)
    for (let j = i + 1; j < atoms.length; j++) if (bonded(atoms[i], atoms[j])) bonds.push([pts[i], pts[j]]);
  bonds.sort((a, b) => b[0].z + b[1].z - a[0].z - a[1].z);

  const bondLayer = {
    tint: TINT.base,
    group: 1,
    pulse: PULSE.outward,
    phase: (x, y) => Math.hypot(x - C[0], y - C[1]),
    draw(ctx) {
      for (const [a, b] of bonds) {
        ctx.strokeStyle = gray(0.2 + 0.5 * near((a.z + b.z) / 2));
        ctx.lineWidth = cellH * 1.05;
        line(ctx, a.x, a.y, b.x, b.y);
      }
    },
  };

  const atomLayer = {
    tint: TINT.base,
    group: 1,
    draw(ctx) {
      for (const p of [...pts].sort((a, b) => b.z - a.z)) {
        const v = near(p.z);
        const r = Math.max(cellH * 1.3, minDim * 0.026) * p.f * (0.75 + 0.4 * v);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = radial(ctx, p.x - r * 0.35, p.y - r * 0.35, 0, p.x, p.y, r, [[0, 0.5 + 0.5 * v], [0.55, 0.42 + 0.55 * v], [1, 0.2 + 0.3 * v]]);
        ctx.fill();
      }
    },
  };

  return {
    layers: [bondLayer, atomLayer],
    activity: 0.3,
    ambient: 0.12,
    // a slow rocking, as if turned in the hand
    transform(t, tf) {
      const a = 2.4 * RAD * Math.sin(t * 0.32);
      tf.cx = C[0];
      tf.cy = C[1];
      tf.cos = Math.cos(a);
      tf.sin = Math.sin(a);
      tf.dx = 0;
      tf.dy = 5 * Math.sin(t * 0.41);
    },
  };
}

export function buildWafer(env) {
  const { W, H, cellW, cellH } = env;
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W * 0.44, H * 0.43);
  const N = R > 260 ? 13 : 9; // dies across
  const p = (2 * R) / N;
  const gapX = cellW * 1.3;
  const gapY = cellH * 1.05;

  // Dies that fit inside the edge; light falls across them in two opposite fans, the way a
  // patterned wafer shines.
  const dies = [];
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = cx - R + i * p;
      const y = cy - R + j * p;
      const far = Math.max(...[[0, 0], [p, 0], [0, p], [p, p]].map(([a, b]) => Math.hypot(x + a - cx, y + b - cy)));
      if (far > R * 0.97) continue;
      const a = Math.atan2(y + p / 2 - cy, x + p / 2 - cx);
      const shine = Math.pow(Math.abs(Math.cos(a + 0.7)), 2.6);
      dies.push({ x, y, v: 0.34 + 0.52 * shine + 0.12 * hash2(i, j), hue: Math.cos(a * 2 + 1.4 + Math.hypot(x - cx, y - cy) / R * 2.2) });
    }
  const mid = (N - 1) / 2;
  const pick = { x: cx - R + (mid + 2) * p, y: cy - R + (mid - 2) * p };

  const drawDies = (test) => (ctx) => {
    for (const d of dies) {
      if (!test(d) || (Math.abs(d.x - pick.x) < 1 && Math.abs(d.y - pick.y) < 1)) continue;
      const w = p - gapX;
      const h = p - gapY;
      ctx.fillStyle = gray(d.v);
      ctx.fillRect(d.x + gapX / 2, d.y + gapY / 2, w, h);
      // the blocks of each die, just visible
      ctx.fillStyle = shade(0.42);
      ctx.fillRect(d.x + gapX / 2 + w * 0.16, d.y + gapY / 2 + h * 0.2, w * 0.3, h * 0.26);
      ctx.fillRect(d.x + gapX / 2 + w * 0.56, d.y + gapY / 2 + h * 0.56, w * 0.3, h * 0.26);
    }
  };

  const disc = {
    tint: TINT.base,
    draw(ctx) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = gray(0.09);
      ctx.fill();
      ctx.strokeStyle = gray(1);
      ctx.lineWidth = cellH * 1.5;
      ctx.stroke();
      // orientation notch
      ctx.fillStyle = shade(1);
      ctx.beginPath();
      ctx.arc(cx, cy + R + cellH * 0.4, cellH * 2, 0, Math.PI * 2);
      ctx.fill();
    },
  };
  const picked = {
    tint: TINT.amber,
    mix: 3,
    pulse: PULSE.blink,
    phase: () => 0,
    draw(ctx) {
      ctx.fillStyle = gray(1);
      ctx.fillRect(pick.x + gapX / 2, pick.y + gapY / 2, p - gapX, p - gapY);
    },
  };
  return {
    layers: [
      disc,
      { tint: TINT.base, draw: drawDies((d) => Math.abs(d.hue) <= 0.45) },
      { tint: TINT.cyan, mix: 2, draw: drawDies((d) => d.hue > 0.45) },
      { tint: TINT.rose, mix: 1, draw: drawDies((d) => d.hue < -0.45) },
      picked,
    ],
    activity: 0.3,
    ambient: 0.13,
  };
}
