/** GLSL shader programs for the interactive GPU particle field on the public intro page. */

const SDF = /* glsl */ `
vec3 qrot(vec3 v, vec4 q) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

float sdfShape(vec3 p) {
  p.z = sqrt(p.z * p.z + 0.0215) - sqrt(0.012);
  p = qrot(p, vec4(0.5, 0.5, 0.5, 0.5));
  if (length(p) > 0.8) return length(p) - 0.7;
  vec3 q = p;
  q.x += sin(p.y * 2.2) * 0.12;
  q.z += sin(p.y * 5.0) * 0.06;
  vec2 t = vec2(length(q.xz) - 0.38, q.y);
  float d = length(t) - 0.15;
  d += sin(atan(q.z, q.x) * 3.0 + q.y * 6.0) * 0.025;
  return d;
}

vec3 sdfNormal(vec3 p) {
  float e = 0.001;
  return vec3(
    sdfShape(p + vec3(e, 0.0, 0.0)) - sdfShape(p - vec3(e, 0.0, 0.0)),
    sdfShape(p + vec3(0.0, e, 0.0)) - sdfShape(p - vec3(0.0, e, 0.0)),
    sdfShape(p + vec3(0.0, 0.0, e)) - sdfShape(p - vec3(0.0, 0.0, e))
  );
}

vec3 wave(vec3 p) {
  return vec3(
    sin(p.y + sin(p.z + sin(p.x))),
    sin(p.z + sin(p.x + sin(p.y))),
    sin(p.x + sin(p.y + sin(p.z)))
  );
}

vec3 curlNoise(vec3 p) {
  float e = 0.08;
  vec3 dx = wave(p + vec3(e, 0.0, 0.0)) - wave(p - vec3(e, 0.0, 0.0));
  vec3 dy = wave(p + vec3(0.0, e, 0.0)) - wave(p - vec3(0.0, e, 0.0));
  vec3 dz = wave(p + vec3(0.0, 0.0, e)) - wave(p - vec3(0.0, 0.0, e));
  return normalize(vec3(dz.y - dy.z, dx.z - dz.x, dy.x - dx.y) + 1e-4);
}
`

export const POS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPos;
uniform sampler2D uOrigin;
uniform sampler2D uVel;
uniform sampler2D uDye;
uniform float uTime;
uniform float uHZ;
uniform float uForm;
uniform mat4 uModel;
uniform mat4 uVP;
uniform mat3 uCamWorld;
uniform mat3 uModelInv;
varying vec2 vUv;
${SDF}
void main() {
  vec3 pos = texture2D(uPos, vUv).xyz;
  vec3 origin = texture2D(uOrigin, vUv).xyz;
  if (length(pos) > 0.7) pos *= 0.5;
  pos += curlNoise(pos * 0.1 + uTime * 0.05) * 0.0016 * uHZ;
  vec3 gradient = sdfNormal(pos);
  float sdf = sdfShape(pos);
  vec3 npos = normalize(pos + 1e-5);
  vec3 ngrad = normalize(gradient + 1e-5);
  pos += cross(npos, ngrad) * 0.0035;
  pos += -ngrad * sdf * 0.018 * uForm;
  pos += (origin - pos) * 0.00025 * uHZ;

  vec4 clip = uVP * uModel * vec4(pos, 1.0);
  vec2 screenUV = clip.xy / max(clip.w, 1e-4) * 0.5 + 0.5;
  float onScreen = step(0.0, clip.w) * step(0.0, screenUV.x) * step(screenUV.x, 1.0) * step(0.0, screenUV.y) * step(screenUV.y, 1.0);
  vec2 flow2 = texture2D(uVel, screenUV).xy;
  float dye = texture2D(uDye, screenUV).r;
  vec3 flowLocal = uModelInv * (uCamWorld * vec3(flow2, 0.0));
  pos += flowLocal * 0.00042 * dye * onScreen;
  gl_FragColor = vec4(pos, 1.0);
}
`

export const FLUID_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uState;
uniform vec2 uCurr;
uniform vec2 uPrev;
uniform vec2 uDir;
uniform float uRadius;
uniform float uAspect;
uniform float uActive;
uniform float uDissipate;
uniform float uDye;
varying vec2 vUv;

float lineDist(vec2 uv) {
  vec2 aspect = vec2(uAspect, 1.0);
  vec2 p = uv * aspect;
  vec2 a = uPrev * aspect;
  vec2 b = uCurr * aspect;
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec4 state = texture2D(uState, vUv);
  vec2 vel = state.xy * uDissipate;
  float splat = 0.0;
  if (uActive > 0.5) {
    float d = lineDist(vUv);
    splat = exp(-pow(d / max(uRadius, 1e-4), 2.0));
  }
  if (uDye > 0.5) {
    gl_FragColor = vec4(min(1.0, state.r * uDissipate + splat), 0.0, 0.0, 1.0);
  } else {
    vec2 next = vel + uDir * splat;
    float mag = length(next);
    if (mag > 90.0) next *= 90.0 / mag;
    gl_FragColor = vec4(next, 0.0, 1.0);
  }
}
`

export const POINT_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 aRandom;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform sampler2D uPos;
uniform float uDPR;
varying vec4 vRandom;
varying float vScale;
void main() {
  vec3 pos = texture2D(uPos, position.xy).xyz;
  pos *= mix(1.0, 1.5, pow(aRandom.y, 150.0));
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(0.001, -mv.z);
  float scale = mix(0.7, 1.15, aRandom.z);
  gl_PointSize = 0.11 * uDPR * scale * (640.0 / dist);
  gl_Position = projectionMatrix * mv;
  vRandom = aRandom;
  vScale = scale;
}
`

export const POINT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMatcap;
uniform float uTime;
uniform float uNight;
varying vec4 vRandom;
varying float vScale;
void main() {
  if (vScale < 0.05) discard;
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  if (dot(pc, pc) > 1.0) discard;
  float ang = sin(uTime + vRandom.z * 20.0) * 0.5;
  float s = sin(ang);
  float c = cos(ang);
  vec2 rot = vec2(c * pc.x - s * pc.y, s * pc.x + c * pc.y) * 0.5 + 0.5;
  vec3 mat = texture2D(uMatcap, rot).rgb;
  vec3 pearl = mix(vec3(1.0, 1.0, 1.0), vec3(0.702, 0.533, 1.0), vRandom.x);
  vec3 blush = mix(vec3(1.0, 0.431, 0.706), vec3(0.486, 0.302, 1.0), vRandom.y);
  vec3 nightBase = mix(pearl, blush, 0.35 + vRandom.z * 0.65);
  float nightSpark = 0.96 + (0.08 + sin(uTime * 4.0 + vRandom.y * 20.0)) * pow(vRandom.z, 10.0);
  vec3 nightShaded = mix(nightBase, nightBase * mat, 0.55) * nightSpark;
  vec3 sand = mix(vec3(0.72, 0.48, 0.36), vec3(0.49, 0.22, 0.13), vRandom.x);
  vec3 moss = vec3(0.22, 0.34, 0.28);
  vec3 dayBase = mix(sand, moss, pow(vRandom.z, 14.0));
  float daySpark = 0.9 + (0.12 + sin(uTime * 4.0 + vRandom.y * 20.0)) * pow(vRandom.z, 10.0);
  vec3 dayShaded = mix(dayBase, dayBase * mat * 1.25, 0.65) * daySpark;
  vec3 shaded = mix(dayShaded, nightShaded, uNight);
  float alpha = 0.9 * smoothstep(1.0, 0.15, length(pc));
  gl_FragColor = vec4(shaded, alpha);
}
`

export const PASS_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`
