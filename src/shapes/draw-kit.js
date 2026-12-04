// Drawing helpers for the invisible guide layers. Grey level = intensity (0 black .. 1 white).
// These only ever draw onto the hidden grid-resolution raster in shape-generator.js.

export function gray(v) {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${c},${c},${c})`;
}

export function shade(a) {
  return `rgba(0,0,0,${Math.max(0, Math.min(1, a))})`;
}

export function linear(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, v] of stops) g.addColorStop(o, typeof v === 'string' ? v : gray(v));
  return g;
}

export function radial(ctx, x0, y0, r0, x1, y1, r1, stops) {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [o, v] of stops) g.addColorStop(o, typeof v === 'string' ? v : gray(v));
  return g;
}

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function poly(ctx, pts, close = false) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  if (close) ctx.closePath();
}

export function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

export function text(ctx, env, str, x, y, px, v, align = 'center', weight = 800, thicken = 0) {
  ctx.font = `${weight} ${px}px ${env.fontFamily}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = gray(v);
  ctx.fillText(str, x, y);
  if (thicken > 0) {
    ctx.strokeStyle = gray(v);
    ctx.lineWidth = thicken;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
  }
}

export function diamond(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
}

// Point at bearing `deg` (clockwise from screen-up) and distance r from (cx, cy).
export function polar(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}
