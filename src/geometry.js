import { v, sub, dot, cross, add, mul, norm } from './vec.js';

export const EPS = 1e-4;

export class Sphere {
  constructor(center, radius, material) {
    this.c = center; this.r = radius; this.material = material;
    this.min = v(center.x - radius, center.y - radius, center.z - radius);
    this.max = v(center.x + radius, center.y + radius, center.z + radius);
    this.centroid = center;
  }
  intersect(o, d, tMax) {
    const oc = sub(o, this.c);
    const b = dot(oc, d), c = dot(oc, oc) - this.r * this.r;
    const disc = b * b - c;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    let t = -b - s;
    if (t < EPS || t > tMax) { t = -b + s; if (t < EPS || t > tMax) return null; }
    const p = add(o, mul(d, t));
    const outward = mul(sub(p, this.c), 1 / this.r);
    const front = dot(d, outward) < 0;
    return { t, p, n: front ? outward : mul(outward, -1), front, material: this.material };
  }
}

// A parallelogram Q + u*a + v*b for u, v in [0, 1]. Used for walls and area lights.
export class Quad {
  constructor(q, a, b, material) {
    this.q = q; this.a = a; this.b = b; this.material = material;
    const n = cross(a, b);
    this.normal = norm(n);
    this.d = dot(this.normal, q);
    this.w = mul(n, 1 / dot(n, n));
    this.area = Math.sqrt(dot(n, n));
    const pts = [q, add(q, a), add(q, b), add(add(q, a), b)];
    this.min = v(Math.min(...pts.map((p) => p.x)) - EPS, Math.min(...pts.map((p) => p.y)) - EPS, Math.min(...pts.map((p) => p.z)) - EPS);
    this.max = v(Math.max(...pts.map((p) => p.x)) + EPS, Math.max(...pts.map((p) => p.y)) + EPS, Math.max(...pts.map((p) => p.z)) + EPS);
    this.centroid = add(q, mul(add(a, b), 0.5));
  }
  intersect(o, d, tMax) {
    const denom = dot(this.normal, d);
    if (Math.abs(denom) < 1e-9) return null;
    const t = (this.d - dot(this.normal, o)) / denom;
    if (t < EPS || t > tMax) return null;
    const p = add(o, mul(d, t));
    const h = sub(p, this.q);
    const alpha = dot(this.w, cross(h, this.b));
    const beta = dot(this.w, cross(this.a, h));
    if (alpha < 0 || alpha > 1 || beta < 0 || beta > 1) return null;
    const front = denom < 0;
    return { t, p, n: front ? this.normal : mul(this.normal, -1), front, material: this.material };
  }
}

// Six quads forming an axis-aligned box, optionally rotated about Y.
export function box(min, max, material, rotY = 0, pivot = null) {
  const dx = v(max.x - min.x, 0, 0), dy = v(0, max.y - min.y, 0), dz = v(0, 0, max.z - min.z);
  const faces = [
    [v(min.x, min.y, max.z), dx, dy], [v(max.x, min.y, max.z), mul(dz, -1), dy],
    [v(max.x, min.y, min.z), mul(dx, -1), dy], [v(min.x, min.y, min.z), dz, dy],
    [v(min.x, max.y, max.z), dx, mul(dz, -1)], [v(min.x, min.y, min.z), dx, dz],
  ];
  const c = pivot || v((min.x + max.x) / 2, 0, (min.z + max.z) / 2);
  const cs = Math.cos(rotY), sn = Math.sin(rotY);
  const rot = (p) => v(cs * p.x + sn * p.z, p.y, -sn * p.x + cs * p.z);
  const rp = (p) => add(rot(sub(p, c)), c);
  return faces.map(([q, a, b]) => new Quad(rp(q), rot(a), rot(b), material));
}

// Bounding volume hierarchy built with the surface area heuristic over object centroids.
export class BVH {
  constructor(objects) {
    this.objects = objects;
    this.root = objects.length ? this.build(objects.slice()) : null;
  }
  static bounds(list) {
    const min = v(Infinity, Infinity, Infinity), max = v(-Infinity, -Infinity, -Infinity);
    for (const o of list) {
      min.x = Math.min(min.x, o.min.x); min.y = Math.min(min.y, o.min.y); min.z = Math.min(min.z, o.min.z);
      max.x = Math.max(max.x, o.max.x); max.y = Math.max(max.y, o.max.y); max.z = Math.max(max.z, o.max.z);
    }
    return { min, max };
  }
  static area({ min, max }) { const x = max.x - min.x, y = max.y - min.y, z = max.z - min.z; return 2 * (x * y + y * z + z * x); }
  build(list) {
    const b = BVH.bounds(list);
    if (list.length <= 2) return { ...b, leaf: list };
    let best = { cost: Infinity };
    for (const axis of ['x', 'y', 'z']) {
      list.sort((p, q) => p.centroid[axis] - q.centroid[axis]);
      for (let i = 1; i < list.length; i++) {
        const cost = i * BVH.area(BVH.bounds(list.slice(0, i))) + (list.length - i) * BVH.area(BVH.bounds(list.slice(i)));
        if (cost < best.cost) best = { cost, axis, i };
      }
    }
    if (best.cost >= list.length * BVH.area(b)) return { ...b, leaf: list };
    list.sort((p, q) => p.centroid[best.axis] - q.centroid[best.axis]);
    return { ...b, left: this.build(list.slice(0, best.i)), right: this.build(list.slice(best.i)) };
  }
  static hitBox(node, o, inv, tMax) {
    let t0 = 0, t1 = tMax;
    for (const ax of ['x', 'y', 'z']) {
      let a = (node.min[ax] - o[ax]) * inv[ax], b = (node.max[ax] - o[ax]) * inv[ax];
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a; if (b < t1) t1 = b;
      if (t1 < t0) return false;
    }
    return true;
  }
  intersect(o, d, tMax = Infinity) {
    if (!this.root) return null;
    const inv = v(1 / d.x, 1 / d.y, 1 / d.z);
    let hit = null;
    const stack = [this.root];
    while (stack.length) {
      const node = stack.pop();
      if (!BVH.hitBox(node, o, inv, hit ? hit.t : tMax)) continue;
      if (node.leaf) {
        for (const obj of node.leaf) { const h = obj.intersect(o, d, hit ? hit.t : tMax); if (h) hit = h; }
      } else { stack.push(node.left, node.right); }
    }
    return hit;
  }
}
