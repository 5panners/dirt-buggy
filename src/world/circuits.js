// Every circuit on the selection screen, in card order: stadium ovals from makeOval (src/world/oval.js) Frostpeak (mountain.js) and the road courses (roadcourses.js).
import { makeOval, RED_CLAY } from './oval.js';
import FROSTPEAK from './mountain.js';
import { KESTREL, ARDENNE, PORT_ROYALE, CORKSCREW } from './roadcourses.js';

// Dust Bowl: a 600 m bullring. Tight 36 m bends banked steeply at 18 degrees, short straights, loose grey gravel:
// all slide, no breather.
const DUST_BOWL = makeOval({
  id: 'dustbowl', name: 'Dust Bowl', accent: '#8d8a82', size: 380,
  blurb: 'A 600 m gravel bullring: tight, steep bends and barely a straight. Pure sideways.',
  length: 600, R: 36, width: 14, bank: 18, surface: 'Gravel',
});

// Thunder Flats: a 1.6 km speedway. Sweeping 95 m bends with only 6 degrees of banking, 500 m straights and two
// humps down the back straight: flat out, light over the crests, a big lift into the turns.
const THUNDER_FLATS = makeOval({
  id: 'flats', name: 'Thunder Flats', accent: '#1f6fb2', size: 820,
  blurb: 'A 1.6 km dirt speedway: long straights, fast sweepers and two humps on the back straight.',
  length: 1600, R: 95, width: 18, bank: 6, surface: 'Dirt',
  humps: [{ z: 125, length: 28, height: 0.9 }, { z: -125, length: 28, height: 0.9 }],
});

export const CIRCUITS = [RED_CLAY, DUST_BOWL, THUNDER_FLATS, FROSTPEAK, KESTREL, ARDENNE, PORT_ROYALE, CORKSCREW];
export const circuitById = (id) => CIRCUITS.find((c) => c.id === id) ?? RED_CLAY;
