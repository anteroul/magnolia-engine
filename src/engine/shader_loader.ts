export function loadShaderWGPU(source: string, device: GPUDevice): GPUShaderModule {
    return device.createShaderModule({ code: source });
}

// GLSL sources hold both stages, separated by a "//Fragment shader" marker.
// attributes[i] is bound to location i before linking.
export function loadShaderGL(source: string, gl: WebGL2RenderingContext | WebGLRenderingContext, attributes: string[] = []): WebGLProgram | null {
    // #version has to be the first thing in each stage
    const [vertexShaderSource, fragmentShaderSource] = source.split("//Fragment shader").map(s => s.trim());

    const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
    if (!vertexShader || !fragmentShader) return null;

    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    attributes.forEach((name, location) => gl.bindAttribLocation(program, location, name));
    gl.linkProgram(program);

    // The program keeps the compiled stages alive
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.log("SHADER_ERROR: Failed to link shader program!", gl.getProgramInfoLog(program));
        gl.deleteProgram(program);
        return null;
    }
    return program;
}

function compileShader(gl: WebGL2RenderingContext | WebGLRenderingContext, type: GLenum, source: string) {
    const shader = gl.createShader(type);
    if (!shader) {
        console.log("SHADER_ERROR: Failed to create shader!");
        return null;
    }

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const stage = type === gl.VERTEX_SHADER ? "vertex" : "fragment";
        console.log(`SHADER_ERROR: Failed to compile ${stage} shader!`, gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}
