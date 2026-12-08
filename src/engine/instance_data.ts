import { Renderable } from "./renderable";

// Per-instance layout: pos (vec2), scale (vec2), color (vec4)
export const INSTANCE_FLOATS = 8;
export const INSTANCE_STRIDE = INSTANCE_FLOATS * 4;

// Writes every renderable's instance attributes into data, back to back
export function packInstances(queue: readonly Renderable[], data: Float32Array) {
    for (let i = 0; i < queue.length; i++) {
        const renderable = queue[i];
        const pos = renderable.position;
        const scale = renderable.scale;
        const color = renderable.color;
        const o = i * INSTANCE_FLOATS;
        data[o] = pos[0];
        data[o + 1] = pos[1];
        data[o + 2] = scale[0];
        data[o + 3] = scale[1];
        data[o + 4] = color[0];
        data[o + 5] = color[1];
        data[o + 6] = color[2];
        data[o + 7] = color[3];
    }
}

// Doubles current (starting from minimum) until it holds needed
export function growCapacity(current: number, needed: number, minimum: number) {
    let capacity = Math.max(current, minimum);
    while (capacity < needed) capacity *= 2;
    return capacity;
}
