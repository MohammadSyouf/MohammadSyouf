// Registry of the states the one particle system moves between.
// Each builder returns invisible guides: { layers, flows, activity, ambient, transform }.

import { buildLattice, buildWafer } from './crystal.js';
import { buildTransistor } from './transistor.js';
import { buildLogic } from './logic.js';
import { buildChip } from './silicon.js';
import { buildNetwork } from './network.js';
import { buildSatellites, buildRoute } from './positioning.js';
import { buildUav } from './uav.js';
import { buildStreams, buildNavigation } from '../navigation-geometry.js';

export const shapes = {
  universe: () => ({ universe: true, activity: 0.22 }),
  lattice: (env) => buildLattice(env),
  wafer: (env) => buildWafer(env),
  transistor: (env) => buildTransistor(env),
  logic: (env) => buildLogic(env),
  chip: (env) => buildChip(env),
  network: (env) => buildNetwork(env),
  streams: (env) => buildStreams(env),
  satellites: (env) => buildSatellites(env),
  navigation: (env, s) => buildNavigation(env, s.navigation),
  route: (env) => buildRoute(env),
  uav: (env, s) => buildUav(env, s.navigation),
};
