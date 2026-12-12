// Every circuit on the selection screen, in card order: Red Clay Oval (oval.js) and the road courses (roadcourses.js), then the Test Circuit (testcircuit.js),
// then any made in the track editor (custom.js, kept in the browser).
import { RED_CLAY } from './oval.js';
import { KESTREL, ARDENNE, CORKSCREW, PRETZEL } from './roadcourses.js';
import { TEST_CIRCUIT } from './testcircuit.js';
import { loadSpecs, buildTrack } from './custom.js';

export const CIRCUITS = [RED_CLAY, KESTREL, ARDENNE, CORKSCREW, PRETZEL, TEST_CIRCUIT];

/** the built-in circuits and the custom ones (a custom track that fails to build is left out, with a warning) */
export function allCircuits() {
  const out = [...CIRCUITS];
  for (const spec of loadSpecs()) { try { out.push(buildTrack(spec)); } catch (e) { console.warn(`Track "${spec.name}" could not be built:`, e); } }
  return out;
}
export const circuitById = (id) => allCircuits().find((c) => c.id === id) ?? RED_CLAY;
