import { vec2, vec4 } from "gl-matrix";

// Plain draw data. Backends read position/scale/color each frame and own all GPU resources.
export class Renderable {
  private _position: vec2;
  private _scale: vec2;
  private _color: vec4;

  constructor(pos: vec2, size: vec2, color: vec4) {
    this._position = pos;
    this._scale = size;
    this._color = color;
  }

  get position() {
    return this._position;
  }

  get scale() {
    return this._scale;
  }

  get color() {
    return this._color;
  }

  changeColor(color: vec4) {
    this._color = color;
  }

  translate(pos: vec2) {
    this._position = pos;
  }

  setScale(s: vec2) {
    this._scale = s;
  }
}
