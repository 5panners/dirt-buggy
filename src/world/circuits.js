// Every circuit on the selection screen, in card order: Red Clay Oval (oval.js) and the road courses (roadcourses.js), Pretzel Park last.
import { RED_CLAY } from './oval.js';
import { KESTREL, ARDENNE, CORKSCREW, PRETZEL } from './roadcourses.js';

export const CIRCUITS = [RED_CLAY, KESTREL, ARDENNE, CORKSCREW, PRETZEL];
export const circuitById = (id) => CIRCUITS.find((c) => c.id === id) ?? RED_CLAY;
