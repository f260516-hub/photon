// Small 3D vector helpers. Plain objects keep the hot loop fast in V8.
export const v = (x, y, z) => ({ x, y, z });
export const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a, b) => v(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a, s) => v(a.x * s, a.y * s, a.z * s);
export const hadamard = (a, b) => v(a.x * b.x, a.y * b.y, a.z * b.z);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a) => Math.sqrt(dot(a, a));
export const norm = (a) => { const l = len(a) || 1; return v(a.x / l, a.y / l, a.z / l); };
export const neg = (a) => v(-a.x, -a.y, -a.z);
export const reflect = (d, n) => sub(d, mul(n, 2 * dot(d, n)));

// Snell's law. Returns null on total internal reflection.
export function refract(d, n, etaRatio) {
  const cos = Math.min(dot(neg(d), n), 1);
  const perp = mul(add(d, mul(n, cos)), etaRatio);
  const k = 1 - dot(perp, perp);
  if (k < 0) return null;
  return add(perp, mul(n, -Math.sqrt(k)));
}

// Schlick's approximation of Fresnel reflectance.
export function schlick(cos, ior) {
  let r0 = (1 - ior) / (1 + ior); r0 *= r0;
  return r0 + (1 - r0) * Math.pow(1 - cos, 5);
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Cosine-weighted direction around normal n (importance sampling for diffuse surfaces).
export function cosineHemisphere(n, rand) {
  const r1 = rand(), r2 = rand();
  const phi = 2 * Math.PI * r1, r = Math.sqrt(r2);
  const x = Math.cos(phi) * r, y = Math.sin(phi) * r, z = Math.sqrt(1 - r2);
  const a = Math.abs(n.x) > 0.9 ? v(0, 1, 0) : v(1, 0, 0);
  const t = norm(cross(a, n)), b = cross(n, t);
  return norm(add(add(mul(t, x), mul(b, y)), mul(n, z)));
}

export function randomInUnitSphere(rand) {
  for (;;) {
    const p = v(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
    if (dot(p, p) < 1) return p;
  }
}
