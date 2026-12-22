// Navigation geometry: the binary streams of the transformation, the reference frame
// (compass rose, graticule, range rings, heading, bearing, waypoints, the flight path),
// and the restrained instrumentation that surrounds the UAV.

import { TINT, PULSE, Path, cubic } from './shape-generator.js';
import { gray, diamond, line, polar, radial, text } from './shapes/draw-kit.js';

const RAD = Math.PI / 180;

// ---------------------------------------------------------------------------------------
// Stage 3a — streams: the dissolved silicon flows as bundles of binary text that pinch
// together at the centre of the screen, carrying packets of brighter characters.

export function buildStreams(env) {
  const { W, H, cellW, minDim, portrait } = env;
  const K = portrait ? 7 : 9;
  const spacing = (portrait ? H * 0.08 : H * 0.085);
  const cx = W / 2;
  const cy = H / 2;
  const flows = [];
  for (let k = 0; k < K; k++) {
    const off = (k - (K - 1) / 2) * spacing;
    const pts = [];
    const n = 96;
    for (let i = 0; i <= n; i++) {
      const x = -W * 0.12 + (i / n) * W * 1.24;
      const u = Math.min(1, Math.abs(x - cx) / (W / 2));
      const pinch = 0.16 + 0.84 * Math.pow(u, 1.3);
      const wave = Math.sin(x / minDim * 5.2 + k * 0.9) * spacing * 0.35 * u;
      pts.push(x, cy + off * pinch + wave);
    }
    const centre = 1 - Math.abs(k - (K - 1) / 2) / ((K - 1) / 2);
    flows.push({
      path: new Path(pts, { fade: false }),
      lanes: 3 + Math.round(centre * 3),
      fill: 0.82,
      speed: cellW * (14 + 10 * centre + (k % 3) * 4),
      base: 0.66 + 0.34 * centre,
      profile: 0.35,
      dash: { period: cellW * (22 + (k % 4) * 9), duty: 0.62, low: 0.35, offset: k * 0.37 },
      tint: k % 4 === 1 ? TINT.cyan : k % 4 === 3 ? TINT.blue : TINT.base,
      mix: 2,
    });
  }
  return { flows, flowShare: 0.8, activity: 0.7, ambient: 0.12 };
}

// ---------------------------------------------------------------------------------------
// Shared pieces

function dashed(ctx, cellW, on, off) {
  ctx.setLineDash([cellW * on, cellW * off]);
}

function graticuleLayer(env, v, angleDeg) {
  const { W, H, minDim, cellH } = env;
  return {
    tint: TINT.base,
    pulse: PULSE.sweep,
    phase: (x, y) => Math.atan2(x - W / 2, -(y - H / 2)),
    draw(ctx) {
      const g = minDim * 0.16;
      ctx.translate(W / 2, H / 2);
      ctx.rotate(angleDeg * RAD);
      ctx.strokeStyle = gray(v);
      ctx.lineWidth = cellH * 0.75;
      const R = Math.hypot(W, H) * 0.6;
      for (let y = -Math.ceil(R / g) * g; y <= R; y += g) {
        ctx.beginPath();
        ctx.moveTo(-R, y);
        ctx.quadraticCurveTo(0, y - g * 0.18, R, y);
        ctx.stroke();
      }
      for (let x = -Math.ceil(R / g) * g; x <= R; x += g) {
        ctx.beginPath();
        ctx.moveTo(x, -R);
        ctx.quadraticCurveTo(x * 0.9, 0, x, R);
        ctx.stroke();
      }
    },
  };
}

// ---------------------------------------------------------------------------------------
// Stage 3b — the reference frame.

export function buildNavigation(env, nav) {
  const { W, H, cellW, cellH, minDim, portrait } = env;
  const cx = W / 2;
  const cy = H / 2;
  const Rc = 0.42 * Math.min(H, W * 0.8);
  const hdg = nav.heading;
  const sweepPhase = (x, y) => Math.atan2(x - cx, -(y - cy));

  // Flight path: in from the lower left, through the centre, out along the heading.
  const dir = [Math.sin(hdg * RAD), -Math.cos(hdg * RAD)];
  const far = Math.hypot(W, H);
  const pts = cubic([-W * 0.1, H * 0.92], [W * 0.22, H * 1.0], [cx - dir[0] * Rc * 1.1, cy - dir[1] * Rc * 1.1], [cx, cy], 60);
  pts.push(cx + dir[0] * far * 0.6, cy + dir[1] * far * 0.6);
  const flightPath = new Path(pts, { fade: true });
  const wps = [];
  for (const s of [0.22, 0.42]) {
    const o = new Float32Array(4);
    flightPath.eval(s, o);
    wps.push([o[0], o[1]]);
  }
  for (const r of [0.62, 1.35]) {
    const p = [cx + dir[0] * Rc * r, cy + dir[1] * Rc * r];
    if (p[0] > cellW * 4 && p[0] < W - cellW * 4 && p[1] > cellH * 4 && p[1] < H - cellH * 4) wps.push(p);
  }

  const compassLayer = {
    tint: TINT.base,
    pulse: PULSE.sweep,
    phase: sweepPhase,
    draw(ctx) {
      // the card: faint at the centre, lighter towards the bezel
      ctx.beginPath();
      ctx.arc(cx, cy, Rc, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, cx, cy, 0, cx, cy, Rc, [[0, 0.05], [0.6, 0.1], [0.84, 0.17], [0.87, 0.34], [1, 0.42]]);
      ctx.fill();
      ctx.strokeStyle = gray(0.98);
      ctx.lineWidth = cellH * 1.7;
      ctx.stroke();
      ctx.strokeStyle = gray(0.5);
      ctx.lineWidth = cellH * 0.9;
      ctx.beginPath();
      ctx.arc(cx, cy, Rc * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      for (let a = 0; a < 360; a += 5) {
        const major = a % 30 === 0;
        const [x0, y0] = polar(cx, cy, major ? Rc * 0.8 : Rc * 0.87, a);
        const [x1, y1] = polar(cx, cy, Rc * (major ? 1.0 : 0.94), a);
        ctx.strokeStyle = gray(major ? 0.95 : 0.6);
        ctx.lineWidth = major ? cellW * 1.6 : cellW * 1.1;
        line(ctx, x0, y0, x1, y1);
      }
      // range ring
      ctx.strokeStyle = gray(0.5);
      ctx.lineWidth = cellH * 0.9;
      dashed(ctx, cellW, 3, 3);
      for (const r of [0.55]) {
        ctx.beginPath();
        ctx.arc(cx, cy, Rc * r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    },
  };

  // drawn without the radar sweep, so the centre stays lit
  const roseLayer = {
    tint: TINT.base,
    draw(ctx) {
      // the rose: eight points, each with a lit and a shaded facet
      for (const [first, len, lit, dark] of [[45, 0.36, 0.7, 0.3], [0, 0.54, 1, 0.42]]) {
        for (let a = first; a < 360 + first; a += 90) {
          const tip = polar(cx, cy, Rc * len, a);
          for (const [side, v] of [[-45, lit], [45, dark]]) {
            const w = polar(cx, cy, Rc * 0.17, a + side);
            ctx.fillStyle = gray(v);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(tip[0], tip[1]);
            ctx.lineTo(w[0], w[1]);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      // cardinal letters E S W
      const px = Math.max(cellH * 9.5, Rc * 0.23);
      for (const [l, a] of [['E', 90], ['S', 180], ['W', 270]]) {
        const [x, y] = polar(cx, cy, Rc * 0.7, a);
        text(ctx, env, l, x, y, px, 1, 'center', 700);
      }
    },
  };

  const pathUnder = {
    tint: TINT.base,
    draw(ctx) {
      ctx.strokeStyle = gray(0.22);
      ctx.lineWidth = cellH * 0.9;
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.stroke();
      // bearing line to the second waypoint
      ctx.strokeStyle = gray(0.45);
      dashed(ctx, cellW, 2, 3);
      line(ctx, cx, cy, wps[1][0], wps[1][1]);
      ctx.setLineDash([]);
    },
  };

  const amberLayer = {
    tint: TINT.amber,
    mix: 3,
    draw(ctx) {
      // N marker, heading needle, heading bug, bearing arc and readout
      const px = Math.max(cellH * 9.5, Rc * 0.23);
      const [nx, ny] = polar(cx, cy, Rc * 0.7, 0);
      text(ctx, env, 'N', nx, ny, px, 1, 'center', 700);
      const [hx, hy] = polar(cx, cy, Rc * 0.78, hdg);
      ctx.strokeStyle = gray(0.95);
      ctx.lineWidth = cellH * 1.3;
      line(ctx, cx, cy, hx, hy);
      const [a1x, a1y] = polar(hx, hy, Rc * 0.09, hdg + 150);
      const [a2x, a2y] = polar(hx, hy, Rc * 0.09, hdg - 150);
      ctx.fillStyle = gray(1);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(a1x, a1y);
      ctx.lineTo(a2x, a2y);
      ctx.closePath();
      ctx.fill();
      const [bx, by] = polar(cx, cy, Rc * 1.06, hdg);
      const [b1x, b1y] = polar(cx, cy, Rc * 1.15, hdg - 4);
      const [b2x, b2y] = polar(cx, cy, Rc * 1.15, hdg + 4);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(b1x, b1y);
      ctx.lineTo(b2x, b2y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = gray(0.7);
      ctx.lineWidth = cellH * 1.0;
      ctx.beginPath();
      ctx.arc(cx, cy, Rc * 0.45, -Math.PI / 2, (hdg - 90) * RAD);
      ctx.stroke();
      // readout beside the compass (landscape) or under it (portrait)
      const lines = nav.readout ? [nav.readout] : ['HDG', String(Math.round(hdg)).padStart(3, '0')];
      const chars = Math.max(...lines.map((l) => l.length));
      // beside the compass, on the side away from the flight path out
      const right = dir[0] < 0;
      const x = right ? cx + Rc * 1.2 : cx - Rc * 1.2;
      const free = (right ? W - x : x) - cellW * 6;
      const rpx = Math.min(Math.max(cellH * 11, minDim * 0.11), portrait ? Infinity : free / (chars * 0.62));
      if (!portrait) {
        lines.forEach((l, k) => text(ctx, env, l, x, cy + Rc * 0.3 + k * rpx * 0.95, rpx, k ? 1 : 0.8, right ? 'left' : 'right', 700));
      } else if (cy + Rc * 1.3 + rpx < H) {
        text(ctx, env, lines.join(' '), cx, cy + Rc * 1.3, rpx, 1, 'center', 700);
      }
    },
  };

  const waypointLayer = {
    tint: TINT.amber,
    mix: 3,
    pulse: PULSE.blink,
    phase: (x, y) => x * 0.01 + y * 0.013,
    draw(ctx) {
      const r = Math.max(cellH * 1.6, minDim * 0.018);
      wps.forEach(([x, y]) => {
        diamond(ctx, x, y, r);
        ctx.fillStyle = gray(0.95);
        ctx.fill();
        diamond(ctx, x, y, r * 2);
        ctx.strokeStyle = gray(0.6);
        ctx.lineWidth = cellH * 0.9;
        ctx.stroke();
      });
    },
  };

  const flows = [
    {
      path: flightPath,
      lanes: 2,
      fill: 0.9,
      speed: cellW * 24,
      base: 0.85,
      dash: { period: cellW * 10, duty: 0.55, low: 0.15 },
      tint: TINT.cyan,
      mix: 2,
    },
  ];

  return {
    layers: [graticuleLayer(env, 0.26, -10), pathUnder, compassLayer, roseLayer, waypointLayer, amberLayer],
    flows,
    flowShare: 0.15,
    activity: 0.15,
    ambient: 0.12,
  };
}

// ---------------------------------------------------------------------------------------
// Instruments around the UAV (Stage 4): the path flown, the path ahead, waypoints,
// a heading arc with its bug and readout, a faint range ring. Kept dim; the UAV leads.

export function flightInstruments(env, nav, C, s) {
  const { W, H, cellW, cellH, minDim } = env;
  const hdg = nav.heading;
  const dir = [Math.sin(hdg * RAD), -Math.cos(hdg * RAD)];
  const perp = [-dir[1], dir[0]];
  const inside = (p, m) => p[0] > m && p[0] < W - m && p[1] > m && p[1] < H - m;
  const margin = cellH * 4;

  // How far ahead along the heading stays on screen; the arc sits just past the nose and
  // the waypoint beyond it only if there is room.
  let room = s * 3;
  while (room > s && !inside([C[0] + dir[0] * room, C[1] + dir[1] * room], margin)) room -= s * 0.04;
  const Ra = Math.max(s * 1.08, Math.min(s * 1.22, room - cellH * 3));
  const showWp = room > Ra + cellH * 8;
  const wpD = showWp ? room - cellH : Ra - cellH * 2;
  const nose = [C[0] + dir[0] * s, C[1] + dir[1] * s];
  const tail = [C[0] - dir[0] * s * 0.98, C[1] - dir[1] * s * 0.98];
  const wp1 = [C[0] + dir[0] * wpD, C[1] + dir[1] * wpD];

  // the path flown: from behind and to the side, curving into the tail
  const back = Math.hypot(W, H) * 0.7;
  const p0 = [C[0] - dir[0] * back + perp[0] * minDim * 0.35, C[1] - dir[1] * back + perp[1] * minDim * 0.35];
  const trail = cubic(p0, [p0[0] + dir[0] * back * 0.45, p0[1] + dir[1] * back * 0.45], [tail[0] - dir[0] * s * 0.9, tail[1] - dir[1] * s * 0.9], tail, 60);
  const trailPath = new Path(trail, { fade: true });

  const label = String(hdg).padStart(3, '0');

  const instLayer = {
    tint: TINT.base,
    draw(ctx) {
      // range ring
      ctx.strokeStyle = gray(0.3);
      ctx.lineWidth = cellH * 0.85;
      ctx.setLineDash([cellW * 2, cellW * 4]);
      ctx.beginPath();
      ctx.arc(C[0], C[1], s * 1.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // heading arc with ticks
      ctx.strokeStyle = gray(0.75);
      ctx.lineWidth = cellH * 1.1;
      ctx.beginPath();
      ctx.arc(C[0], C[1], Ra, (hdg - 22 - 90) * RAD, (hdg + 22 - 90) * RAD);
      ctx.stroke();
      for (let a = -20; a <= 20; a += 5) {
        const major = a % 10 === 0;
        const [x0, y0] = polar(C[0], C[1], Ra, hdg + a);
        const [x1, y1] = polar(C[0], C[1], Ra + (major ? cellH * 2.4 : cellH * 1.3), hdg + a);
        ctx.strokeStyle = gray(major ? 0.9 : 0.65);
        ctx.lineWidth = cellW * 1.2;
        line(ctx, x0, y0, x1, y1);
      }
      // the path flown, faint underlay
      ctx.strokeStyle = gray(0.16);
      ctx.lineWidth = cellH * 0.85;
      ctx.beginPath();
      ctx.moveTo(trail[0], trail[1]);
      for (let i = 2; i < trail.length; i += 2) ctx.lineTo(trail[i], trail[i + 1]);
      ctx.stroke();
    },
  };

  const amberLayer = {
    tint: TINT.amber,
    mix: 3,
    draw(ctx) {
      // the path ahead, dashed, to the waypoint
      ctx.strokeStyle = gray(0.5);
      ctx.lineWidth = cellH * 0.95;
      ctx.setLineDash([cellW * 2, cellW * 3]);
      line(ctx, nose[0] + dir[0] * s * 0.1, nose[1] + dir[1] * s * 0.1, wp1[0], wp1[1]);
      ctx.setLineDash([]);
      // heading bug and readout
      const [bx, by] = polar(C[0], C[1], Ra - cellH * 0.6, hdg);
      const [b1x, b1y] = polar(C[0], C[1], Ra - cellH * 3.2, hdg - 3.5);
      const [b2x, b2y] = polar(C[0], C[1], Ra - cellH * 3.2, hdg + 3.5);
      ctx.fillStyle = gray(0.95);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(b1x, b1y);
      ctx.lineTo(b2x, b2y);
      ctx.closePath();
      ctx.fill();
      const px = Math.max(cellH * 9, minDim * 0.08);
      for (const off of [0, 32, -32, 40]) {
        const [tx, ty] = polar(C[0], C[1], Ra + cellH * 2.6 + px * 0.9, hdg + off);
        if (inside([tx, ty], px * 1.8)) {
          text(ctx, env, label, tx, ty, px, 1, 'center', 700);
          break;
        }
      }
    },
  };

  const wpLayer = {
    tint: TINT.amber,
    mix: 3,
    pulse: PULSE.blink,
    phase: () => 0,
    draw(ctx) {
      if (!showWp) return;
      const r = Math.max(cellH * 1.5, minDim * 0.016);
      diamond(ctx, wp1[0], wp1[1], r);
      ctx.fillStyle = gray(0.95);
      ctx.fill();
      diamond(ctx, wp1[0], wp1[1], r * 2);
      ctx.strokeStyle = gray(0.55);
      ctx.lineWidth = cellH * 0.9;
      ctx.stroke();
    },
  };

  const flows = [
    {
      path: trailPath,
      lanes: 1,
      fill: 0.95,
      speed: cellW * 26,
      base: 0.62,
      dash: { period: cellW * 9, duty: 0.6, low: 0.1 },
      tint: TINT.cyan,
      mix: 3,
    },
  ];
  // two thin vapour trails from the wing tips
  for (const side of [-1, 1]) {
    const tip = [C[0] - perp[0] * side * s * 1.57, C[1] - perp[1] * side * s * 1.57];
    const len = s * 1.5;
    const end = [tip[0] - dir[0] * len, tip[1] - dir[1] * len];
    flows.push({
      path: new Path([tip[0], tip[1], end[0], end[1]], { fade: true }),
      lanes: 1,
      fill: 0.8,
      speed: cellW * 20,
      base: 0.4,
      dash: { period: cellW * 14, duty: 0.7, low: 0.3 },
    });
  }

  return { layers: [graticuleLayer(env, 0.13, -10), instLayer, amberLayer, wpLayer], flows };
}
