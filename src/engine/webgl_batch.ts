import { Renderable } from "./renderable";
import { INSTANCE_FLOATS, INSTANCE_STRIDE, growCapacity, packInstances } from "./instance_data";
import { loadShaderGL } from "./shader_loader";
import triangleInstancedGLSL from "./shaders/triangle_instanced.glsl?raw";
import triangleBatchedGLSL from "./shaders/triangle_batched.glsl?raw";

type GL = WebGL2RenderingContext | WebGLRenderingContext;

// How the queue gets drawn in one call:
// - "webgl2":   instanced; corners come from gl_VertexID
// - "angle":    WebGL1 + ANGLE_instanced_arrays; corners from a static buffer
// - "expanded": WebGL1 without instancing; every triangle written out as 3 vertices
type BatchMode = "webgl2" | "angle" | "expanded";

// Same unit triangle as the WebGPU shader
const CORNERS = new Float32Array([0.0, 0.5, -0.5, -0.5, 0.5, -0.5]);
// "expanded" vertex layout: corner (vec2) followed by the instance attributes
const EXPANDED_FLOATS = 2 + INSTANCE_FLOATS;
const MIN_TRIANGLES = 1024;

export class WebGLBatchRenderer {
    private _gl: GL;
    private _mode: BatchMode;
    private _instancing: ANGLE_instanced_arrays | null = null;
    private _program: WebGLProgram;
    private _buffer: WebGLBuffer;
    private _cornerBuffer: WebGLBuffer | null = null;
    private _data: Float32Array<ArrayBuffer> = new Float32Array(0);

    constructor(gl: GL) {
        this._gl = gl;

        if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
            this._mode = "webgl2";
        } else {
            this._instancing = gl.getExtension("ANGLE_instanced_arrays");
            this._mode = this._instancing ? "angle" : "expanded";
        }

        const program = this._mode === "webgl2"
            ? loadShaderGL(triangleInstancedGLSL, gl, ["aPos", "aScale", "aColor"])
            : loadShaderGL(triangleBatchedGLSL, gl, ["aCorner", "aPos", "aScale", "aColor"]);
        if (!program) throw new Error("Failed to build WebGL shader program.");
        this._program = program;
        this._buffer = gl.createBuffer();

        // This is the context's only program and buffer layout, so all state is set once here
        gl.useProgram(program);
        gl.clearColor(0.0, 0.0, 0.0, 1.0);
        // Matches the WebGPU pipeline's blend state
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        this.ensureCapacity(MIN_TRIANGLES * this.floatsPerTriangle);
        this.configureAttributes();
    }

    private configureAttributes() {
        const gl = this._gl;
        const FLOAT = 4;

        switch (this._mode) {
            case "webgl2":
                gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
                this.attribute(0, 2, INSTANCE_STRIDE, 0, true);
                this.attribute(1, 2, INSTANCE_STRIDE, 2 * FLOAT, true);
                this.attribute(2, 4, INSTANCE_STRIDE, 4 * FLOAT, true);
                break;
            case "angle":
                this._cornerBuffer = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, this._cornerBuffer);
                gl.bufferData(gl.ARRAY_BUFFER, CORNERS, gl.STATIC_DRAW);
                this.attribute(0, 2, 0, 0, false);

                gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
                this.attribute(1, 2, INSTANCE_STRIDE, 0, true);
                this.attribute(2, 2, INSTANCE_STRIDE, 2 * FLOAT, true);
                this.attribute(3, 4, INSTANCE_STRIDE, 4 * FLOAT, true);
                break;
            case "expanded": {
                const stride = EXPANDED_FLOATS * FLOAT;
                gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
                this.attribute(0, 2, stride, 0, false);
                this.attribute(1, 2, stride, 2 * FLOAT, false);
                this.attribute(2, 2, stride, 4 * FLOAT, false);
                this.attribute(3, 4, stride, 6 * FLOAT, false);
                break;
            }
        }
    }

    private attribute(location: number, size: number, stride: number, offset: number, perInstance: boolean) {
        const gl = this._gl;
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
        if (!perInstance) return;
        if (this._mode === "webgl2") {
            (<WebGL2RenderingContext>gl).vertexAttribDivisor(location, 1);
        } else {
            this._instancing?.vertexAttribDivisorANGLE(location, 1);
        }
    }

    render(queue: readonly Renderable[]) {
        const gl = this._gl;
        gl.clear(gl.COLOR_BUFFER_BIT);

        const count = queue.length;
        if (count === 0) return;

        const used = count * this.floatsPerTriangle;
        this.ensureCapacity(used);
        if (this._mode === "expanded") {
            packExpanded(queue, this._data);
        } else {
            packInstances(queue, this._data);
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
        if (this._mode === "webgl2") {
            (<WebGL2RenderingContext>gl).bufferSubData(gl.ARRAY_BUFFER, 0, this._data, 0, used);
        } else {
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._data.subarray(0, used));
        }

        switch (this._mode) {
            case "webgl2":
                (<WebGL2RenderingContext>gl).drawArraysInstanced(gl.TRIANGLES, 0, 3, count);
                break;
            case "angle":
                this._instancing?.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 3, count);
                break;
            case "expanded":
                gl.drawArrays(gl.TRIANGLES, 0, count * 3);
                break;
        }
    }

    // Reallocating keeps the same buffer object, so attribute pointers stay valid
    private ensureCapacity(neededFloats: number) {
        if (this._data.length >= neededFloats) return;

        const minimum = MIN_TRIANGLES * this.floatsPerTriangle;
        this._data = new Float32Array(growCapacity(this._data.length, neededFloats, minimum));

        const gl = this._gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this._data.byteLength, gl.DYNAMIC_DRAW);
    }

    private get floatsPerTriangle() {
        return this._mode === "expanded" ? EXPANDED_FLOATS * 3 : INSTANCE_FLOATS;
    }

    get mode() {
        return this._mode;
    }

    destroy() {
        const gl = this._gl;
        gl.deleteBuffer(this._buffer);
        if (this._cornerBuffer) gl.deleteBuffer(this._cornerBuffer);
        gl.deleteProgram(this._program);
    }
}

// Writes 3 vertices per triangle, each carrying its corner and the triangle's attributes
function packExpanded(queue: readonly Renderable[], data: Float32Array) {
    let o = 0;
    for (let i = 0; i < queue.length; i++) {
        const renderable = queue[i];
        const pos = renderable.position;
        const scale = renderable.scale;
        const color = renderable.color;
        for (let v = 0; v < 3; v++) {
            data[o] = CORNERS[v * 2];
            data[o + 1] = CORNERS[v * 2 + 1];
            data[o + 2] = pos[0];
            data[o + 3] = pos[1];
            data[o + 4] = scale[0];
            data[o + 5] = scale[1];
            data[o + 6] = color[0];
            data[o + 7] = color[1];
            data[o + 8] = color[2];
            data[o + 9] = color[3];
            o += EXPANDED_FLOATS;
        }
    }
}
