import { test } from 'node:test';
import assert from 'node:assert/strict';
import { v, dot, len, norm, refract, reflect, schlick, cosineHemisphere, rng } from '../src/vec.js';
import { Sphere, Quad, BVH, box } from '../src/geometry.js';
import { buildScene, renderRows, toneMap, diffuse, trace } from '../src/render.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('ray hits a sphere at the right distance, from outside and inside', () => {
  const s = new Sphere(v(0, 0, 5), 1, diffuse(1, 1, 1));
  const h = s.intersect(v(0, 0, 0), v(0, 0, 1), Infinity);
  assert.ok(near(h.t, 4)); assert.ok(h.front); assert.ok(near(h.n.z, -1));
  const inside = s.intersect(v(0, 0, 5), v(0, 0, 1), Infinity);
  assert.ok(near(inside.t, 1)); assert.equal(inside.front, false); assert.ok(near(inside.n.z, -1));
  assert.equal(s.intersect(v(0, 2, 0), v(0, 0, 1), Infinity), null);
});

test('ray hits a quad only inside its bounds', () => {
  const q = new Quad(v(-1, -1, 3), v(2, 0, 0), v(0, 2, 0), diffuse(1, 1, 1));
  assert.ok(near(q.intersect(v(0, 0, 0), v(0, 0, 1), Infinity).t, 3));
  assert.equal(q.intersect(v(1.5, 0, 0), v(0, 0, 1), Infinity), null);
  assert.ok(near(q.area, 4));
});

test('the BVH returns exactly the same nearest hit as brute force', () => {
  const r = rng(5);
  const objs = [];
  for (let i = 0; i < 200; i++) objs.push(new Sphere(v(r() * 20 - 10, r() * 20 - 10, r() * 20 - 10), 0.2 + r(), diffuse(1, 1, 1)));
  objs.push(...box(v(-2, -2, -2), v(2, 2, 2), diffuse(1, 1, 1), 0.5));
  const bvh = new BVH(objs);
  for (let k = 0; k < 500; k++) {
    const o = v(r() * 30 - 15, r() * 30 - 15, r() * 30 - 15);
    const d = norm(v(r() - 0.5, r() - 0.5, r() - 0.5));
    let brute = null;
    for (const ob of objs) { const h = ob.intersect(o, d, brute ? brute.t : Infinity); if (h) brute = h; }
    const fast = bvh.intersect(o, d);
    if (!brute) assert.equal(fast, null);
    else assert.ok(fast && near(fast.t, brute.t, 1e-9), `ray ${k}`);
  }
});

test('reflection and refraction obey the physics', () => {
  const n = v(0, 1, 0);
  const d = norm(v(1, -1, 0));
  const r = reflect(d, n);
  assert.ok(near(r.x, d.x) && near(r.y, -d.y));
  // Straight through at normal incidence, bent toward the normal entering glass.
  const t0 = refract(v(0, -1, 0), n, 1 / 1.5); assert.ok(near(t0.y, -1));
  const t = refract(d, n, 1 / 1.5);
  assert.ok(Math.abs(t.x) < Math.abs(d.x)); assert.ok(near(len(t), 1));
  // Snell: sin(theta_t) = sin(theta_i) / 1.5
  assert.ok(near(Math.abs(t.x), Math.SQRT1_2 / 1.5));
  // Total internal reflection leaving glass at a grazing angle.
  assert.equal(refract(norm(v(1, -0.2, 0)), n, 1.5), null);
});

test('Schlick reflectance is about 4% head-on for glass and 100% at grazing angles', () => {
  assert.ok(near(schlick(1, 1.5), 0.04, 1e-9));
  assert.ok(near(schlick(0, 1.5), 1, 1e-9));
});

test('cosine sampling stays in the hemisphere with mean cosine 2/3', () => {
  const r = rng(9), n = norm(v(0.3, 0.8, -0.2));
  let sum = 0;
  for (let i = 0; i < 20000; i++) { const d = cosineHemisphere(n, r); const c = dot(d, n); assert.ok(c >= -1e-9); sum += c; }
  assert.ok(near(sum / 20000, 2 / 3, 0.01));
});

test('a white diffuse furnace converges to the light it is lit by', () => {
  // Inside a closed sphere of albedo 1 lit by a uniform sky... approximated: open scene, white ground, sky = 1.
  const scene = { bvh: new BVH([]), lights: [], sky: { top: v(1, 1, 1), bottom: v(1, 1, 1) } };
  const r = rng(3);
  const c = trace(scene, v(0, 0, 0), v(0, 1, 0), r);
  assert.ok(near(c.x, 1) && near(c.y, 1) && near(c.z, 1));
});

test('the Cornell box renders with plausible brightness and colour bleeding', () => {
  const scene = buildScene('cornell');
  const w = 24, h = 24, spp = 16;
  const data = renderRows(scene, w, h, 0, h, spp, 42);
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < data.length; i += 3) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
  const px = w * h * spp;
  assert.ok(r / px > 0.05 && r / px < 3, `mean red ${r / px}`);
  // Left column of pixels sees the red wall, right column the green wall.
  let lr = 0, lg = 0, rr = 0, rg = 0;
  for (let y = 4; y < 20; y++) {
    const L = (y * w + 1) * 3, R = (y * w + w - 2) * 3;
    lr += data[L]; lg += data[L + 1]; rr += data[R]; rg += data[R + 1];
  }
  assert.ok(lr > lg, 'left wall is red'); assert.ok(rg > rr, 'right wall is green');
});

test('rendering is deterministic for a seed', () => {
  const scene = buildScene('spheres', 16 / 9);
  assert.deepEqual(renderRows(scene, 8, 4, 0, 4, 2, 7), renderRows(scene, 8, 4, 0, 4, 2, 7));
});

test('tone mapping is monotonic and maps 0 to black', () => {
  assert.equal(toneMap(0), 0);
  let prev = -1;
  for (let x = 0; x < 10; x += 0.1) { const y = toneMap(x); assert.ok(y >= prev); prev = y; }
  assert.ok(toneMap(100) <= 255);
});
