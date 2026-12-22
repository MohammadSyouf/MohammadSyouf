// Stage 4 — flight: a fixed-wing, long-endurance UAV seen from above, on the heading the
// compass showed. Slender fuselage with a satcom/sensor dome at the nose, long straight
// high-aspect wings, a V-tail and a pusher propeller at the tail.
//
// The planform is drawn in its own unit frame (nose at y = -1, propeller at y = +1,
// span ±1.6) and shaded like an engraving: a lit cylinder down the fuselage, a bright
// nose dome, wings darkening towards the tips and trailing edges, bright leading edges,
// dark control-surface lines. Only the dithered binary characters will show it.

import { TINT, PULSE } from '../shape-generator.js';
import { flightInstruments } from '../navigation-geometry.js';
import { gray, linear, polar, radial, shade } from './draw-kit.js';

const RAD = Math.PI / 180;
const FW = 0.088; // fuselage half-width
const SPAN = 1.6; // half-span (a long-endurance UAV spans well beyond its length)

function fuselage(ctx) {
  ctx.beginPath();
  ctx.moveTo(0, -1);
  // bulbous nose: the satcom dome is the widest point
  ctx.bezierCurveTo(FW * 0.9, -1, FW * 1.2, -0.9, FW * 1.15, -0.74);
  ctx.bezierCurveTo(FW * 1.1, -0.6, FW, -0.55, FW, -0.45);
  ctx.lineTo(FW, 0.35);
  ctx.bezierCurveTo(FW, 0.62, 0.04, 0.86, 0.03, 0.95);
  ctx.lineTo(-0.03, 0.95);
  ctx.bezierCurveTo(-0.04, 0.86, -FW, 0.62, -FW, 0.35);
  ctx.lineTo(-FW, -0.45);
  ctx.bezierCurveTo(-FW, -0.55, -FW * 1.1, -0.6, -FW * 1.15, -0.74);
  ctx.bezierCurveTo(-FW * 1.2, -0.9, -FW * 0.9, -1, 0, -1);
  ctx.closePath();
}

// right wing, straight and slender; mirrored for the left
function wing(ctx) {
  ctx.beginPath();
  ctx.moveTo(FW * 0.8, -0.13);
  ctx.lineTo(SPAN - 0.04, -0.05);
  ctx.quadraticCurveTo(SPAN, -0.045, SPAN, -0.01);
  ctx.lineTo(SPAN - 0.02, 0.035);
  ctx.lineTo(FW * 0.8, 0.12);
  ctx.closePath();
}

// one surface of the V-tail, seen from above
function vtail(ctx) {
  ctx.beginPath();
  ctx.moveTo(0.03, 0.6);
  ctx.lineTo(0.5, 0.84);
  ctx.quadraticCurveTo(0.54, 0.87, 0.52, 0.92);
  ctx.lineTo(0.03, 0.82);
  ctx.closePath();
}

export function buildUav(env, nav) {
  const { W, H, cellW, cellH, minDim } = env;
  const hdg = nav.heading;
  const ca = Math.cos(hdg * RAD);
  const sa = Math.sin(hdg * RAD);
  // fit the rotated planform to the screen
  const key = [
    [0, -1], [0, 1], [SPAN, -0.05], [-SPAN, -0.05], [SPAN, 0.035], [-SPAN, 0.035], [0.52, 0.92], [-0.52, 0.92],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of key) {
    const X = x * ca - y * sa;
    const Y = x * sa + y * ca;
    minX = Math.min(minX, X);
    maxX = Math.max(maxX, X);
    minY = Math.min(minY, Y);
    maxY = Math.max(maxY, Y);
  }
  const s = Math.min((W * 0.78) / (maxX - minX), (H * 0.78) / (maxY - minY), minDim * 0.435);
  const C = [W / 2 - ((minX + maxX) / 2) * s, H / 2 - ((minY + maxY) / 2) * s + H * 0.035];
  const u = 1 / s; // one CSS pixel in UAV units

  const body = {
    tint: TINT.base,
    group: 1,
    draw(ctx) {
      ctx.translate(C[0], C[1]);
      ctx.rotate(hdg * RAD);
      ctx.scale(s, s);
      for (const side of [1, -1]) {
        ctx.save();
        ctx.scale(side, 1);
        // wing
        wing(ctx);
        ctx.fillStyle = linear(ctx, 0, 0, SPAN, 0, [[0, 0.92], [0.5, 0.72], [1, 0.56]]);
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = linear(ctx, 0, -0.13, 0, 0.12, [[0, shade(0)], [0.45, shade(0.15)], [1, shade(0.55)]]);
        ctx.fillRect(0, -0.2, SPAN + 0.1, 0.4);
        // flap and aileron lines
        ctx.strokeStyle = shade(0.8);
        ctx.lineWidth = cellH * 0.8 * u;
        ctx.beginPath();
        ctx.moveTo(FW, 0.07);
        ctx.lineTo(SPAN * 0.92, 0.01);
        ctx.moveTo(SPAN * 0.55, 0.01);
        ctx.lineTo(SPAN * 0.55, 0.06);
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = gray(0.72);
        ctx.lineWidth = cellH * 0.9 * u;
        ctx.stroke();
        // leading edge
        ctx.strokeStyle = gray(1);
        ctx.lineWidth = cellH * 1.3 * u;
        ctx.beginPath();
        ctx.moveTo(FW, -0.125);
        ctx.lineTo(SPAN - 0.04, -0.048);
        ctx.stroke();
        // V-tail surface
        vtail(ctx);
        ctx.fillStyle = linear(ctx, 0, 0, 0.52, 0, [[0, 0.82], [1, 0.55]]);
        ctx.fill();
        ctx.strokeStyle = gray(0.9);
        ctx.lineWidth = cellH * 0.9 * u;
        ctx.stroke();
        ctx.restore();
      }
      // fuselage: a dark seam against the wings, then a lit cylinder
      fuselage(ctx);
      ctx.strokeStyle = shade(1);
      ctx.lineWidth = cellW * 2.2 * u;
      ctx.stroke();
      ctx.fillStyle = linear(ctx, -FW, 0, FW, 0, [[0, 0.26], [0.26, 0.6], [0.42, 1], [0.56, 0.9], [0.8, 0.46], [1, 0.22]]);
      ctx.fill();
      ctx.strokeStyle = gray(0.6);
      ctx.lineWidth = cellH * 0.8 * u;
      ctx.stroke();
      // satcom dome: the brightest point, set off by a dark ring
      ctx.beginPath();
      ctx.ellipse(0, -0.78, FW * 0.85, 0.14, 0, 0, Math.PI * 2);
      ctx.strokeStyle = shade(0.7);
      ctx.lineWidth = cellW * 1.2 * u;
      ctx.stroke();
      ctx.fillStyle = radial(ctx, -0.02, -0.82, 0.005, 0, -0.78, 0.13, [[0, 1], [1, 0.8]]);
      ctx.fill();
      // engine intake and exhaust on the spine
      ctx.fillStyle = shade(0.6);
      ctx.fillRect(-FW * 0.45, 0.2, FW * 0.9, 0.05);
      // pusher propeller: a bright blade disc across the tail, with its spinner
      ctx.strokeStyle = gray(0.95);
      ctx.lineWidth = cellH * 1.3 * u;
      ctx.beginPath();
      ctx.moveTo(-0.24, 0.975);
      ctx.lineTo(0.24, 0.975);
      ctx.stroke();
      ctx.fillStyle = gray(1);
      ctx.beginPath();
      ctx.arc(0, 0.97, 0.035, 0, Math.PI * 2);
      ctx.fill();
    },
  };

  // Navigation lights, as on a real aircraft: red on the port wing tip, green on the
  // starboard one. They breathe slowly.
  const light = (side, tint) => ({
    tint,
    mix: 3,
    group: 1,
    pulse: PULSE.blink,
    phase: () => 0,
    draw(ctx) {
      const [x, y] = polar(C[0], C[1], SPAN * s * 0.985, hdg + 90 * side);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(cellH * 1.7, s * 0.04), 0, Math.PI * 2);
      ctx.fillStyle = gray(1);
      ctx.fill();
    },
  });

  const inst = flightInstruments(env, nav, C, s);

  return {
    layers: [...inst.layers, body, light(-1, TINT.rose), light(1, TINT.green)],
    flows: inst.flows,
    flowShare: 0.1,
    activity: 0.06,
    ambient: 0.11,
    // the UAV rides gently: a slow sway and a small roll about its centre
    transform(t, tf) {
      const a = 0.9 * RAD * Math.sin(t * 0.27);
      tf.cx = C[0];
      tf.cy = C[1];
      tf.cos = Math.cos(a);
      tf.sin = Math.sin(a);
      tf.dx = 6 * Math.sin(t * 0.37);
      tf.dy = 4 * Math.sin(t * 0.29 + 1);
    },
  };
}
