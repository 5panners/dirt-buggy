import { SURFACES, SURF } from './Surfaces.js';
/** an endless flat plate of one surface: the showroom floor and the test strip */
export const flatWorld = (surface = 'Asphalt') => ({ heightAt: () => 0, sample(x, z, out) { out.height = 0; out.normal.set(0, 1, 0); out.surface = SURFACES[SURF[surface]]; return out; } });
