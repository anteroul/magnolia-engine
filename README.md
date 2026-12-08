# Magnolia WebGL/WebGPU Benchmarker v0.6.0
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
- Engine split from the benchmark: reusable code lives in `src/engine/`, the benchmark in `src/benchmark/`.
- New `Engine` class: owns the game loop, objects, events and backend switching with WebGL fallback. Optional fixed timestep.
- Engine can be built as a library (`npm run build:lib`) with type declarations. Shaders are bundled into the build.
- Much faster WebGL mode: all triangles drawn in a single call (instanced on WebGL2, `ANGLE_instanced_arrays` or a single batched buffer on WebGL1).
- Less garbage per frame in every mode: renderables no longer rebuild vertex arrays on every update.
- WebGL now uses alpha blending and shows scale changes, matching WebGPU and software modes.
- Fixed rendering failing completely in browsers without WebGPU (e.g. Firefox on Linux).
- Fixed the WebGL1 fallback never being used when WebGL2 is unavailable.
- Fixed spawning with the space key.
- Shader compile and link errors are now logged.
- Breaking: `Renderable` no longer takes the renderer as its first constructor argument.

### TODO:
- Timed benchmark-sequence, which gradually increases the amount of triangles to certain point where FPS is below 10 then changes API performing the same procedure (optional).
- Write a script that automatically updates benchmark-results.

### Wishlist:
- Scenes and SceneManager implementation (for the game engine).
- Support for more complex geometry (for the game engine).
- Desktop version
