import { createRenderPipeline } from "./pipeline";
import { INSTANCE_FLOATS, growCapacity, packInstances } from "./instance_data";
import { Renderable } from "./renderable";
import { SoftwareRasterizer } from "./software_rasterizer";
import { WebGLBatchRenderer } from "./webgl_batch";
import { loadShaderWGPU } from "./shader_loader";
import triangleInstancedWGSL from "./shaders/triangle_instanced.wgsl?raw";

// GPUCanvasContext is undefined in browsers without WebGPU, so instanceof alone would throw
function isGPUContext(ctx: unknown): ctx is GPUCanvasContext {
    return typeof GPUCanvasContext !== "undefined" && ctx instanceof GPUCanvasContext;
}

function isWebGL2Context(ctx: unknown): ctx is WebGL2RenderingContext {
    return typeof WebGL2RenderingContext !== "undefined" && ctx instanceof WebGL2RenderingContext;
}

export class Renderer {
    private _canvas: HTMLCanvasElement;
    private _ctx: GPUCanvasContext | WebGL2RenderingContext | WebGLRenderingContext | CanvasRenderingContext2D | null;
    // WGPU rendering:
    private _adapter!: GPUAdapter | null;
    private _device!: GPUDevice | null;
    private _pipeline!: GPURenderPipeline | null;
    private _textureFormat!: GPUTextureFormat | null;
    private _instanceBuffer: GPUBuffer | null = null;
    private _instanceData: Float32Array<ArrayBuffer> = new Float32Array(0);
    private _renderPassDescriptor!: GPURenderPassDescriptor;
    private _colorAttachment!: GPURenderPassColorAttachment;
    // WebGL rendering:
    private _batch: WebGLBatchRenderer | null = null;
    // Software rendering:
    private _rasterizer: SoftwareRasterizer | null = null;

    public renderQueue: Array<Renderable> = [];
    public isDestroyed: boolean;

    constructor(canvas: HTMLCanvasElement | null, renderMode: any) {
        this._canvas = <HTMLCanvasElement>canvas;
        this._canvas.width = this._canvas.width; // Clears and resets the canvas
        this._ctx = null; // Reset context to ensure fresh initialization
        this._ctx = renderMode;
        this.isDestroyed = false;
    }

    async init() {
        // Reset flag
        this.isDestroyed = false;
        if (isGPUContext(this._ctx)) {
            // WebGPU initialization:
            if (!navigator.gpu) {
                throw new Error("WebGPU not supported on this browser. Switching render mode to WebGL.");
            } else {
                console.log("WebGPU support confirmed.");

                this._adapter = <GPUAdapter>await navigator?.gpu?.requestAdapter();

                if (!this._adapter) {
                    throw new Error("No appropriate GPU adapter found.");
                }

                this._ctx = <GPUCanvasContext>this._canvas.getContext("webgpu");

                if (!this._ctx) {
                    throw new Error("Failed to initialize WebGPU.");
                }

                this._textureFormat = navigator.gpu.getPreferredCanvasFormat();
                this._device = await this._adapter.requestDevice();

                this._ctx.configure({
                    device: <GPUDevice>this._device,
                    format: this._textureFormat,
                });

                this._pipeline = await createRenderPipeline(
                    this._device,
                    this._textureFormat,
                    loadShaderWGPU(triangleInstancedWGSL, this._device)
                );

                // Reused every frame; only the view changes
                this._colorAttachment = {
                    view: <GPUTextureView><unknown>null,
                    loadOp: "clear",
                    storeOp: "store",
                    clearValue: { r: 0.0, g: 0.0, b: 0.0, a: 1.0 },
                };
                this._renderPassDescriptor = { colorAttachments: [this._colorAttachment] };

                const dpr = window.devicePixelRatio || 1;
                this._canvas.width = Math.floor(this._canvas.clientWidth * dpr);
                this._canvas.height = Math.floor(this._canvas.clientHeight * dpr);
            }
            // initialization finished
        } else if (this._ctx instanceof CanvasRenderingContext2D) {
            // Software initialization:
            const dpr = window.devicePixelRatio || 1;
            this._canvas.width = Math.floor(this._canvas.clientWidth * dpr);
            this._canvas.height = Math.floor(this._canvas.clientHeight * dpr);
            this._rasterizer = new SoftwareRasterizer(this._ctx, this._canvas.width, this._canvas.height);
            // initialization finished
        } else if (this._ctx instanceof WebGLRenderingContext || isWebGL2Context(this._ctx)) {
            // WebGL initialization:
            const dpr = window.devicePixelRatio || 1;
            this._canvas.width = Math.floor(this._canvas.clientWidth * dpr);
            this._canvas.height = Math.floor(this._canvas.clientHeight * dpr);
            this._ctx.viewport(0, 0, this._canvas.width, this._canvas.height);

            this._batch = new WebGLBatchRenderer(this._ctx);
            console.log("WebGL batch mode: " + this._batch.mode);
            // initialization finished
        } else {
            throw new Error("Unsupported rendering context.");
        }
        console.log(this.currentAPI + " initialized.");
    }

    render() {
        if (!this.ctx || this.isDestroyed) return; // Prevent crashes
        if (this._batch) {
            this._batch.render(this.renderQueue);
        } else if (this._rasterizer) {
            this.renderSoftware();
        } else {
            this.renderWebGPU();
        }
    }

    // All triangles are drawn with a single instanced draw call
    private renderWebGPU() {
        const count = this.renderQueue.length;
        this.ensureInstanceCapacity(count);
        packInstances(this.renderQueue, this._instanceData);

        const device = this.device;
        if (count > 0) {
            device.queue.writeBuffer(<GPUBuffer>this._instanceBuffer, 0, this._instanceData, 0, count * INSTANCE_FLOATS);
        }

        this._colorAttachment.view = this.ctx.getCurrentTexture().createView();
        const commandEncoder = device.createCommandEncoder();
        const passEncoder = commandEncoder.beginRenderPass(this._renderPassDescriptor);
        if (count > 0) {
            passEncoder.setPipeline(<GPURenderPipeline>this._pipeline);
            passEncoder.setVertexBuffer(0, this._instanceBuffer);
            passEncoder.draw(3, count, 0, 0);
        }
        passEncoder.end();
        device.queue.submit([commandEncoder.finish()]);
    }

    // Grows the instance buffer to the next power of two when the queue outgrows it
    private ensureInstanceCapacity(count: number) {
        const needed = Math.max(count, 1) * INSTANCE_FLOATS;
        if (this._instanceBuffer && this._instanceData.length >= needed) return;

        const capacity = growCapacity(this._instanceData.length, needed, 1024 * INSTANCE_FLOATS);

        this._instanceBuffer?.destroy();
        this._instanceData = new Float32Array(capacity);
        this._instanceBuffer = this.device.createBuffer({
            label: "triangle instances",
            size: this._instanceData.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
    }

    private renderSoftware() {
        const rasterizer = <SoftwareRasterizer>this._rasterizer;
        rasterizer.clear();
        for (let i = 0; i < this.renderQueue.length; i++) {
            const renderable = this.renderQueue[i];
            rasterizer.drawTriangle(renderable.position, renderable.scale, renderable.color);
        }
        rasterizer.present();
    }

    get ctx() {
        return <GPUCanvasContext>this._ctx;
    }

    get ctxGL() {
        return <WebGL2RenderingContext | WebGLRenderingContext>this._ctx;
    }

    get device() {
        return <GPUDevice>this._device;
    }

    get format() {
        return <GPUTextureFormat>this._textureFormat;
    }

    get currentAPI() {
        if (navigator.gpu && isGPUContext(this._ctx))
            return "WebGPU";
        else if (isWebGL2Context(this._ctx))
            return "WebGL";
        else if (this._ctx instanceof WebGLRenderingContext)
            return "Legacy WebGL";
        else if (this._ctx instanceof CanvasRenderingContext2D)
            return "Software";
        else
            return "none";
    }

    get geometryCount() {
        return this.renderQueue.length;
    }

    get pipeline() {
        return <GPURenderPipeline>this._pipeline;
    }

    destroy() {
        console.log("Destroying renderer...");
        this.isDestroyed = true; // Prevent further rendering

        if (!this._ctx) {
            console.warn("Renderer already destroyed!");
            return;
        }

        this.renderQueue.length = 0; // Clear render queue

        if (isGPUContext(this._ctx)) {
            console.log("Cleaning up WebGPU resources...");
            this._instanceBuffer?.destroy();
            this._instanceBuffer = null;
            this._instanceData = new Float32Array(0);
            this._pipeline = null;
            this._textureFormat = null;
            this._device = null;
            this._adapter = null;
        } else if (this._batch) {
            console.log("Cleaning up WebGL resources...");
            this._batch.destroy();
            this._batch = null;
        } else if (this._ctx instanceof CanvasRenderingContext2D) {
            console.log("Cleaning up software renderer resources...");
            this._rasterizer = null;
        }

        // Reset canvas state
        this._canvas.width = this._canvas.width; // Clears and resets the canvas
        this._ctx = null;
    }
}
