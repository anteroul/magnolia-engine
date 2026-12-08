#version 300 es
in vec2 aPos;
in vec2 aScale;
in vec4 aColor;

out vec4 vColor;

// Same unit triangle as triangle_instanced.wgsl
const vec2 corners[3] = vec2[3](vec2(0.0, 0.5), vec2(-0.5, -0.5), vec2(0.5, -0.5));

void main() {
    gl_Position = vec4(corners[gl_VertexID] * aScale + aPos, 0.0, 1.0);
    vColor = aColor;
}

//Fragment shader
#version 300 es
precision mediump float;

in vec4 vColor;
out vec4 fragColor;

void main() {
    fragColor = vColor;
}
