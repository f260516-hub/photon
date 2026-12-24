import { buildScene, renderRows } from './render.js';

let scene = null, sceneKey = '';
self.onmessage = (e) => {
  const { job, name, aspect, width, height, y0, y1, spp, seed } = e.data;
  const key = `${name}:${aspect}`;
  if (key !== sceneKey) { scene = buildScene(name, aspect); sceneKey = key; }
  const data = renderRows(scene, width, height, y0, y1, spp, seed);
  self.postMessage({ job, y0, y1, data }, [data.buffer]);
};
