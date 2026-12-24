// Render a scene to a PNG from the command line, using all CPU cores.
//   node tools/render.js cornell 400 400 128 out.png
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildScene, renderRows, toneMap } from '../src/render.js';
import { encodePNG } from './png.js';

if (!isMainThread) {
  const { name, w, h, y0, y1, spp, seed } = workerData;
  const scene = buildScene(name, w / h);
  parentPort.postMessage(renderRows(scene, w, h, y0, y1, spp, seed));
} else {
  const [name = 'cornell', W = '300', H = '300', SPP = '64', out = `${name}.png`] = process.argv.slice(2);
  const w = Number(W), h = Number(H), spp = Number(SPP);
  const n = os.cpus().length;
  const t0 = Date.now();
  const rows = Math.ceil(h / n);
  const parts = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((res, rej) => {
    const y0 = k * rows, y1 = Math.min(h, y0 + rows);
    if (y0 >= y1) return res(null);
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { name, w, h, y0, y1, spp, seed: 1234 + k } });
    wk.on('message', (data) => res({ y0, data })); wk.on('error', rej);
  })));
  const rgb = new Uint8Array(w * h * 3);
  for (const p of parts) if (p) for (let i = 0; i < p.data.length; i++) rgb[p.y0 * w * 3 + i] = toneMap(p.data[i] / spp);
  fs.writeFileSync(out, encodePNG(w, h, rgb));
  console.log(`${name}: ${w}x${h}, ${spp} samples/pixel, ${n} threads, ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${out}`);
}
