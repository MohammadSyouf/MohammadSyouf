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
    minFontPx: 7,
    maxFontPx: 11,
    divisor: 150,
    cellWidth: 0.6, // advance of a monospace glyph, in em
    lineHeight: 1.05, // row pitch, in em: tight rows give the dense horizontal texture
  },

  particles: {
    fill: 0.36, // particles per grid cell at medium density
    min: 1500,
    max: { high: 16000, mid: 10000, low: 5500 }, // by device tier
    shapeShare: 0.8, // most particles a shape may take; the rest stay in the binary field
    maxDensity: 1.6, // how far the sampler may over-fill a shape to use its budget
    gamma: 1.25, // intensity -> occupancy contrast
  },

  // Particle density presets (the "density" control cycles through them).
  density: { order: ['low', 'medium', 'high'], factor: { low: 0.6, medium: 1, high: 1.35 }, initial: 'medium' },

  render: {
    maxDpr: 2,
    levels: 24, // brightness steps per glyph in the sprite atlas
    trail: 0.5, // 1 = clear every frame; lower keeps faint motion trails
    background: [3, 4, 5],
    glowAbove: 0.78, // brightness above which a glyph gets a faint halo
  },

  // Monochrome first; accents are used sparingly and can be switched off.
  palette: {
    base: [226, 232, 238], // near-white / silver
    cyan: [86, 214, 232], // computational depth
    blue: [70, 132, 255], // transitions
    green: [104, 226, 150], // selected binary elements, logic signals
    amber: [255, 180, 70], // navigation indicators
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
    readout: null, // text beside the compass; null -> "HDG" and the heading
  },

  // Ambient binary field (stage 1, and the faint field behind every structure).
  universe: {
    ambient: 0.17, // brightness of the field behind a structure
    accentRows: 0.06, // share of slots tinted cyan
    greenSlots: 0.02,
  },

  // One cycle. Each step: arrive (transition into the state) then hold.
  // key:      how particles are paired with targets (hilbert | x | y | angle | radius)
  // delayKey: who leaves first (random | x | -x | y | radial-in | radial-out)
  // arc:      sideways bow of each trajectory; swirl: coordinated rotation about the centre
  timeline: [
    {
      state: 'universe', label: '01', name: 'BINARY UNIVERSE', returnName: 'RECONSTRUCTION', returnLabel: '05',
      hold: 7,
      arrive: { duration: 5.2, stagger: 0.55, key: 'x', delayKey: 'x', arc: 0.06, swirl: 0, dissolve: 0.35 },
    },
    {
      state: 'logic', label: '02', name: 'SILICON · LOGIC',
      hold: 8,
      arrive: { duration: 4.4, stagger: 0.45, key: 'hilbert', delayKey: 'random', arc: 0.16, swirl: 0, dissolve: 0.25 },
    },
    {
      state: 'chip', label: '02', name: 'SILICON · MICROPROCESSOR',
      hold: 9,
      arrive: { duration: 4.2, stagger: 0.38, key: 'hilbert', delayKey: 'radial-in', arc: 0.18, swirl: 0.22, dissolve: 0.25 },
    },
    {
      state: 'streams', label: '03', name: 'TRANSFORMATION',
      hold: 3.6,
      arrive: { duration: 3.8, stagger: 0.55, key: 'y', delayKey: 'radial-out', arc: 0.05, swirl: 0, dissolve: 0.3 },
    },
    {
      state: 'navigation', label: '03', name: 'TRANSFORMATION · NAVIGATION',
      hold: 7,
      arrive: { duration: 4.4, stagger: 0.42, key: 'angle', delayKey: 'x', arc: 0.08, swirl: 0.55, dissolve: 0.25 },
    },
    {
      state: 'uav', label: '04', name: 'FLIGHT · UAV',
      hold: 11,
      arrive: { duration: 5, stagger: 0.45, key: 'hilbert', delayKey: 'radial-in', arc: 0.12, swirl: 0, dissolve: 0.25 },
    },
  ],

  // First appearance of the field when the page opens.
  intro: { duration: 3.4, stagger: 0.5, key: 'hilbert', delayKey: 'random', arc: 0.1, swirl: 0, dissolve: 0 },

  // Used when the screen size or density changes: the current state re-forms in place.
  reflow: { duration: 1.8, stagger: 0.3, key: 'hilbert', delayKey: 'random', arc: 0.04, swirl: 0, dissolve: 0.1 },
};
