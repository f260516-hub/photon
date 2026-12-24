# Photon

**A physically based path tracer written from scratch in plain JavaScript.** It renders global illumination, soft shadows, colour bleeding, glass with Fresnel reflections, brushed metal and depth of field, progressively, on every CPU core, right in the browser.

**Open it:** https://f260516-hub.github.io/photon/

| Cornell box | Field of spheres | Glass and caustics |
|---|---|---|
| ![Cornell box](docs/cornell.png) | ![Spheres](docs/spheres.png) | ![Caustics](docs/caustics.png) |

*(rendered by `tools/render.js`, the same engine as the page)*

## What it does

A path tracer follows light backwards: from the camera, through each pixel, bouncing off surfaces until it reaches a light. Averaging many random paths per pixel converges to the true solution of the rendering equation. Photon implements:

- **Monte Carlo path tracing** with unbiased **Russian roulette** termination
- **Next-event estimation:** at every diffuse bounce it also samples a random point on an area light and casts a shadow ray, which cuts noise dramatically in indoor scenes
- **Cosine-weighted importance sampling** for diffuse surfaces
- **Materials:** Lambertian diffuse, metal with roughness, dielectric glass (Snell's law, total internal reflection, Schlick Fresnel), area lights
- **Geometry:** spheres, quads (parallelograms) and rotated boxes
- **Bounding volume hierarchy** built with the surface area heuristic, traversed with a slab test
- **Thin-lens camera** with aperture and focus distance for depth of field
- **ACES filmic tone mapping** and sRGB gamma, adjustable exposure
- **Progressive, parallel rendering:** the image is split into bands and handed to a pool of Web Workers, always refining the band with the fewest samples so the picture sharpens evenly
- Save the render as PNG

## Tests

`npm test` runs 10 tests that check the physics and the maths, not just that code runs:

- sphere and quad intersection, including rays starting inside a sphere
- the BVH returns **exactly** the same nearest hit as brute force on 500 random rays through 200+ objects
- reflection, Snell's law (checks the refracted angle numerically) and total internal reflection
- Schlick reflectance of glass is 4% head-on and 100% at grazing angles
- cosine sampling stays in the hemisphere with mean cosine 2/3
- a "white furnace" (uniform sky, nothing to hit) returns exactly the sky radiance
- the Cornell box renders with the red wall on the left and green on the right (colour bleeding works)
- seeded renders are deterministic; tone mapping is monotonic

## Run it

```bash
python3 -m http.server 8000                  # open http://localhost:8000
node tools/render.js cornell 600 600 512 out.png   # render to a PNG from the terminal, all cores
npm test
```

## Project layout

```
src/vec.js        vectors, reflection, refraction, Fresnel, sampling
src/geometry.js   spheres, quads, boxes, BVH
src/render.js     materials, camera, scenes, the path tracer, tone mapping
src/worker.js     renders bands of rows for the page
src/app.js        progressive rendering UI
tools/render.js   multi-threaded command-line renderer (worker_threads)
tools/png.js      dependency-free PNG encoder
```

## Built with AI

This project was built openly with AI.

- **Aoun** chose the project, set the goals (a real physically based renderer, running in a browser link, with tests that check the physics) and directs the work.
- **Claude** (Anthropic's AI assistant) wrote the renderer, the UI, the tests and this README.
- The tests run on every push with GitHub Actions.

## License

MIT
