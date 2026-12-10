import * as THREE from 'three';

/**
 * What shiny cars reflect: a small painted sky (blue overhead, bright haze at the horizon, a dark tree line, brown ground and a few
 * soft clouds), filtered once into an environment map. Only materials that ask for it use it, so the scenery's lighting is unchanged.
 */
let env = null;
export const carEnv = {
  /** once, with the app's renderer */
  init(renderer) {
    const geo = new THREE.SphereGeometry(50, 96, 64), p = geo.attributes.position, col = new Float32Array(p.count * 3);
    const zen = [0.16, 0.34, 0.80], hor = [0.95, 1.05, 1.15], tree = [0.035, 0.055, 0.025], soil = [0.20, 0.14, 0.09], near = [0.10, 0.07, 0.05];
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 50, az = Math.atan2(p.getX(i), p.getZ(i));
      const ridge = 0.05 + 0.025 * Math.sin(az * 5) + 0.02 * Math.sin(az * 13 + 1);
      let c = y > ridge ? mix(hor, zen, Math.pow((y - ridge) / 0.75, 0.6)) : y > -0.015 ? tree : mix(soil, near, -y * 1.6);
      if (y > 0.18) { const k = Math.max(0, Math.sin(az * 3 + 4 * y) * Math.sin(y * 9 + az * 2) - 0.35) * 2; c = mix(c, [1.5, 1.5, 1.5], k); }
      const s = Math.max(0, Math.cos(az - 0.9) * Math.sqrt(1 - y * y) * 0.75 + y * 0.66); c = c.map((v) => v + 2 * Math.pow(s, 30) * (y > ridge ? 1 : 0));   // the sun's glare
      col.set(c, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const sc = new THREE.Scene(); sc.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })));
    const gen = new THREE.PMREMGenerator(renderer); env = gen.fromScene(sc, 0.01).texture; gen.dispose(); geo.dispose();
  },
  /** daylight: 1 at noon, a glimmer at night (written by Graphics, read by the car views) */
  level: 1,
  /** give a material the reflections, at a strength in full daylight */
  apply(mat, strength = 1) { if (!env || !mat.isMeshStandardMaterial) return false; mat.envMap = env; mat.userData.env = strength; mat.envMapIntensity = strength * this.level; mat.needsUpdate = true; return true; },
};
