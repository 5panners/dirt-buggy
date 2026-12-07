// Every circuit on the selection screen, in card order: Red Clay Oval (oval.js) and the road courses (roadcourses.js).
import { RED_CLAY } from './oval.js';
import { KESTREL, ARDENNE, CORKSCREW } from './roadcourses.js';

export const CIRCUITS = [RED_CLAY, KESTREL, ARDENNE, CORKSCREW];
export const circuitById = (id) => CIRCUITS.find((c) => c.id === id) ?? RED_CLAY;
