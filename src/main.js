// FROM SILICON TO SKY. — entry point.
// Wires the particle engine, shape generator, morph engine, timeline and renderer together,
// runs the frame loop, and handles the few controls.

import { settings } from '../config/animation-settings.js';
import { mulberry32, clamp, ValueNoise } from './util.js';
import { ParticleEngine } from './particle-engine.js';
import { MorphEngine } from './morph-engine.js';
import { createRenderer } from './binary-renderer.js';
import { ShapeRaster, buildState } from './shape-generator.js';
import { UniverseField } from './universe-field.js';
import { AnimationTimeline } from './animation-timeline.js';
import { PerformanceManager } from './performance-manager.js';
import { shapes } from './shapes/index.js';

const params = new URLSearchParams(location.search);
if (params.has('hdg')) settings.navigation.heading = Number(params.get('hdg')) || 0;
const seed = Number(params.get('seed')) || settings.seed;
const manual = params.get('manual') === '1';
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const timeScale = clamp(Number(params.get('speed')) || (reducedMotion ? 0.7 : 1), 0.1, 8);

const canvas = document.getElementById('art');
const stageEl = document.getElementById('stage');
const controlsEl = document.getElementById('controls');
const stepsEl = document.getElementById('steps');

const rng = mulberry32(seed);
const noise = new ValueNoise(mulberry32(seed ^ 0x9e3779b9));
const perf = new PerformanceManager(settings);
const renderer = createRenderer(canvas, settings, params.get('renderer'));
const raster = new ShapeRaster();
const timeline = new AnimationTimeline(settings.timeline);

let densityName = params.get('density') in settings.density.factor ? params.get('density') : settings.density.initial;
let colorOn = params.get('mono') !== '1';
const maxN = Math.min(65535, Math.ceil(settings.particles.max.high * Math.max(...Object.values(settings.density.factor))));
const engine = new ParticleEngine(maxN, rng, settings.motion);
const morph = new MorphEngine(engine, rng);

let env = null;
let field = null;
let count = 0;
const cache = new Map();
let simT = 0;
let paused = false;
let started = false;

function makeEnv() {
  const W = Math.max(1, window.innerWidth);
  const H = Math.max(1, window.innerHeight);
  const g = settings.grid;
  const fontPx = clamp(Math.sqrt(W * H) / g.divisor, g.minFontPx, g.maxFontPx);
  const cellW = fontPx * g.cellWidth;
  const cellH = fontPx * g.lineHeight;
  const cols = Math.ceil(W / cellW);
  const rows = Math.ceil(H / cellH);
  return {
    W, H, fontPx, cellW, cellH, cols, rows,
    ox: (W - cols * cellW) / 2,
    oy: (H - rows * cellH) / 2,
    minDim: Math.min(W, H),
    portrait: W < H * 0.85,
    fontFamily: settings.fontFamily,
  };
}

function built(name) {
  let b = cache.get(name);
  if (!b) {
    const def = shapes[name](env, settings);
    b = buildState(name, def, env, count, raster, settings.particles);
    cache.set(name, b);
  }
  return b;
}

// (Re)build everything that depends on the screen size or the particle count.
function rebuild() {
  const prevLoop = engine.loopCount;
  env = makeEnv();
  count = Math.min(maxN, perf.particleCount(env, settings.density.factor[densityName]));
  // particles joining the artwork start invisible, somewhere on screen
  for (let i = prevLoop; i < count; i++) {
    engine.x[i] = rng() * env.W;
    engine.y[i] = rng() * env.H;
    engine.b[i] = 0;
  }
  engine.freezeAll();
  field = new UniverseField(env, count, mulberry32(seed + 7), noise, settings.universe);
  engine.setEnv(env, field);
  cache.clear();
  renderer.configure(env, perf.dpr());
}

function setLabel(st, isReturn) {
  const label = isReturn && st.returnName ? `${st.label} — ${st.returnName}` : `${st.label} — ${st.name}`;
  if (stageEl.textContent !== label) stageEl.textContent = label;
}

function onEnter(st, index, tStart, isReturn) {
  const p = !started ? settings.intro : st.arrive;
  started = true;
  morph.morph(built(st.state), p, tStart, count);
  setLabel(st, isReturn);
  pendingReturnLabel = isReturn ? st : null;
}

let pendingReturnLabel = null;

// Re-form the current state after a size or density change.
function reflow() {
  rebuild();
  morph.morph(built(timeline.step.state), settings.reflow, simT, count);
}

// The light of the current stage, eased from one stage to the next. Colours are 0..1;
// in mono mode the tint is neutral and the glow loses its hue.
const look = { a: new Float32Array(3), b: new Float32Array(3), glow: new Float32Array(3), horizon: new Float32Array(3) };

function updateLook(ease) {
  const grade = timeline.step.grade;
  for (const key in look) {
    const c = grade[key];
    const tint = key === 'a' || key === 'b';
    const grey = tint ? 255 : (c[0] + c[1] + c[2]) / 4;
    for (let k = 0; k < 3; k++) look[key][k] += ((colorOn ? c[k] : grey) / 255 - look[key][k]) * ease;
  }
}

function step(dt) {
  simT += dt;
  timeline.tick(simT, onEnter);
  updateLook(1 - Math.exp(-dt * settings.render.gradeSpeed));
  if (pendingReturnLabel && !timeline.phase(simT).arriving) {
    setLabel(pendingReturnLabel, false);
    pendingReturnLabel = null;
  }
  engine.update(simT, dt, colorOn);
}

// ------------------------------------------------------------------------------- loop
let last = performance.now();
let rafId = 0;
let fpsEma = 60;

function frame(now) {
  const wall = now - last;
  last = now;
  const dt = Math.min(settings.motion.maxDt, wall / 1000) * timeScale;
  step(dt);
  renderer.draw(engine, settings.render.trail);
  updateSteps();
  if (wall > 0 && wall < 250) fpsEma += (1000 / wall - fpsEma) * 0.05;
  const q = perf.sample(wall, wall / 1000);
  if (q === 'dpr') renderer.configure(env, perf.dpr());
  else if (q === 'count') reflow();
  rafId = requestAnimationFrame(frame);
}

function play() {
  if (!paused || manual) return;
  paused = false;
  last = performance.now();
  rafId = requestAnimationFrame(frame);
  updateButtons();
}

function pause() {
  if (paused) return;
  paused = true;
  cancelAnimationFrame(rafId);
  updateButtons();
}

// ---------------------------------------------------------------------------- controls
const buttons = {};
function updateButtons() {
  if (!buttons.pause) return;
  buttons.pause.textContent = paused ? 'PLAY' : 'PAUSE';
  buttons.color.textContent = colorOn ? 'COLOUR' : 'MONO';
  buttons.density.textContent = `DENSITY ${densityName.toUpperCase()}`;
}

function cycleDensity() {
  const o = settings.density.order;
  densityName = o[(o.indexOf(densityName) + 1) % o.length];
  reflow();
  updateButtons();
}

function restart() {
  timeline.reset(simT);
  timeline.tick(simT, onEnter);
}

function goTo(index) {
  timeline.jump(index, simT);
  timeline.tick(simT, onEnter);
  updateSteps();
}

// One segment per stage: shows where the cycle is, and jumps to a stage when pressed.
const segments = [];
function setupSteps() {
  settings.timeline.forEach((st, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = st.name;
    b.setAttribute('aria-label', `Go to ${st.name}`);
    b.appendChild(document.createElement('i'));
    b.addEventListener('click', () => goTo(i));
    stepsEl.appendChild(b);
    segments.push(b);
  });
}

let litStep = -1;
function updateSteps() {
  const at = Math.max(0, timeline.index);
  if (at !== litStep) {
    litStep = at;
    segments.forEach((b, i) => {
      b.firstChild.style.transform = i < at ? 'scaleX(1)' : 'scaleX(0)';
      if (i === at) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
  }
  segments[at].firstChild.style.transform = `scaleX(${timeline.phase(simT).progress.toFixed(3)})`;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function setupControls() {
  const make = (key, title, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = title;
    b.dataset.key = key;
    b.addEventListener('click', fn);
    controlsEl.appendChild(b);
    buttons[key] = b;
  };
  make('pause', 'Pause / resume (space)', () => (paused ? play() : pause()));
  make('restart', 'Restart the transformation (R)', restart);
  make('color', 'Colour accents / monochrome (C)', () => {
    colorOn = !colorOn;
    updateButtons();
  });
  make('density', 'Particle density (D)', cycleDensity);
  make('fullscreen', 'Fullscreen (F)', toggleFullscreen);
  buttons.restart.textContent = 'RESTART';
  buttons.fullscreen.textContent = 'FULLSCREEN';
  if (!document.fullscreenEnabled) buttons.fullscreen.hidden = true;
  updateButtons();

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLButtonElement && e.key === ' ') return;
    if (e.key === ' ') {
      e.preventDefault();
      paused ? play() : pause();
    } else if (e.key === 'r' || e.key === 'R') restart();
    else if (e.key === 'ArrowRight') goTo((timeline.index + 1) % settings.timeline.length);
    else if (e.key === 'ArrowLeft') goTo((timeline.index + settings.timeline.length - 1) % settings.timeline.length);
    else if (e.key === 'c' || e.key === 'C') buttons.color.click();
    else if (e.key === 'd' || e.key === 'D') cycleDensity();
    else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  });

  // Controls fade out when the pointer is still.
  let idle = 0;
  const wake = () => {
    document.body.classList.add('awake');
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.remove('awake'), 3200);
  };
  window.addEventListener('pointermove', wake, { passive: true });
  window.addEventListener('pointerdown', wake, { passive: true });
  controlsEl.addEventListener('focusin', wake);

  if (!reducedMotion) {
    const P = engine.pointer;
    window.addEventListener('pointermove', (e) => {
      P.x = e.clientX;
      P.y = e.clientY;
      P.active = true;
    }, { passive: true });
    const off = () => (P.active = false);
    document.addEventListener('pointerleave', off);
    window.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && off());
    window.addEventListener('blur', off);
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(reflow, 220);
  });
}

// ------------------------------------------------------------------------------- start
function init() {
  if (params.get('ui') === '0') document.body.classList.add('no-ui');
  if (params.get('ui') === 'title') document.body.classList.add('title-only');
  renderer.look = look;
  rebuild();
  setupControls();
  setupSteps();
  // ?stage=NAME opens the artwork on that stage
  const first = settings.timeline.findIndex((st) => st.state === params.get('stage'));
  if (first > 0) timeline.jump(first, 0);
  timeline.tick(0, onEnter);
  updateLook(1);
  // Optional fast-forward (?t=SECONDS), used for testing and stills.
  const tJump = Number(params.get('t')) || 0;
  while (simT < tJump) step(Math.min(1 / 30, tJump - simT));
  renderer.draw(engine, 1);
  updateSteps();
  if (!manual) {
    last = performance.now();
    rafId = requestAnimationFrame(frame);
  } else paused = true;

  // The GPU may drop the WebGL context (driver reset, many tabs): rebuild it when it returns.
  renderer.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  renderer.canvas.addEventListener('webglcontextrestored', () => {
    renderer.init();
    renderer.configure(env, perf.dpr());
  });

  document.addEventListener('visibilitychange', () => {
    last = performance.now();
  });
}

// Inspection hooks for automated checks and capture.
window.__fsts = {
  get simT() {
    return simT;
  },
  get count() {
    return count;
  },
  get drawn() {
    return renderer.drawn;
  },
  get fps() {
    return fpsEma;
  },
  get stage() {
    return stageEl.textContent;
  },
  get state() {
    return timeline.step.state;
  },
  get cycleLength() {
    return timeline.cycleLength;
  },
  get dpr() {
    return renderer.dpr;
  },
  get tier() {
    return perf.tier;
  },
  get renderer() {
    return renderer.kind;
  },
  get env() {
    return env;
  },
  sample(k = 50) {
    const out = [];
    const n = engine.loopCount;
    for (let j = 0; j < k; j++) {
      const i = Math.floor((j * n) / k);
      out.push([i, engine.rx[i], engine.ry[i], engine.b[i], engine.ch[i]]);
    }
    return out;
  },
  shapeCounts() {
    const out = {};
    for (const [name, b] of cache) out[name] = { static: b.staticTargets.count, flow: b.flowTargets.count };
    return out;
  },
  // internals, for profiling
  engine,
  renderer,
  step,
  advance(seconds, fps = 30) {
    const n = Math.max(1, Math.round(seconds * fps));
    for (let k = 0; k < n; k++) {
      step(1 / fps);
      renderer.draw(engine, settings.render.trail);
    }
    updateSteps();
  },
};

const fontReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
fontReady.then(init, init);
