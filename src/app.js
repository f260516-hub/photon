import { toneMap } from './render.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c'), ctx = canvas.getContext('2d');
const threads = Math.max(1, Math.min(16, (navigator.hardwareConcurrency || 4) - 1));
$('threads').textContent = threads;
const workers = Array.from({ length: threads }, () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));

let W, H, accum, passes, job = 0, running = true, started, rays, img, queue, busy, sppPerPass;
const BAND = 16;

function reset() {
  job++;
  const name = $('scene').value;
  const size = Number($('res').value);
  W = size; H = name === 'spheres' ? Math.round(size * 9 / 16) : name === 'caustics' ? Math.round(size * 2 / 3) : size;
  canvas.width = W; canvas.height = H;
  accum = new Float32Array(W * H * 3);
  passes = new Uint16Array(Math.ceil(H / BAND));
  img = ctx.createImageData(W, H);
  started = performance.now(); rays = 0; busy = 0;
  sppPerPass = 1;
  queue = [];
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (const w of workers) dispatch(w);
}

function nextBand() {
  // Always work on the band with the fewest passes so the image fills evenly.
  let best = 0;
  for (let i = 1; i < passes.length; i++) if (passes[i] < passes[best]) best = i;
  passes[best]++;
  return best;
}

function dispatch(w) {
  if (!running) return;
  const band = nextBand();
  const y0 = band * BAND, y1 = Math.min(H, y0 + BAND);
  busy++;
  w.postMessage({ job, name: $('scene').value, aspect: W / H, width: W, height: H, y0, y1, spp: sppPerPass, seed: (Math.random() * 2 ** 32) >>> 0 });
}

for (const w of workers) {
  w.onmessage = (e) => {
    busy--;
    const { job: j, y0, y1, data } = e.data;
    if (j !== job) { dispatch(w); return; }
    const off = y0 * W * 3;
    for (let i = 0; i < data.length; i++) accum[off + i] += data[i];
    rays += (y1 - y0) * W * sppPerPass;
    drawBand(y0, y1);
    dispatch(w);
  };
}

function drawBand(y0, y1) {
  const n = passes[Math.floor(y0 / BAND)] * sppPerPass;
  const exposure = Number($('exp').value);
  const d = img.data;
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, o = (y * W + x) * 4;
    d[o] = toneMap(accum[i] / n, exposure); d[o + 1] = toneMap(accum[i + 1] / n, exposure); d[o + 2] = toneMap(accum[i + 2] / n, exposure); d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0, 0, y0, W, y1 - y0);
}

function redrawAll() { for (let y = 0; y < H; y += BAND) if (passes[y / BAND]) drawBand(y, Math.min(H, y + BAND)); }

setInterval(() => {
  const min = Math.min(...passes);
  $('spp').textContent = min * sppPerPass;
  const s = (performance.now() - started) / 1000;
  $('time').textContent = `${s.toFixed(0)} s`;
  $('rps').textContent = s > 0 ? Math.round(rays / s).toLocaleString() : '-';
}, 500);

$('scene').onchange = reset;
$('res').onchange = reset;
$('exp').oninput = redrawAll;
$('toggle').onclick = () => {
  running = !running;
  $('toggle').textContent = running ? 'Pause' : 'Resume';
  if (running) for (const w of workers) dispatch(w);
};
$('save').onclick = () => {
  const a = document.createElement('a');
  a.download = `photon-${$('scene').value}-${Math.min(...passes)}spp.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
};
reset();
