// FROM SILICON TO SKY. — every tunable of the artwork lives here.
//
// Timing is in seconds of animation time. Brightness and intensity are 0..1.
// Change the cycle by editing `timeline`; change the shapes in src/shapes/.

export const settings = {
  seed: 20261204,

  // The only glyphs the artwork is built from.
  glyphs: ['0', '1'],

  fontFamily:
    'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace',

  // Character grid. The font size follows the screen: sqrt(W*H) / divisor, clamped.
  grid: {
    minFontPx: 6.5,
    maxFontPx: 10.5,
    divisor: 172,
    cellWidth: 0.6, // advance of a monospace glyph, in em
    lineHeight: 1.05, // row pitch, in em: tight rows give the dense horizontal texture
  },

  particles: {
    fill: 0.52, // particles per grid cell at medium density
    min: 1500,
    max: { high: 24000, mid: 15000, low: 7500 }, // by device tier
    shapeShare: 0.8, // most particles a shape may take; the rest stay in the binary field
    maxDensity: 2.6, // how far the sampler may over-fill a shape to use its budget
    gamma: 1.2, // intensity -> occupancy contrast
  },

  // Particle density presets (the "density" control cycles through them).
  density: { order: ['low', 'medium', 'high'], factor: { low: 0.6, medium: 1, high: 1.35 }, initial: 'medium' },

  render: {
    maxDpr: 2,
    levels: 24, // brightness steps per glyph in the sprite atlas
    trail: 0.5, // 1 = clear every frame; lower keeps faint motion trails
    background: [3, 4, 5],
    glowAbove: 0.78, // brightness above which a glyph gets a faint halo
    // Light, WebGL2 only: bright characters bleed into the air around them.
    bloom: { threshold: 0.16, tight: 0.75, wide: 0.95 },
    gradeSpeed: 0.75, // how fast the light changes between stages (1/s)
  },

  // Monochrome first; accents are used sparingly and can be switched off.
  palette: {
    base: [226, 232, 238], // near-white / silver
    cyan: [86, 214, 232], // computational depth
    blue: [70, 132, 255], // transitions
    green: [104, 226, 150], // selected binary elements, logic signals
    amber: [255, 180, 70], // navigation indicators
    rose: [255, 84, 104], // the port navigation light
  },

  motion: {
    spring: 26, // pointer displacement spring (1/s^2)
    damping: 9,
    pointerRadius: 90, // CSS px
    pointerForce: 2600,
    maxDt: 1 / 20,
  },

  // Navigation constants shown in the artwork (built from 0 and 1 like everything else).
  navigation: {
    heading: 20, // degrees; the compass needle and the UAV share it
    readout: null, // text beside the compass; null -> "HDG" over the heading
  },

  // Ambient binary field (stage 1, and the faint field behind every structure).
  universe: {
    ambient: 0.17, // brightness of the field behind a structure
    accentRows: 0.06, // share of slots tinted cyan
    greenSlots: 0.02,
  },

  // One cycle. Each step: arrive (transition into the state) then hold.
  // key:      how particles are paired with targets (hilbert | x | y | angle | radius)
  // grade:    the light of the stage. Silver characters are tinted from `a` (top left) to `b`
  //           (bottom right); `glow` lights the air behind the structure, `horizon` the
  //           bottom edge. The cycle runs from cold silicon to a warm sky.
  // delayKey: who leaves first (random | x | -x | y | radial-in | radial-out)
  // arc:      sideways bow of each trajectory; swirl: coordinated rotation about the centre
  timeline: [
    {
      state: 'universe', label: '01', name: 'ORIGIN · BINARY FIELD', returnName: 'RETURN TO THE FIELD',
      hold: 5.5,
      arrive: { duration: 5, stagger: 0.55, key: 'x', delayKey: 'x', arc: 0.06, swirl: 0, dissolve: 0.35 },
      grade: { a: [112, 206, 255], b: [176, 136, 255], glow: [10, 18, 52], horizon: [14, 10, 44] },
    },
    {
      state: 'lattice', label: '02', name: 'SILICON · CRYSTAL',
      hold: 5,
      arrive: { duration: 4.2, stagger: 0.42, key: 'hilbert', delayKey: 'radial-in', arc: 0.14, swirl: 0.25, dissolve: 0.25 },
      grade: { a: [176, 238, 255], b: [118, 176, 255], glow: [6, 26, 54], horizon: [4, 12, 34] },
    },
    {
      state: 'wafer', label: '03', name: 'SILICON · WAFER',
      hold: 5,
      arrive: { duration: 4, stagger: 0.4, key: 'angle', delayKey: 'radial-out', arc: 0.1, swirl: 0.5, dissolve: 0.25 },
      grade: { a: [120, 220, 255], b: [214, 152, 255], glow: [24, 20, 68], horizon: [18, 10, 42] },
    },
    {
      state: 'transistor', label: '04', name: 'SILICON · TRANSISTOR',
      hold: 5.5,
      arrive: { duration: 4, stagger: 0.45, key: 'hilbert', delayKey: 'y', arc: 0.12, swirl: 0, dissolve: 0.25 },
      grade: { a: [130, 255, 226], b: [104, 186, 255], glow: [3, 32, 42], horizon: [2, 16, 30] },
    },
    {
      state: 'logic', label: '05', name: 'LOGIC · GATES',
      hold: 5.5,
      arrive: { duration: 4, stagger: 0.45, key: 'hilbert', delayKey: 'random', arc: 0.16, swirl: 0, dissolve: 0.25 },
      grade: { a: [146, 255, 196], b: [92, 204, 255], glow: [2, 34, 34], horizon: [2, 20, 28] },
    },
    {
      state: 'chip', label: '06', name: 'LOGIC · PROCESSOR',
      hold: 6,
      arrive: { duration: 4.2, stagger: 0.38, key: 'hilbert', delayKey: 'radial-in', arc: 0.18, swirl: 0.22, dissolve: 0.25 },
      grade: { a: [112, 228, 255], b: [142, 146, 255], glow: [6, 34, 70], horizon: [8, 12, 40] },
    },
    {
      state: 'network', label: '07', name: 'COMPUTATION · NEURAL NETWORK',
      hold: 5.5,
      arrive: { duration: 4, stagger: 0.45, key: 'x', delayKey: 'x', arc: 0.12, swirl: 0, dissolve: 0.25 },
      grade: { a: [132, 190, 255], b: [214, 134, 255], glow: [26, 16, 76], horizon: [16, 8, 44] },
    },
    {
      state: 'streams', label: '08', name: 'COMPUTATION · DATA STREAMS',
      hold: 3.8,
      arrive: { duration: 3.8, stagger: 0.55, key: 'y', delayKey: 'radial-out', arc: 0.05, swirl: 0, dissolve: 0.3 },
      grade: { a: [96, 200, 255], b: [255, 138, 206], glow: [44, 18, 74], horizon: [30, 10, 40] },
    },
    {
      state: 'satellites', label: '09', name: 'NAVIGATION · POSITION FIX',
      hold: 5.5,
      arrive: { duration: 4.4, stagger: 0.45, key: 'x', delayKey: 'y', arc: 0.1, swirl: 0, dissolve: 0.25 },
      grade: { a: [190, 226, 255], b: [116, 168, 255], glow: [8, 16, 44], horizon: [10, 52, 104] },
    },
    {
      state: 'navigation', label: '10', name: 'NAVIGATION · HEADING',
      hold: 5.5,
      arrive: { duration: 4.4, stagger: 0.42, key: 'angle', delayKey: 'x', arc: 0.08, swirl: 0.55, dissolve: 0.25 },
      grade: { a: [150, 206, 255], b: [255, 186, 158], glow: [20, 24, 68], horizon: [84, 32, 44] },
    },
    {
      state: 'route', label: '11', name: 'NAVIGATION · FLIGHT PLAN',
      hold: 5.5,
      arrive: { duration: 4.2, stagger: 0.45, key: 'hilbert', delayKey: 'radial-out', arc: 0.12, swirl: 0, dissolve: 0.25 },
      grade: { a: [112, 232, 222], b: [255, 206, 140], glow: [6, 30, 44], horizon: [74, 44, 24] },
    },
    {
      state: 'uav', label: '12', name: 'SKY · UAV IN FLIGHT',
      hold: 8,
      arrive: { duration: 5, stagger: 0.45, key: 'hilbert', delayKey: 'radial-in', arc: 0.12, swirl: 0, dissolve: 0.25 },
      grade: { a: [186, 224, 255], b: [255, 186, 138], glow: [20, 38, 86], horizon: [168, 70, 40] },
    },
  ],

  // First appearance of the field when the page opens.
  intro: { duration: 3.4, stagger: 0.5, key: 'hilbert', delayKey: 'random', arc: 0.1, swirl: 0, dissolve: 0 },

  // Used when the screen size or density changes: the current state re-forms in place.
  reflow: { duration: 1.8, stagger: 0.3, key: 'hilbert', delayKey: 'random', arc: 0.04, swirl: 0, dissolve: 0.1 },
};
