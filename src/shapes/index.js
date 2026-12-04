// Registry of the states the one particle system moves between.
// Each builder returns invisible guides: { layers, flows, activity, ambient, transform }.

import { buildLogic } from './logic.js';
import { buildChip } from './silicon.js';
import { buildUav } from './uav.js';
import { buildStreams, buildNavigation } from '../navigation-geometry.js';

export const shapes = {
  universe: () => ({ universe: true, activity: 0.22 }),
  logic: (env) => buildLogic(env),
  chip: (env) => buildChip(env),
  streams: (env) => buildStreams(env),
  navigation: (env, s) => buildNavigation(env, s.navigation),
  uav: (env, s) => buildUav(env, s.navigation),
};
