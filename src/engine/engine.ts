import { vec4 } from "gl-matrix";
import { Renderer } from "./renderer";
import { Renderable } from "./renderable";
import { GameObject } from "./game_object";
import { API, apiFromName, canInitWebGPU, contextTypeFor } from "./render_modes";

export type BackendPreference = API | "auto";

export interface EngineOptions {
    // Existing canvas to take the place of. It is replaced on the first backend switch,
    // because a canvas can't change context type once it has one.
    canvas?: HTMLCanvasElement | null;
    // Where backend canvases are mounted. Defaults to the canvas' parent, then document.body.
    container?: HTMLElement;
    // Backend to start with. "auto" picks WebGPU when available, otherwise WebGL.
    backend?: BackendPreference;
    // Fixed update step in milliseconds. Omit to update once per frame with the frame's delta.
    fixedTimestep?: number;
    // Upper bound on fixed updates per frame, so a slow frame can't spiral.
    maxSubsteps?: number;
}

export interface EngineEvents {
    frame: (deltaTime: number) => void;
    backendChanged: (api: API) => void;
}

type Listeners = { [K in keyof EngineEvents]: Set<EngineEvents[K]> };

export class Engine {
    private _container: HTMLElement;
    private _canvas: HTMLCanvasElement | null;
    private _ownsCanvas = false;
    private _renderer: Renderer | null = null;
    private _objects: GameObject[] = [];
    private _listeners: Listeners = { frame: new Set(), backendChanged: new Set() };

    private _fixedTimestep: number | undefined;
    private _maxSubsteps: number;
    private _accumulator = 0;
    private _prevFrame = 0;
    private _frameId = 0;
    private _running = false;
    private _switchGeneration = 0;

    constructor(options: EngineOptions = {}) {
        this._canvas = options.canvas ?? null;
        this._container = options.container ?? this._canvas?.parentElement ?? document.body;
        this._fixedTimestep = options.fixedTimestep;
        this._maxSubsteps = options.maxSubsteps ?? 5;
    }

    // Creates an engine and initializes its first backend.
    static async create(options: EngineOptions = {}): Promise<Engine> {
        const engine = new Engine(options);
        await engine.setBackend(options.backend ?? "auto");
        return engine;
    }

    // Switches to a new rendering backend, falling back to WebGL if it fails.
    // Resolves to false if a newer switch superseded this one or no backend could start.
    // All objects are cleared, since their render resources belong to the old backend.
    async setBackend(preference: BackendPreference = "auto"): Promise<boolean> {
        const generation = ++this._switchGeneration;

        let requested = preference;
        if (requested === "auto") {
            requested = (await canInitWebGPU()) ? API.WEBGPU : API.WEBGL;
        }
        const candidates = requested === API.WEBGL ? [API.WEBGL] : [requested, API.WEBGL];

        for (const api of candidates) {
            if (generation !== this._switchGeneration) return false;

            const canvas = document.createElement("canvas");
            this._container.appendChild(canvas);

            // Browsers without WebGL2 still get the legacy WebGL path
            const context = canvas.getContext(contextTypeFor(api))
                ?? (api === API.WEBGL ? canvas.getContext("webgl") : null);
            if (!context) {
                console.warn(`Failed to initialize ${api} context.`);
                canvas.remove();
                continue;
            }

            const renderer = new Renderer(canvas, context);
            try {
                await renderer.init();
            } catch (err) {
                console.warn(`${api} init failed.`, err);
                renderer.destroy();
                canvas.remove();
                continue;
            }

            if (generation !== this._switchGeneration) {
                renderer.destroy();
                canvas.remove();
                return false;
            }

            this.replaceRenderer(renderer, canvas);
            return true;
        }
        return false;
    }

    private replaceRenderer(renderer: Renderer, canvas: HTMLCanvasElement) {
        cancelAnimationFrame(this._frameId);
        this._renderer?.destroy();
        this._canvas?.remove();

        this._renderer = renderer;
        this._canvas = canvas;
        this._ownsCanvas = true;
        this._objects = [];
        this._accumulator = 0;
        this._prevFrame = performance.now();

        this.emit("backendChanged", apiFromName(renderer.currentAPI));
        if (this._running) this._frameId = requestAnimationFrame(this.tick);
    }

    start() {
        if (this._running) return;
        this._running = true;
        this._accumulator = 0;
        this._prevFrame = performance.now();
        if (this._renderer) this._frameId = requestAnimationFrame(this.tick);
    }

    stop() {
        this._running = false;
        cancelAnimationFrame(this._frameId);
    }

    private tick = () => {
        const renderer = this._renderer;
        if (!this._running || !renderer || renderer.isDestroyed) return;

        const currentFrame = performance.now();
        const deltaTime = currentFrame - this._prevFrame;
        this._prevFrame = currentFrame;

        const step = this._fixedTimestep;
        if (step) {
            this._accumulator = Math.min(this._accumulator + deltaTime, step * this._maxSubsteps);
            while (this._accumulator >= step) {
                this.update(step);
                this._accumulator -= step;
            }
        } else {
            this.update(deltaTime);
        }

        renderer.render();
        this.emit("frame", deltaTime);

        this._frameId = requestAnimationFrame(this.tick);
    };

    private update(deltaTime: number) {
        // Objects spawned during this update start updating next frame
        const objects = this._objects;
        const count = objects.length;
        for (let i = 0; i < count; i++) {
            objects[i].update(deltaTime);
        }
    }

    add(gameObject: GameObject) {
        this.requireRenderer().renderQueue.push(gameObject.texture);
        this._objects.push(gameObject);
        return gameObject;
    }

    remove(gameObject: GameObject) {
        const index = this._objects.indexOf(gameObject);
        if (index === -1) return;
        this._objects.splice(index, 1);

        const queue = this.requireRenderer().renderQueue;
        const queueIndex = queue.indexOf(gameObject.texture);
        if (queueIndex !== -1) queue.splice(queueIndex, 1);
    }

    // Spawns a triangle at (x, y) in normalized device coordinates.
    spawn(x: number, y: number, size: number, color: vec4) {
        const renderable = new Renderable([0, 0], [size / 3 * 2, size], color);
        return this.add(new GameObject([x, y], renderable));
    }

    on<K extends keyof EngineEvents>(event: K, listener: EngineEvents[K]): () => void {
        this._listeners[event].add(listener);
        return () => this._listeners[event].delete(listener);
    }

    private emit<K extends keyof EngineEvents>(event: K, ...args: Parameters<EngineEvents[K]>) {
        for (const listener of this._listeners[event]) {
            (listener as (...a: Parameters<EngineEvents[K]>) => void)(...args);
        }
    }

    private requireRenderer() {
        if (!this._renderer) {
            throw new Error("Engine has no active renderer. Await create() or setBackend() first.");
        }
        return this._renderer;
    }

    destroy() {
        this.stop();
        ++this._switchGeneration; // cancels any in-flight backend switch
        this._renderer?.destroy();
        this._renderer = null;
        if (this._ownsCanvas) this._canvas?.remove();
        this._canvas = null;
        this._objects = [];
        this._listeners.frame.clear();
        this._listeners.backendChanged.clear();
    }

    get renderer() {
        return this._renderer;
    }

    get backend(): API | null {
        return this._renderer ? apiFromName(this._renderer.currentAPI) : null;
    }

    get canvas() {
        return this._canvas;
    }

    get objects(): readonly GameObject[] {
        return this._objects;
    }

    get isRunning() {
        return this._running;
    }
}
