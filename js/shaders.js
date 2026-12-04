"use strict";

const PARTICLE_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec4 a_color;
layout(location = 2) in float a_size;
layout(location = 3) in float a_ageRatio;

uniform mat4 u_view;
uniform mat4 u_projection;
uniform float u_pixelRatio;

out vec4 v_color;
out float v_ageRatio;

void main() {
    vec4 viewPosition = u_view * vec4(a_position, 1.0);
    gl_Position = u_projection * viewPosition;
    float perspectiveScale = 15.0 / max(2.0, -viewPosition.z);
    gl_PointSize = clamp(a_size * perspectiveScale * u_pixelRatio, 1.0, 64.0);
    v_color = a_color;
    v_ageRatio = a_ageRatio;
}`;

const PARTICLE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_sprite;
in vec4 v_color;
in float v_ageRatio;
out vec4 outColor;

void main() {
    float sprite = texture(u_sprite, gl_PointCoord).r;
    if (sprite < 0.025) discard;
    float lifeFade = smoothstep(1.0, 0.68, v_ageRatio) * smoothstep(0.0, 0.06, v_ageRatio);
    float alpha = sprite * v_color.a * lifeFade;
    vec3 hotColor = mix(vec3(1.0), v_color.rgb, 0.48);
    vec3 coolColor = v_color.rgb * vec3(0.56, 0.74, 1.16);
    vec3 lifeColor = mix(hotColor, coolColor, smoothstep(0.0, 0.92, v_ageRatio));
    vec3 glowColor = lifeColor * (0.85 + sprite * 0.55);
    outColor = vec4(glowColor, alpha);
}`;

const WORLD_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 a_position;
uniform mat4 u_viewProjection;
out vec2 v_worldXZ;

void main() {
    gl_Position = u_viewProjection * vec4(a_position, 1.0);
    v_worldXZ = a_position.xz;
}`;

const WORLD_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec4 u_color;
uniform float u_fadeDistance;
in vec2 v_worldXZ;
out vec4 outColor;

void main() {
    float distanceFromCenter = length(v_worldXZ);
    float fade = 1.0 - smoothstep(u_fadeDistance * 0.45, u_fadeDistance, distanceFromCenter);
    outColor = vec4(u_color.rgb, u_color.a * fade);
}`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`着色器编译失败：${message}`);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`着色器链接失败：${message}`);
  }
  return program;
}

function createGlowTexture(gl) {
  const size = 64;
  const data = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5) / size * 2 - 1;
      const ny = (y + 0.5) / size * 2 - 1;
      const radius = Math.sqrt(nx * nx + ny * ny);
      const core = Math.max(0, 1 - radius);
      const glow = Math.pow(core, 2.2);
      data[y * size + x] = Math.round(glow * 255);
    }
  }

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}
