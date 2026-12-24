// Monte Carlo path tracer with next-event estimation for area lights,
// cosine-weighted importance sampling, Fresnel glass and Russian roulette.
import { v, add, sub, mul, hadamard, dot, cross, norm, neg, reflect, refract, schlick, cosineHemisphere, randomInUnitSphere, len } from './vec.js';
import { Sphere, Quad, box, BVH } from './geometry.js';

export const diffuse = (r, g, b) => ({ type: 'diffuse', albedo: v(r, g, b) });
export const metal = (r, g, b, fuzz = 0) => ({ type: 'metal', albedo: v(r, g, b), fuzz });
export const glass = (ior = 1.5) => ({ type: 'glass', ior });
export const light = (r, g, b) => ({ type: 'light', emit: v(r, g, b) });

export class Camera {
  constructor({ from, at, up = v(0, 1, 0), vfov = 40, aspect = 1, aperture = 0, focus = null }) {
    const theta = (vfov * Math.PI) / 180, h = Math.tan(theta / 2);
    const vh = 2 * h, vw = aspect * vh;
    this.w = norm(sub(from, at)); this.u = norm(cross(up, this.w)); this.v = cross(this.w, this.u);
    const fd = focus ?? len(sub(from, at));
    this.origin = from;
    this.horizontal = mul(this.u, vw * fd);
    this.vertical = mul(this.v, vh * fd);
    this.lowerLeft = sub(sub(sub(from, mul(this.horizontal, 0.5)), mul(this.vertical, 0.5)), mul(this.w, fd));
    this.lensRadius = aperture / 2;
  }
  ray(s, t, rand) {
    let o = this.origin;
    if (this.lensRadius > 0) {
      let x, y; do { x = rand() * 2 - 1; y = rand() * 2 - 1; } while (x * x + y * y >= 1);
      o = add(o, add(mul(this.u, x * this.lensRadius), mul(this.v, y * this.lensRadius)));
    }
    const target = add(add(this.lowerLeft, mul(this.horizontal, s)), mul(this.vertical, t));
    return { o, d: norm(sub(target, o)) };
  }
}

export function buildScene(name, aspect = 1) {
  const objects = [];
  let camera, sky = null;
  if (name === 'cornell') {
    const red = diffuse(0.65, 0.05, 0.05), white = diffuse(0.73, 0.73, 0.73), green = diffuse(0.12, 0.45, 0.15);
    objects.push(
      new Quad(v(555, 0, 0), v(0, 555, 0), v(0, 0, 555), red),
      new Quad(v(0, 0, 0), v(0, 555, 0), v(0, 0, 555), green),
      new Quad(v(0, 0, 0), v(555, 0, 0), v(0, 0, 555), white),
      new Quad(v(555, 555, 555), v(-555, 0, 0), v(0, 0, -555), white),
      new Quad(v(0, 0, 555), v(555, 0, 0), v(0, 555, 0), white),
      new Quad(v(343, 554, 332), v(-130, 0, 0), v(0, 0, -105), light(15, 15, 15)),
      ...box(v(265, 0, 295), v(430, 330, 460), white, 0.26),
      new Sphere(v(400, 420, 160), 60, metal(0.85, 0.85, 0.9, 0.02)),
      new Sphere(v(190, 90, 190), 90, glass(1.5)),
    );
    camera = new Camera({ from: v(278, 278, -800), at: v(278, 278, 0), vfov: 40, aspect });
  } else if (name === 'spheres') {
    sky = { top: v(0.5, 0.7, 1.0), bottom: v(1, 1, 1) };
    objects.push(new Sphere(v(0, -1000, 0), 1000, diffuse(0.5, 0.5, 0.5)));
    let s = 7;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let a = -6; a < 6; a++) for (let b = -6; b < 6; b++) {
      const c = v(a + 0.9 * r(), 0.2, b + 0.9 * r());
      if (len(sub(c, v(4, 0.2, 0))) < 0.9) continue;
      const m = r();
      objects.push(new Sphere(c, 0.2, m < 0.7 ? diffuse(r() * r(), r() * r(), r() * r()) : m < 0.9 ? metal(0.5 + r() / 2, 0.5 + r() / 2, 0.5 + r() / 2, r() / 2) : glass(1.5)));
    }
    objects.push(new Sphere(v(0, 1, 0), 1, glass(1.5)), new Sphere(v(-4, 1, 0), 1, diffuse(0.4, 0.2, 0.1)), new Sphere(v(4, 1, 0), 1, metal(0.7, 0.6, 0.5, 0)));
    camera = new Camera({ from: v(13, 2, 3), at: v(0, 0, 0), vfov: 20, aspect, aperture: 0.1, focus: 10 });
  } else if (name === 'caustics') {
    const white = diffuse(0.8, 0.8, 0.8);
    objects.push(
      new Quad(v(-5, 0, -5), v(10, 0, 0), v(0, 0, 10), white),
      new Quad(v(-5, 0, 3), v(10, 0, 0), v(0, 6, 0), diffuse(0.3, 0.35, 0.6)),
      new Quad(v(-0.75, 5, -0.75), v(1.5, 0, 0), v(0, 0, 1.5), light(25, 22, 18)),
      new Sphere(v(-1.4, 0.8, 0), 0.8, glass(1.5)),
      new Sphere(v(0.9, 0.6, -0.6), 0.6, glass(1.33)),
      new Sphere(v(1.2, 0.4, 1.2), 0.4, metal(0.9, 0.7, 0.3, 0.1)),
    );
    camera = new Camera({ from: v(0, 3.2, -7), at: v(0, 0.7, 0), vfov: 38, aspect });
  } else throw new Error(`unknown scene ${name}`);
  const lights = objects.filter((o) => o.material.type === 'light' && o instanceof Quad);
  return { bvh: new BVH(objects), lights, camera, sky, name };
}

function background(scene, d) {
  if (!scene.sky) return v(0, 0, 0);
  const t = 0.5 * (d.y + 1);
  return add(mul(scene.sky.bottom, 1 - t), mul(scene.sky.top, t));
}

// Direct light from one random point on one random area light (next-event estimation).
function sampleLights(scene, hit, rand) {
  const L = scene.lights;
  if (!L.length) return v(0, 0, 0);
  const q = L[Math.floor(rand() * L.length)];
  const p = add(q.q, add(mul(q.a, rand()), mul(q.b, rand())));
  const toL = sub(p, hit.p);
  const dist2 = dot(toL, toL), dist = Math.sqrt(dist2);
  const wi = mul(toL, 1 / dist);
  const cosS = dot(hit.n, wi), cosL = -dot(q.normal, wi);
  if (cosS <= 0 || cosL <= 0) return v(0, 0, 0);
  const shadow = scene.bvh.intersect(hit.p, wi, dist - 1e-3);
  if (shadow && shadow.material.type !== 'light') return v(0, 0, 0);
  // Lambert BRDF albedo/pi times cosines over pdf (1 / area), times number of lights.
  const g = (cosS * cosL * q.area * L.length) / (dist2 * Math.PI);
  return mul(q.material.emit, g);
}

export function trace(scene, o, d, rand, maxDepth = 12) {
  let color = v(0, 0, 0), through = v(1, 1, 1);
  let specularBounce = true;
  for (let depth = 0; depth < maxDepth; depth++) {
    const hit = scene.bvh.intersect(o, d);
    if (!hit) { color = add(color, hadamard(through, background(scene, d))); break; }
    const m = hit.material;
    if (m.type === 'light') {
      // Lights seen directly or through mirrors/glass count; after a diffuse bounce, NEE already counted them.
      if (hit.front && (specularBounce || !scene.lights.length)) color = add(color, hadamard(through, m.emit));
      break;
    }
    if (m.type === 'diffuse') {
      if (scene.lights.length) color = add(color, hadamard(through, hadamard(m.albedo, sampleLights(scene, hit, rand))));
      through = hadamard(through, m.albedo);
      d = cosineHemisphere(hit.n, rand);
      specularBounce = false;
    } else if (m.type === 'metal') {
      let r = reflect(d, hit.n);
      if (m.fuzz) r = norm(add(r, mul(randomInUnitSphere(rand), m.fuzz)));
      if (dot(r, hit.n) <= 0) break;
      through = hadamard(through, m.albedo);
      d = r; specularBounce = true;
    } else if (m.type === 'glass') {
      const eta = hit.front ? 1 / m.ior : m.ior;
      const cos = Math.min(dot(neg(d), hit.n), 1);
      const refr = refract(d, hit.n, eta);
      d = !refr || rand() < schlick(cos, eta) ? reflect(d, hit.n) : norm(refr);
      specularBounce = true;
    }
    o = hit.p;
    // Russian roulette: stop dim paths early without biasing the estimate.
    if (depth > 3) {
      const pSurvive = Math.min(0.95, Math.max(through.x, through.y, through.z));
      if (rand() > pSurvive) break;
      through = mul(through, 1 / pSurvive);
    }
  }
  return color;
}

// Render rows [y0, y1) of a width x height image, adding `spp` samples per pixel.
// Returns linear RGB sums (not averages) so callers can accumulate progressively.
export function renderRows(scene, width, height, y0, y1, spp, seed) {
  const out = new Float32Array((y1 - y0) * width * 3);
  let s = seed >>> 0 || 1;
  const rand = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let y = y0; y < y1; y++) for (let x = 0; x < width; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < spp; k++) {
      const ray = scene.camera.ray((x + rand()) / width, 1 - (y + rand()) / height, rand);
      const c = trace(scene, ray.o, ray.d, rand);
      // Clamp fireflies from rare caustic paths.
      r += Math.min(c.x, 6); g += Math.min(c.y, 6); b += Math.min(c.z, 6);
    }
    const i = ((y - y0) * width + x) * 3;
    out[i] = r; out[i + 1] = g; out[i + 2] = b;
  }
  return out;
}

// ACES filmic tone mapping (Narkowicz fit) followed by sRGB gamma.
export function toneMap(x, exposure = 1) {
  x *= exposure;
  const y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return Math.round(255 * Math.pow(Math.min(1, Math.max(0, y)), 1 / 2.2));
}
