// Knowing where you are, and where to go: satellites ranging a receiver on the curve of
// the Earth, and a flight plan laid over the contour lines of the terrain.

import { TINT, PULSE, Path } from '../shape-generator.js';
import { ValueNoise, mulberry32, smoothstep } from '../util.js';
import { gray, diamond, line, linear, radial } from './draw-kit.js';

export function buildSatellites(env) {
  const { W, H, cellW, cellH, minDim, portrait } = env;
  const cx = W / 2;
  // the Earth: only the top of a large sphere shows
  const R = portrait ? W * 0.95 : W * 0.62;
  const cy = H * (portrait ? 0.7 : 0.68) + R;
  const rx = [cx + W * 0.06, 0];
  rx[1] = cy - Math.sqrt(R * R - (rx[0] - cx) ** 2);
  const sats = (portrait
    ? [[0.16, 0.36, -24], [0.42, 0.2, -6], [0.84, 0.3, 22]]
    : [[0.14, 0.42, -28], [0.36, 0.24, -10], [0.63, 0.15, 8], [0.87, 0.36, 26]]
  ).map(([fx, fy, a]) => ({ x: W * fx, y: H * fy, a: (a * Math.PI) / 180 }));
  const u = Math.max(cellH * 2.2, minDim * 0.032); // half-size of a satellite's body

  const earth = {
    tint: TINT.base,
    draw(ctx) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, cx, cy, R * 0.55, cx, cy, R, [[0, 0.02], [0.72, 0.1], [0.93, 0.3], [1, 0.55]]);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // meridians and parallels of a globe seen from above the horizon
      ctx.strokeStyle = gray(0.5);
      ctx.lineWidth = cellH * 0.8;
      for (let k = -5; k <= 5; k++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.abs(R * Math.sin((k * 15 * Math.PI) / 180)) + 0.1, R, 0, k < 0 ? Math.PI / 2 : -Math.PI / 2, k < 0 ? (3 * Math.PI) / 2 : Math.PI / 2);
        ctx.stroke();
      }
      for (let k = 1; k <= 6; k++) {
        const y = cy - R * Math.cos((k * 11 * Math.PI) / 180);
        const half = R * Math.sin((k * 11 * Math.PI) / 180);
        ctx.beginPath();
        ctx.ellipse(cx, y, half, half * 0.16, 0, 0, Math.PI);
        ctx.stroke();
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = gray(1);
      ctx.lineWidth = cellH * 1.4;
      ctx.stroke();
    },
  };

  const placed = (ctx, s, draw) => {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    draw();
    ctx.restore();
  };
  const bodies = {
    tint: TINT.base,
    draw(ctx) {
      for (const s of sats)
        placed(ctx, s, () => {
          ctx.fillStyle = linear(ctx, -u * 0.7, 0, u * 0.7, 0, [[0, 1], [1, 0.6]]);
          ctx.fillRect(-u * 0.7, -u, u * 1.4, u * 2);
          ctx.fillStyle = gray(0.8);
          ctx.fillRect(-u * 1.3, -cellH * 0.5, u * 2.6, cellH);
          // antenna, towards the ground
          ctx.beginPath();
          ctx.arc(0, u * 1.25, u * 0.62, Math.PI, 0);
          ctx.fillStyle = gray(1);
          ctx.fill();
        });
    },
  };
  const panels = {
    tint: TINT.cyan,
    mix: 3,
    draw(ctx) {
      for (const s of sats)
        placed(ctx, s, () => {
          for (const side of [-1, 1])
            for (let k = 0; k < 3; k++) {
              ctx.fillStyle = gray(0.85 - 0.12 * k);
              const w = u * 0.82;
              const x = u * 1.2 + k * (w + cellW * 0.9);
              ctx.fillRect(side > 0 ? x : -x - w, -u * 0.8, w, u * 1.6);
            }
        });
    },
  };
  const orbits = {
    tint: TINT.base,
    draw(ctx) {
      ctx.strokeStyle = gray(0.3);
      ctx.lineWidth = cellH * 0.85;
      ctx.setLineDash([cellW * 3, cellW * 3]);
      for (const f of [1.32, 1.62]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, R * f, R * (portrait ? f : 1 + (f - 1) * 0.85), 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    },
  };
  const receiver = {
    tint: TINT.amber,
    mix: 3,
    pulse: PULSE.blink,
    phase: () => 0,
    draw(ctx) {
      const r = Math.max(cellH * 2.6, minDim * 0.034);
      ctx.strokeStyle = gray(0.7);
      ctx.lineWidth = cellH;
      for (const k of [2.2, 3.6]) {
        ctx.beginPath();
        ctx.ellipse(rx[0], rx[1], r * k, r * k * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      diamond(ctx, rx[0], rx[1], r);
      ctx.fillStyle = gray(1);
      ctx.fill();
    },
  };
  const flows = sats.map((s, i) => ({
    path: new Path([s.x - Math.sin(s.a) * u * 1.9, s.y + Math.cos(s.a) * u * 1.9, rx[0], rx[1]], { fade: true }),
    lanes: 1,
    fill: 1,
    speed: cellW * 30,
    base: 0.95,
    dash: { period: cellW * 11, duty: 0.55, low: 0.2, offset: i * 0.25 },
    tint: TINT.amber,
    mix: 2,
  }));
  return { layers: [orbits, earth, bodies, panels, receiver], flows, flowShare: 0.2, activity: 0.2, ambient: 0.16 };
}

export function buildRoute(env) {
  const { W, H, cellW, cellH, cols, rows, ox, oy, minDim, portrait } = env;
  const noise = new ValueNoise(mulberry32(41));
  const k = 1 / minDim;
  const height = (x, y) => noise.fbm2(x * k * 1.9 + 4.2, y * k * 1.9 + 1.6);

  // contour lines: brighter and denser towards the peaks, every fourth one heavier
  const contours = {
    tint: TINT.base,
    draw(ctx) {
      const step = 0.052;
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const x = ox + (c + 0.5) * cellW;
          const y = oy + (r + 0.5) * cellH;
          const h = height(x, y);
          const slope = Math.hypot(height(x + cellW, y) - h, (height(x, y + cellH) - h) * 0.75) + 1e-5;
          const q = h / step;
          const n = Math.round(q);
          const d = (Math.abs(q - n) * step) / slope; // distance to the line, in cells
          const up = smoothstep(0.3, 0.8, h);
          const v = Math.max(0.1 * up, (1 - smoothstep(0.45, 1.05, d)) * (n % 4 === 0 ? 0.42 + 0.5 * up : 0.2 + 0.42 * up));
          if (v < 0.04) continue;
          ctx.fillStyle = gray(v);
          ctx.fillRect(x - cellW / 2, y - cellH / 2, cellW, cellH);
        }
    },
  };

  const wps = (portrait
    ? [[0.14, 0.8], [0.42, 0.62], [0.26, 0.42], [0.66, 0.32], [0.84, 0.16]]
    : [[0.1, 0.76], [0.29, 0.44], [0.5, 0.66], [0.68, 0.32], [0.9, 0.24]]
  ).map(([x, y]) => [W * x, H * y]);
  // a smooth track through the waypoints (Catmull-Rom)
  const pts = [];
  for (let i = 0; i + 1 < wps.length; i++) {
    const [a, b, c, d] = [wps[Math.max(0, i - 1)], wps[i], wps[i + 1], wps[Math.min(wps.length - 1, i + 2)]];
    for (let j = 0; j <= 24; j++) {
      const t = j / 24;
      for (const q of [0, 1])
        pts.push(0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t));
    }
  }
  const r = Math.max(cellH * 1.9, minDim * 0.022);

  // straight legs of the plan, under the track actually flown
  const legs = {
    tint: TINT.amber,
    mix: 2,
    draw(ctx) {
      ctx.strokeStyle = gray(0.55);
      ctx.lineWidth = cellH * 0.9;
      ctx.setLineDash([cellW * 2, cellW * 3]);
      for (let i = 0; i + 1 < wps.length; i++) line(ctx, ...wps[i], ...wps[i + 1]);
      ctx.setLineDash([]);
    },
  };
  const marks = {
    tint: TINT.amber,
    mix: 3,
    draw(ctx) {
      for (const [x, y] of wps) {
        diamond(ctx, x, y, r * 2.3);
        ctx.fillStyle = gray(0.04);
        ctx.fill();
        ctx.strokeStyle = gray(0.85);
        ctx.lineWidth = cellH * 1.1;
        ctx.stroke();
        diamond(ctx, x, y, r);
        ctx.fillStyle = gray(1);
        ctx.fill();
      }
    },
  };
  const flows = [
    {
      path: new Path(pts, { fade: true }),
      lanes: 3,
      fill: 1,
      speed: cellW * 26,
      base: 1,
      dash: { period: cellW * 14, duty: 0.62, low: 0.3 },
      tint: TINT.cyan,
      mix: 3,
    },
  ];
  return { layers: [contours, legs, marks], flows, flowShare: 0.2, activity: 0.2, ambient: 0.07 };
}
