// WebGL1 variant: no gl_VertexID, so the corner comes in as an attribute
attribute vec2 aCorner;
attribute vec2 aPos;
attribute vec2 aScale;
attribute vec4 aColor;

varying lowp vec4 vColor;

void main() {
    gl_Position = vec4(aCorner * aScale + aPos, 0.0, 1.0);
    vColor = aColor;
}

//Fragment shader
varying lowp vec4 vColor;

void main() {
    gl_FragColor = vColor;
}
