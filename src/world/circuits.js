// Every circuit on the selection screen, in card order: Red Clay Oval (oval.js) and the road courses (roadcourses.js), then the Test Circuit (testcircuit.js).
import { RED_CLAY } from './oval.js';
import { KESTREL, ARDENNE, CORKSCREW, PRETZEL } from './roadcourses.js';
import { TEST_CIRCUIT } from './testcircuit.js';

export const CIRCUITS = [RED_CLAY, KESTREL, ARDENNE, CORKSCREW, PRETZEL, TEST_CIRCUIT];
export const circuitById = (id) => CIRCUITS.find((c) => c.id === id) ?? RED_CLAY;
