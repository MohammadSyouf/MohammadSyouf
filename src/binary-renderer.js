// Typographic renderer.
//
// The two glyphs are pre-rendered once into a sprite atlas: for every colour variant
// (silver, and each accent at three mix levels) and every brightness level.
// Each particle is then one sprite from the atlas, placed at whole device pixels.
//
// Two back ends draw the same atlas onto the same <canvas>:
//  - WebGL2 (preferred): every glyph of a frame in one instanced draw call.
//  - Canvas 2D (fallback): one drawImage per glyph; fine for a few thousand glyphs.
// Neither clears the frame: a translucent black wash leaves faint trails behind moving
// characters, as on a slow phosphor.
//
// The WebGL2 back end also lights the scene. Glyphs go to an off-screen buffer, silver ones
// tinted by the stage's colour gradient; the bright parts are blurred at a quarter and a
// sixteenth of the resolution; and a last pass adds that bloom, the glow behind the
// structure, the horizon and a vignette. The Canvas 2D fallback shows the glyphs alone.

class GlyphAtlas {
  constructor(settings) {
    this.settings = settings;
    this.L = settings.render.levels;
    this.canvas = document.createElement('canvas');
    const pal = settings.palette;
    this.variants = [pal.base];
    for (const name of ['cyan', 'blue', 'green', 'amber', 'rose']) {
      const c = pal[name];
      for (let m = 1; m <= 3; m++) {
        const f = m / 3;
        this.variants.push([0, 1, 2].map((k) => Math.round(pal.base[k] + (c[k] - pal.base[k]) * f)));
      }
    }
  }

  build(env, dpr) {
    const { L, settings } = this;
    const pad = Math.ceil(2 * dpr);
    const gw = Math.ceil(env.cellW * dpr) + pad * 2;
    const gh = Math.ceil(env.cellH * dpr) + pad * 2;
    this.gw = gw;
    this.gh = gh;
    const a = this.canvas;
    a.width = gw * 2 * L;
    a.height = gh * this.variants.length;
    const ctx = a.getContext('2d');
    ctx.clearRect(0, 0, a.width, a.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glowAbove = settings.render.glowAbove;
    this.variants.forEach((rgb, v) => {
      for (let g = 0; g < 2; g++) {
        for (let l = 0; l < L; l++) {
          const k = (l + 1) / L;
          const lum = Math.pow(k, 1.15);
          ctx.fillStyle = `rgb(${Math.round(rgb[0] * lum)},${Math.round(rgb[1] * lum)},${Math.round(rgb[2] * lum)})`;
          ctx.font = `${k > 0.6 ? 700 : 500} ${env.fontPx * dpr}px ${settings.fontFamily}`;
          if (k > glowAbove) {
            ctx.shadowColor = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(0.55 * (k - glowAbove)) / (1 - glowAbove)})`;
            ctx.shadowBlur = 2.5 * dpr;
          } else {
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
          }
          ctx.fillText(settings.glyphs[g], (g * L + l) * gw + gw / 2, v * gh + gh / 2 + 0.5 * dpr);
        }
      }
    });
  }
}

// ------------------------------------------------------------------------- Canvas 2D

class Canvas2DRenderer {
  constructor(canvas, ctx, settings) {
    this.kind = 'canvas2d';
    this.canvas = canvas;
    this.ctx = ctx;
    this.settings = settings;
    this.atlas = new GlyphAtlas(settings);
    this.dpr = 1;
    this.drawn = 0;
  }

  configure(env, dpr) {
    this.env = env;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(env.W * dpr));
    this.canvas.height = Math.max(1, Math.round(env.H * dpr));
    this.atlas.build(env, dpr);
    this.clear();
  }

  clear() {
    const [r, g, b] = this.settings.render.background;
    this.ctx.globalAlpha = 1;
    this.ctx.fillStyle = `rgb(${r},${g},${b})`;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  draw(engine, trail) {
    const ctx = this.ctx;
    const [r, g, b] = this.settings.render.background;
    ctx.globalAlpha = 1;
    ctx.fillStyle = trail >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${trail})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const { rx, ry, b: bright, ch, variant } = engine;
    const n = engine.loopCount;
    const { L, gw, gh, canvas: atlas } = this.atlas;
    const hw = gw / 2;
    const hh = gh / 2;
    const dpr = this.dpr;
    const maxX = this.canvas.width;
    const maxY = this.canvas.height;
    let drawn = 0;
    for (let i = 0; i < n; i++) {
      let l = (bright[i] * L) | 0;
      if (l <= 0) continue;
      if (l > L) l = L;
      const X = Math.round(rx[i] * dpr - hw);
      const Y = Math.round(ry[i] * dpr - hh);
      if (X < -gw || Y < -gh || X > maxX || Y > maxY) continue;
      ctx.drawImage(atlas, (ch[i] * L + l - 1) * gw, variant[i] * gh, gw, gh, X, Y, gw, gh);
      drawn++;
    }
    this.drawn = drawn;
  }
}

// ---------------------------------------------------------------------------- WebGL2

const VS = `#version 300 es
in vec4 aInst;            // x, y (device px, top-left), atlas column, atlas row
uniform vec2 uView;       // canvas size in device px
uniform vec2 uCell;       // sprite size in device px
uniform vec2 uAtlas;      // atlas size in device px
uniform vec3 uGradeA;     // tint of silver glyphs at the top left ...
uniform vec3 uGradeB;     // ... and at the bottom right
uniform float uLevels;    // brightness steps per glyph
out vec2 vUv;
out vec3 vTint;
void main() {
  int v = gl_VertexID % 6;
  vec2 c = vec2((v == 1 || v == 2 || v == 4) ? 1.0 : 0.0, (v == 2 || v == 4 || v == 5) ? 1.0 : 0.0);
  vec2 p = aInst.xy + c * uCell;
  vUv = (aInst.zw * uCell + c * uCell) / uAtlas;
  vec2 q = aInst.xy / uView;
  // rows: 0 silver, then each accent at 1/3, 2/3 and 3/3; the silver share takes the tint
  float accent = aInst.w < 0.5 ? 0.0 : (mod(aInst.w - 1.0, 3.0) + 1.0) / 3.0;
  vec3 grade = mix(uGradeA, uGradeB, smoothstep(0.15, 0.85, q.x * 0.5 + q.y * 0.5));
  // the brightest characters burn towards white
  float hot = 0.6 * smoothstep(0.78, 1.0, (mod(aInst.z, uLevels) + 1.0) / uLevels);
  vTint = mix(grade, vec3(1.0), max(accent, hot));
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
in vec3 vTint;
out vec4 o;
void main() { vec4 t = texture(uTex, vUv); o = vec4(t.rgb * vTint, t.a); }`;

const VS_FILL = `#version 300 es
out vec2 vUv;
void main() {
  int v = gl_VertexID;
  vec2 p = vec2(v == 1 ? 3.0 : -1.0, v == 2 ? 3.0 : -1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FS_FILL = `#version 300 es
precision mediump float;
uniform vec4 uColor;
out vec4 o;
void main() { o = uColor; }`;

// Shrinks a buffer by four with a 4x4 box (four bilinear taps), keeping what is above uCut.
const FS_DOWN = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uPx;         // one source texel
uniform float uCut;
in vec2 vUv;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv + uPx * vec2(-1.0, -1.0)).rgb + texture(uTex, vUv + uPx * vec2(1.0, -1.0)).rgb
         + texture(uTex, vUv + uPx * vec2(-1.0, 1.0)).rgb + texture(uTex, vUv + uPx * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float m = max(c.r, max(c.g, c.b));
  o = vec4(c * max(0.0, m - uCut) / max(m, 1e-3), 1.0);
}`;

// Nine-tap Gaussian in five bilinear samples, one axis at a time.
const FS_BLUR = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uStep;
in vec2 vUv;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uStep * 1.384615).rgb + texture(uTex, vUv - uStep * 1.384615).rgb) * 0.316216;
  c += (texture(uTex, vUv + uStep * 3.230769).rgb + texture(uTex, vUv - uStep * 3.230769).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;

const FS_FINAL = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uTight;
uniform sampler2D uWide;
uniform vec2 uGain;       // bloom strength: tight, wide
uniform vec3 uBg;
uniform vec3 uGlow;
uniform vec3 uHorizon;
uniform float uAspect;
in vec2 vUv;
out vec4 o;
void main() {
  vec2 d = (vUv - vec2(0.5, 0.52)) * vec2(min(uAspect, 1.5), 1.0 / max(0.7, min(1.0, uAspect)));
  float glow = exp(-dot(d, d) * 3.4);
  float x = vUv.x - 0.62;
  float hz = exp(-vUv.y * 4.6) * (0.45 + 0.55 * exp(-x * x * 3.2));
  vec3 c = uBg + uGlow * glow + uHorizon * hz;
  c += texture(uTight, vUv).rgb * uGain.x + texture(uWide, vUv).rgb * uGain.y;
  vec2 e = vUv - 0.5;
  c *= 1.0 - 0.75 * smoothstep(0.25, 0.75, dot(e, e) * 1.6);
  c += texture(uScene, vUv).rgb * 1.12;
  // half a step of noise hides banding in the dark gradients
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

class Program {
  constructor(gl, vs, fs) {
    const p = (this.p = gl.createProgram());
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const { name } = gl.getActiveUniform(p, i);
      this.u[name] = gl.getUniformLocation(p, name);
    }
  }
}

class WebGLRenderer {
  constructor(canvas, gl, settings) {
    this.kind = 'webgl2';
    this.canvas = canvas;
    this.gl = gl;
    this.settings = settings;
    this.atlas = new GlyphAtlas(settings);
    this.dpr = 1;
    this.drawn = 0;
    this.capacity = 0;
    this.look = null;
    this.init();
  }

  init() {
    const gl = this.gl;
    this.prog = new Program(gl, VS, FS);
    this.fill = new Program(gl, VS_FILL, FS_FILL);
    this.down = new Program(gl, VS_FILL, FS_DOWN);
    this.blur = new Program(gl, VS_FILL, FS_BLUR);
    this.final = new Program(gl, VS_FILL, FS_FINAL);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const inst = gl.getAttribLocation(this.prog.p, 'aInst');
    gl.enableVertexAttribArray(inst);
    gl.vertexAttribPointer(inst, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(inst, 1);
    gl.bindVertexArray(null);
    this.emptyVao = gl.createVertexArray();
    this.tex = gl.createTexture();
    this.targets = null;
    this.capacity = 0;
  }

  // An off-screen colour buffer.
  target(w, h) {
    const gl = this.gl;
    w = Math.max(1, Math.ceil(w));
    h = Math.max(1, Math.ceil(h));
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.sampling(gl.LINEAR);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  sampling(filter) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  configure(env, dpr) {
    const gl = this.gl;
    this.env = env;
    this.dpr = dpr;
    const w = (this.canvas.width = Math.max(1, Math.round(env.W * dpr)));
    const h = (this.canvas.height = Math.max(1, Math.round(env.H * dpr)));
    this.atlas.build(env, dpr);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.canvas);
    this.sampling(gl.NEAREST);
    for (const t of Object.values(this.targets ?? {})) {
      gl.deleteFramebuffer(t.fb);
      gl.deleteTexture(t.tex);
    }
    // The blur is sized in CSS pixels, so the glow looks the same at any pixel ratio.
    const q = 4 * dpr;
    this.targets = {
      scene: this.target(w, h),
      tight: this.target(w / q, h / q),
      tight2: this.target(w / q, h / q),
      wide: this.target(w / q / 4, h / q / 4),
      wide2: this.target(w / q / 4, h / q / 4),
    };
    this.clear();
  }

  ensure(n) {
    if (n <= this.capacity) return;
    this.capacity = Math.ceil(n * 1.25);
    this.data = new Float32Array(this.capacity * 4);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
  }

  // Makes `t` (or the screen, when null) the place to draw.
  into(t) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
  }

  bind(unit, tex) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  // Fades the scene towards black.
  wash(alpha) {
    const gl = this.gl;
    gl.useProgram(this.fill.p);
    gl.bindVertexArray(this.emptyVao);
    gl.uniform4f(this.fill.u.uColor, 0, 0, 0, alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  clear() {
    const gl = this.gl;
    this.into(this.targets.scene);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // Shrinks src into a, then blurs a (through b) `rounds` times.
  soften(src, a, b, cut, rounds) {
    const gl = this.gl;
    this.into(a);
    gl.useProgram(this.down.p);
    this.bind(0, src.tex);
    gl.uniform1i(this.down.u.uTex, 0);
    gl.uniform2f(this.down.u.uPx, 0.25 / a.w, 0.25 / a.h);
    gl.uniform1f(this.down.u.uCut, cut);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.blur.p);
    gl.uniform1i(this.blur.u.uTex, 0);
    for (let i = 0; i < rounds; i++) {
      this.into(b);
      this.bind(0, a.tex);
      gl.uniform2f(this.blur.u.uStep, 1 / a.w, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.into(a);
      this.bind(0, b.tex);
      gl.uniform2f(this.blur.u.uStep, 0, 1 / a.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  draw(engine, trail) {
    const gl = this.gl;
    const n = engine.loopCount;
    this.ensure(n);
    const { rx, ry, b: bright, ch, variant } = engine;
    const { L, gw, gh } = this.atlas;
    const hw = gw / 2;
    const hh = gh / 2;
    const dpr = this.dpr;
    const maxX = this.canvas.width;
    const maxY = this.canvas.height;
    const d = this.data;
    let k = 0;
    for (let i = 0; i < n; i++) {
      let l = (bright[i] * L) | 0;
      if (l <= 0) continue;
      if (l > L) l = L;
      const X = Math.round(rx[i] * dpr - hw);
      const Y = Math.round(ry[i] * dpr - hh);
      if (X < -gw || Y < -gh || X > maxX || Y > maxY) continue;
      d[k++] = X;
      d[k++] = Y;
      d[k++] = ch[i] * L + l - 1;
      d[k++] = variant[i];
    }
    const count = k >> 2;
    this.drawn = count;
    const T = this.targets;
    const look = this.look;

    // the glyphs, over the fading previous frame
    this.into(T.scene);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.wash(trail >= 1 ? 1 : trail);
    if (count) {
      const u = this.prog.u;
      gl.useProgram(this.prog.p);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, k);
      gl.uniform2f(u.uView, maxX, maxY);
      gl.uniform2f(u.uCell, gw, gh);
      gl.uniform2f(u.uAtlas, this.atlas.canvas.width, this.atlas.canvas.height);
      gl.uniform1f(u.uLevels, L);
      gl.uniform3fv(u.uGradeA, look.a);
      gl.uniform3fv(u.uGradeB, look.b);
      this.bind(0, this.tex);
      gl.uniform1i(u.uTex, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    }

    // the light
    const B = this.settings.render.bloom;
    const bg = this.settings.render.background;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    this.soften(T.scene, T.tight, T.tight2, B.threshold, 1);
    this.soften(T.tight, T.wide, T.wide2, 0, 2);
    this.into(null);
    const f = this.final.u;
    gl.useProgram(this.final.p);
    this.bind(0, T.scene.tex);
    this.bind(1, T.tight.tex);
    this.bind(2, T.wide.tex);
    gl.uniform1i(f.uScene, 0);
    gl.uniform1i(f.uTight, 1);
    gl.uniform1i(f.uWide, 2);
    gl.uniform2f(f.uGain, B.tight, B.wide);
    gl.uniform3f(f.uBg, bg[0] / 255, bg[1] / 255, bg[2] / 255);
    gl.uniform3fv(f.uGlow, look.glow);
    gl.uniform3fv(f.uHorizon, look.horizon);
    gl.uniform1f(f.uAspect, maxX / maxY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

// Picks WebGL2 when it works (or when ?renderer=webgl2), Canvas 2D otherwise (?renderer=2d forces it).
export function createRenderer(canvas, settings, prefer) {
  if (prefer !== '2d') {
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });
      if (gl) return new WebGLRenderer(canvas, gl, settings);
    } catch (e) {
      console.warn('WebGL2 renderer unavailable, using Canvas 2D:', e);
      // a canvas that already has a WebGL context cannot give a 2D one: use a fresh element
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
    }
  }
  return new Canvas2DRenderer(canvas, canvas.getContext('2d', { alpha: false }), settings);
}
