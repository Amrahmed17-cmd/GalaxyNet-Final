// Procedural particle galaxies, one generator per Galaxy Zoo 2 morphology.
// Every galaxy is a flat Float32Array of positions / colours / sizes / seeds, rendered by GalaxyPoints.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r) {
  let u = 0;
  let v = 0;
  while (u === 0) u = r();
  while (v === 0) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function unitVector(r) {
  const z = r() * 2 - 1;
  const t = r() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(t), z, s * Math.sin(t)];
}

const c = (hex) => new THREE.Color(hex);

export const PALETTES = {
  natural: { core: c('#fff1d6'), mid: c('#ffc98f'), arm: c('#86b4ff'), outer: c('#4c66e0'), hii: c('#ff5fa2') },
  elliptical: { core: c('#fff4e0'), mid: c('#ffcf8f'), arm: c('#ffb067'), outer: c('#e08a4a'), hii: c('#ffe2b0') },
  cnn: { core: c('#eaf7ff'), mid: c('#a6dcff'), arm: c('#3f9bff'), outer: c('#2a55d0'), hii: c('#7af0ff') },
  mobilenet: { core: c('#fff4de'), mid: c('#ffc47e'), arm: c('#ff8a3d'), outer: c('#d4522a'), hii: c('#ffd76e') },
  nebula: { core: c('#f3e8ff'), mid: c('#b18cff'), arm: c('#6d5cff'), outer: c('#2fd2c8'), hii: c('#ff7ad9') },
  irregular: { core: c('#eef4ff'), mid: c('#bcd2ff'), arm: c('#7fa6ff'), outer: c('#5ad0ff'), hii: c('#ff6fbf') },
};

class Builder {
  constructor(count) {
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.scales = new Float32Array(count);
    this.seeds = new Float32Array(count);
    this.i = 0;
    this.count = count;
  }
  push(x, y, z, color, scale, seed, intensity = 1) {
    const i = this.i++;
    this.positions.set([x, y, z], i * 3);
    this.colors.set([color.r * intensity, color.g * intensity, color.b * intensity], i * 3);
    this.scales[i] = scale;
    this.seeds[i] = seed;
  }
  done() {
    return { positions: this.positions, colors: this.colors, scales: this.scales, seeds: this.seeds, count: this.count };
  }
}

const tmp = new THREE.Color();
const mix = (a, b, t) => tmp.copy(a).lerp(b, Math.min(1, Math.max(0, t)));

function spiral(b, r, o) {
  const { radius: R, palette: p, arms = 2, turns = 0.9, bar = false, barLength = 0.32, intensity = 0.6 } = o;
  const bulgeFrac = o.bulge ?? 0.11;
  const barFrac = bar ? 0.09 : 0;
  const diffuseFrac = 0.13;
  for (let n = 0; n < b.count; n++) {
    const u = r();
    const seed = r();
    if (u < bulgeFrac) {
      const rad = Math.abs(gauss(r)) * R * 0.11;
      const [dx, dy, dz] = unitVector(r);
      b.push(dx * rad, dy * rad * 0.65, dz * rad, mix(p.core, p.mid, rad / (R * 0.22)), 0.5 + r() * 0.6, seed, intensity * 0.7);
    } else if (u < bulgeFrac + barFrac) {
      const x = (r() * 2 - 1) * R * barLength;
      b.push(x, gauss(r) * R * 0.02, gauss(r) * R * 0.04, mix(p.core, p.mid, Math.abs(x) / (R * barLength)), 0.55 + r() * 0.5, seed, intensity);
    } else if (u < bulgeFrac + barFrac + diffuseFrac) {
      const rad = R * 0.08 + (-Math.log(1 - r() * 0.97) / 3.2) * R;
      const a = r() * Math.PI * 2;
      const t = rad / R;
      b.push(Math.cos(a) * rad, gauss(r) * R * 0.03 * (1 - t * 0.5), Math.sin(a) * rad, mix(p.mid, p.outer, t), 0.4 + r() * 0.5, seed, intensity * 0.4);
    } else {
      const rMin = bar ? R * barLength * 0.92 : R * 0.07;
      const t = Math.pow(r(), 1.15);
      const rad = rMin + (R - rMin) * t;
      const branch = Math.floor(r() * arms);
      const along = (rad - rMin) / (R - rMin);
      let a = (branch / arms) * Math.PI * 2 + along * turns * Math.PI * 2;
      a += gauss(r) * (0.16 + 0.12 * along);
      const scatter = R * 0.035 * (0.6 + along);
      const x = Math.cos(a) * rad + gauss(r) * scatter;
      const z = Math.sin(a) * rad + gauss(r) * scatter;
      const y = gauss(r) * R * 0.022 * (1.2 - along * 0.6);
      const isHii = r() < 0.03 && along > 0.15;
      if (isHii) {
        b.push(x, y, z, p.hii, 0.9 + r() * 0.7, seed, intensity * 1.1);
      } else {
        const col = along < 0.25 ? mix(p.mid, p.arm, along / 0.25) : mix(p.arm, p.outer, (along - 0.25) / 0.75);
        b.push(x, y, z, col, 0.55 + r() * 0.85, seed, intensity);
      }
    }
  }
}

function elliptical(b, r, o) {
  const { radius: R, palette: p, axes = [1, 1, 1], intensity = 0.55 } = o;
  for (let n = 0; n < b.count; n++) {
    const seed = r();
    const rad = R * 0.9 * Math.pow(r(), 1.7);
    const [dx, dy, dz] = unitVector(r);
    const t = rad / (R * 0.9);
    b.push(dx * rad * axes[0], dy * rad * axes[1], dz * rad * axes[2], mix(p.core, t < 0.3 ? p.mid : p.arm, t < 0.3 ? t / 0.3 : (t - 0.3) / 0.7), 0.55 + r() * 0.7, seed, intensity * (1.2 - t * 0.6));
  }
}

function edgeOn(b, r, o) {
  const { radius: R, palette: p, intensity = 0.6 } = o;
  const lane = R * 0.014;
  for (let n = 0; n < b.count; n++) {
    const seed = r();
    if (r() < 0.2) {
      const rad = Math.abs(gauss(r)) * R * 0.12;
      const [dx, dy, dz] = unitVector(r);
      b.push(dx * rad, dy * rad * 0.7, dz * rad, mix(p.core, p.mid, rad / (R * 0.2)), 0.5 + r() * 0.6, seed, intensity * 1.1);
      continue;
    }
    const rad = R * 0.05 + (-Math.log(1 - r() * 0.985) / 3) * R;
    const a = r() * Math.PI * 2;
    let y = gauss(r) * R * 0.02;
    const t = rad / R;
    // carve the dark dust lane through the mid-plane of the disk
    if (rad > R * 0.15 && Math.abs(y) < lane) y = Math.sign(y || 1) * (lane + Math.abs(y));
    b.push(Math.cos(a) * rad, y, Math.sin(a) * rad, mix(p.mid, p.arm, t), 0.45 + r() * 0.6, seed, intensity * (1 - t * 0.3));
  }
}

function irregular(b, r, o) {
  const { radius: R, palette: p, intensity = 0.6 } = o;
  const clumps = Array.from({ length: 7 }, () => ({
    x: (r() * 2 - 1) * R * 0.5,
    y: (r() * 2 - 1) * R * 0.18,
    z: (r() * 2 - 1) * R * 0.45,
    s: R * (0.06 + r() * 0.12),
    w: r(),
  }));
  for (let n = 0; n < b.count; n++) {
    const seed = r();
    if (r() < 0.3) {
      b.push(gauss(r) * R * 0.32, gauss(r) * R * 0.12, gauss(r) * R * 0.28, mix(p.mid, p.outer, r()), 0.4 + r() * 0.5, seed, intensity * 0.6);
      continue;
    }
    const k = clumps[Math.floor(r() * clumps.length)];
    const knot = r() < 0.1;
    b.push(
      k.x + gauss(r) * k.s,
      k.y + gauss(r) * k.s * 0.6,
      k.z + gauss(r) * k.s,
      knot ? p.hii : mix(p.core, p.arm, k.w),
      knot ? 1 + r() * 0.9 : 0.45 + r() * 0.6,
      seed,
      intensity,
    );
  }
}

function merger(b, r, o) {
  const { radius: R, palette: p, intensity = 0.6 } = o;
  const cores = [
    { x: -0.32 * R, y: 0, z: -0.05 * R, dir: 1, size: 1 },
    { x: 0.3 * R, y: 0.04 * R, z: 0.08 * R, dir: -1, size: 0.8 },
  ];
  for (let n = 0; n < b.count; n++) {
    const seed = r();
    const u = r();
    const g = cores[r() < 0.55 ? 0 : 1];
    if (u < 0.45) {
      const rad = Math.abs(gauss(r)) * R * 0.13 * g.size;
      const [dx, dy, dz] = unitVector(r);
      b.push(g.x + dx * rad, g.y + dy * rad * 0.7, g.z + dz * rad, mix(p.core, p.mid, rad / (R * 0.2)), 0.5 + r() * 0.6, seed, intensity * 1.05);
    } else if (u < 0.88) {
      // tidal tail, curving away from the partner
      const t = Math.pow(r(), 0.8);
      const a = (g.dir > 0 ? Math.PI : 0) + g.dir * t * 2.4;
      const rad = R * (0.12 + t * 0.85) * g.size;
      const s = R * (0.02 + t * 0.06);
      b.push(g.x + Math.cos(a) * rad + gauss(r) * s, g.y + gauss(r) * s * 0.6 + t * R * 0.08 * g.dir, g.z + Math.sin(a) * rad * 0.8 + gauss(r) * s, r() < 0.05 ? p.hii : mix(p.mid, p.arm, t), 0.4 + r() * 0.7, seed, intensity * (1 - t * 0.35));
    } else {
      const t = r();
      const a = cores[0];
      const bb = cores[1];
      const bump = Math.sin(t * Math.PI) * R * 0.14;
      b.push(a.x + (bb.x - a.x) * t + gauss(r) * R * 0.03, a.y + (bb.y - a.y) * t + gauss(r) * R * 0.02, a.z + (bb.z - a.z) * t + bump + gauss(r) * R * 0.03, mix(p.mid, p.arm, 0.5), 0.4 + r() * 0.5, seed, intensity * 0.7);
    }
  }
}

function nebula(b, r, o) {
  const { radius: R, palette: p, intensity = 0.5 } = o;
  for (let n = 0; n < b.count; n++) {
    const seed = r();
    const rad = R * Math.cbrt(r()) * 0.9;
    const [dx, dy, dz] = unitVector(r);
    const swirl = rad / R * 2.4;
    const x = dx * rad;
    const z = dz * rad;
    const t = rad / R;
    b.push(x * Math.cos(swirl) - z * Math.sin(swirl), dy * rad * 0.45, x * Math.sin(swirl) + z * Math.cos(swirl), mix(r() < 0.5 ? p.mid : p.outer, p.arm, t), 0.4 + r() * 0.8, seed, intensity * (1.1 - t * 0.6));
  }
}

/** Morphology recipes for the 8 GalaxyNet classes (index = class id). */
export const CLASS_RECIPES = [
  { kind: 'elliptical', axes: [1, 0.95, 1], palette: 'elliptical' },
  { kind: 'elliptical', axes: [1, 0.66, 0.7], palette: 'elliptical' },
  { kind: 'elliptical', axes: [1.25, 0.3, 0.32], palette: 'elliptical' },
  { kind: 'edgeon', palette: 'natural' },
  { kind: 'spiral', bar: true, arms: 2, turns: 0.75, palette: 'natural' },
  { kind: 'spiral', arms: 3, turns: 0.95, palette: 'natural' },
  { kind: 'irregular', palette: 'irregular' },
  { kind: 'merger', palette: 'natural' },
];

const GENERATORS = { spiral, elliptical, edgeon: edgeOn, irregular, merger, nebula };

export function generateGalaxy({ kind = 'spiral', count = 20000, radius = 5, seed = 1, palette = 'natural', ...rest }) {
  const b = new Builder(count);
  const r = rng(seed);
  const pal = typeof palette === 'string' ? PALETTES[palette] : palette;
  GENERATORS[kind](b, r, { radius, palette: pal, ...rest });
  return b.done();
}

export function generateClassGalaxy(classIndex, { count, radius, seed = 11 } = {}) {
  const recipe = CLASS_RECIPES[classIndex];
  return generateGalaxy({ ...recipe, count, radius, seed: seed + classIndex * 101 });
}

/** How each morphology is best presented to the camera (outer group rotation) and whether it spins. */
export function presentation(classIndex) {
  switch (classIndex) {
    case 0:
    case 1:
    case 2:
      return { rotation: [0.1, 0, 0.35], spin: 0 };
    case 3:
      return { rotation: [0.04, 0, 0.18], spin: 0.05 };
    case 7:
      return { rotation: [1.0, 0, 0.2], spin: 0.06 };
    default:
      return { rotation: [1.05, 0, 0.25], spin: 0.08 };
  }
}
