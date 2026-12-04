# FROM SILICON TO SKY. — maintenance notes

The live artwork is a static site (no build step): `index.html`, `styles/`, `src/` and `config/`.
GitHub Pages serves it from this repository; the profile README links to it.

## Run it locally

ES modules do not load from `file://`, so serve the folder:

```sh
python -m http.server 8000      # then open http://localhost:8000/
```

Useful URL parameters (for testing; visitors never need them):

| Parameter | Effect |
|---|---|
| `?t=40` | fast-forward the animation to 40 s |
| `?speed=2` | run the clock faster (0.1–8) |
| `?density=low\|medium\|high` | particle density preset |
| `?mono=1` | start without the colour accents |
| `?renderer=2d` | force the Canvas 2D renderer instead of WebGL2 |
| `?hdg=20` | heading of the compass and the UAV, in degrees |
| `?ui=0` | hide the title, stage label and controls (for captures) |
| `?manual=1` | do not animate; drive frames from the console with `__fsts.advance(seconds)` |

Keys in the page: Space pause, R restart, C colour/mono, D density, F fullscreen.

## Deploy

One-time setup, in the repository on GitHub:
**Settings → Pages → Build and deployment → Source: GitHub Actions.**

After that, every push to `main` that touches the site runs
`.github/workflows/deploy-pages.yml`, which copies the site into `_site/` and publishes it to
`https://mohammadsyouf.github.io/MohammadSyouf/`. Edits to `README.md` or `docs/` alone do not
redeploy. A deploy can also be started by hand: **Actions → Deploy the live artwork → Run workflow**.

All asset paths are relative, so the site works under the `/MohammadSyouf/` sub-path and locally.

## Where to change things

| To change | Edit |
|---|---|
| Timing, order of stages, transition style | `config/animation-settings.js` → `timeline` |
| Particle count, density presets | `config/animation-settings.js` → `particles`, `density` |
| Colours, trail length, glyph size | `config/animation-settings.js` → `palette`, `render`, `grid` |
| Heading shown by compass and UAV | `config/animation-settings.js` → `navigation.heading` |
| Logic gates and transistor | `src/shapes/logic.js` |
| Microprocessor | `src/shapes/silicon.js` |
| UAV | `src/shapes/uav.js` |
| Streams, compass, flight instruments | `src/navigation-geometry.js` |
| The binary field (stage 1) | `src/universe-field.js` |

### How a shape works

A shape module returns invisible guides only: grey-level **layers** drawn with ordinary Canvas 2D
calls (white = bright, black = empty), and **flows** (polylines particles stream along).
`src/shape-generator.js` draws the layers at the resolution of the character grid, one pixel per
character cell, and turns each cell's grey level into a probability of holding a character and
its brightness (ordered dithering). The guides are never displayed; the picture exists only as
binary characters. Layers combine by maximum, so to make a region darker inside a layer, paint it
dark in that same layer (see the die cavity in `silicon.js`). Each layer may set a `tint`
(`TINT.cyan`, `.blue`, `.green`, `.amber`) and a `pulse` (`PULSE.signal`, `.outward`, `.sweep`,
`.blink`).

To add a state: write a builder, register it in `src/shapes/index.js`, and add a step to
`timeline` in the settings.

### The engine, briefly

- `src/particle-engine.js` holds every particle in typed arrays: position, brightness, glyph,
  colour, spring velocity/offset (the pointer pushes characters aside), and two targets: the one
  being left and the one being reached. Both are functions of time, so motion never stops or jumps.
- `src/morph-engine.js` pairs particles with targets by sorting both along the same curve
  (Hilbert, x, y, angle) and staggers departures, so structures dissolve and re-form gradually.
- `src/animation-timeline.js` runs the cycle; the last state morphs into the first like any
  other, so the loop has no reset.
- `src/binary-renderer.js` draws all glyphs from a pre-rendered atlas: WebGL2, one instanced draw
  call per frame (about 3 ms per frame for 13,000 particles on a desktop), with a Canvas 2D
  fallback.
- `src/performance-manager.js` sizes the particle count to the screen and device, and steps
  down resolution and then particle count if frames run slow.

## The README preview

`assets/preview.webp` is a recorded time-lapse of one cycle, shown in the profile README as a
preview only. It is not used by the live site. Re-record it after visual changes, for example by
loading `?manual=1&ui=0` at 960×540 and saving frames of `__fsts.advance(0.36)` into an animated
WebP.
