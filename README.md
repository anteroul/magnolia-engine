# Magnolia WebGL/WebGPU Benchmarker v0.5.3
### Browser based WebGL/WebGPU benchmarker written in TypeScript.

### Using the engine
The engine lives in `src/engine/` and the benchmark page in `src/benchmark/` is built on its public API.
```ts
import { Engine, API } from "magnolia-engine";

const engine = await Engine.create({ canvas: document.querySelector("canvas"), backend: "auto" });
engine.spawn(0, 0, 0.3, new Float32Array([1, 0, 0, 1]));
engine.on("frame", (dt) => console.log(dt));
engine.start();

await engine.setBackend(API.SOFTWARE); // switching backends clears all objects
```
- `npm run build` builds the benchmark page into `dist/`.
- `npm run build:lib` builds the engine library into `lib/` (ES module + type declarations).
- `npm run typecheck` typechecks everything.

### Changes:
- Better performance in WebGPU mode.
- Software rendering mode.

### TODO:
- Timed benchmark-sequence, which gradually increases the amount of triangles to certain point where FPS is below 10 then changes API performing the same procedure (optional).
- Write a script that automatically updates benchmark-results.

### Wishlist:
- Scenes and SceneManager implementation (for the game engine).
- Support for more complex geometry (for the game engine).
- Desktop version
