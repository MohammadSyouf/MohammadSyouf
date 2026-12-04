// Typographic renderer.
//
// The two glyphs are pre-rendered once into a sprite atlas: for every colour variant
// (silver, and cyan / blue / green / amber at three mix levels) and every brightness level.
// Each particle is then one sprite from the atlas, placed at whole device pixels.
//
// Two back ends draw the same atlas onto the same <canvas>:
//  - WebGL2 (preferred): every glyph of a frame in one instanced draw call.
//  - Canvas 2D (fallback): one drawImage per glyph; fine for a few thousand glyphs.
// Neither clears the frame: a translucent black wash leaves faint trails behind moving
// characters, as on a slow phosphor.

class GlyphAtlas {
  constructor(settings) {
    this.settings = settings;
    this.L = settings.render.levels;
    this.canvas = document.createElement('canvas');
    const pal = settings.palette;
    this.variants = [pal.base];
    for (const name of ['cyan', 'blue', 'green', 'amber']) {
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
    ctx.font = `${env.fontPx * dpr}px ${settings.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glowAbove = settings.render.glowAbove;
    this.variants.forEach((rgb, v) => {
      for (let g = 0; g < 2; g++) {
        for (let l = 0; l < L; l++) {
          const k = (l + 1) / L;
          const lum = Math.pow(k, 1.15);
          ctx.fillStyle = `rgb(${Math.round(rgb[0] * lum)},${Math.round(rgb[1] * lum)},${Math.round(rgb[2] * lum)})`;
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
out vec2 vUv;
void main() {
  int v = gl_VertexID % 6;
  vec2 c = vec2((v == 1 || v == 2 || v == 4) ? 1.0 : 0.0, (v == 2 || v == 4 || v == 5) ? 1.0 : 0.0);
  vec2 p = aInst.xy + c * uCell;
  vUv = (aInst.zw * uCell + c * uCell) / uAtlas;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
void main() { o = texture(uTex, vUv); }`;

const VS_FILL = `#version 300 es
void main() {
  int v = gl_VertexID;
  gl_Position = vec4(v == 1 ? 3.0 : -1.0, v == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

const FS_FILL = `#version 300 es
precision mediump float;
uniform vec4 uColor;
out vec4 o;
void main() { o = uColor; }`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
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
    this.init();
  }

  init() {
    const gl = this.gl;
    this.prog = compile(gl, VS, FS);
    this.fill = compile(gl, VS_FILL, FS_FILL);
    this.loc = {
      inst: gl.getAttribLocation(this.prog, 'aInst'),
      view: gl.getUniformLocation(this.prog, 'uView'),
      cell: gl.getUniformLocation(this.prog, 'uCell'),
      atlas: gl.getUniformLocation(this.prog, 'uAtlas'),
      tex: gl.getUniformLocation(this.prog, 'uTex'),
      color: gl.getUniformLocation(this.fill, 'uColor'),
    };
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(this.loc.inst);
    gl.vertexAttribPointer(this.loc.inst, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(this.loc.inst, 1);
    gl.bindVertexArray(null);
    this.emptyVao = gl.createVertexArray();
    this.tex = gl.createTexture();
    this.capacity = 0;
  }

  configure(env, dpr) {
    const gl = this.gl;
    this.env = env;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(env.W * dpr));
    this.canvas.height = Math.max(1, Math.round(env.H * dpr));
    this.atlas.build(env, dpr);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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

  wash(alpha) {
    const gl = this.gl;
    const [r, g, b] = this.settings.render.background;
    gl.useProgram(this.fill);
    gl.bindVertexArray(this.emptyVao);
    // premultiplied: colour * alpha over the existing frame
    gl.uniform4f(this.loc.color, (r / 255) * alpha, (g / 255) * alpha, (b / 255) * alpha, alpha);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  clear() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.wash(1);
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

    gl.viewport(0, 0, maxX, maxY);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.wash(trail >= 1 ? 1 : trail);
    if (!count) return;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, k);
    gl.uniform2f(this.loc.view, maxX, maxY);
    gl.uniform2f(this.loc.cell, gw, gh);
    gl.uniform2f(this.loc.atlas, this.atlas.canvas.width, this.atlas.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.loc.tex, 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    gl.bindVertexArray(null);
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
        preserveDrawingBuffer: true, // the trails need the previous frame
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
