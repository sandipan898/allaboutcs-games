// Draws every surface texture on the GPU at load time, so none are downloaded.
// Two texture arrays share the layer ids in level.js: colour with height in alpha,
// and relief (normal x, normal y, roughness, occlusion).
import * as THREE from 'three';

export const LAYERS = 9;
export const PAINT = 8; // painted metal, for props and machines
// How many metres one repeat of each layer covers.
export const TILE = [3, 2, 1.6, 4, 1, 5, 1.2, 1.5, 1];

const FRAG = /* glsl */ `
precision highp float;
uniform bool uRelief;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Value noise that repeats every "per" units.
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
}
float fbm(vec2 uv, vec2 per) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { s += a * vn(uv * per + float(i) * 17.0, per); per *= 2.0; a *= 0.5; }
  return s;
}
// Distance to the nearest line of a grid with "n" cells, in cells.
vec2 grid(vec2 uv, vec2 n) { vec2 g = fract(uv * n); return min(g, 1.0 - g); }
float ridge(vec2 uv, vec2 per) { return 1.0 - abs(2.0 * fbm(uv, per) - 1.0); }

struct Surf { vec3 col; float h; float rough; };

Surf surf(vec2 uv) {
  Surf s;
  float big = fbm(uv, vec2(3.0));
  float fine = fbm(uv + 0.37, vec2(24.0));
  float grit = vn(uv * 256.0, vec2(256.0));
#if LAYER == 0
    // Concrete cast against boards, with tie holes, drips and hairline cracks.
    vec2 b = vec2(uv.x * 2.0, uv.y * 10.0);
    float board = hash(vec2(3.0, mod(floor(b.y), 10.0)));
    float seam = smoothstep(0.0, 0.05, min(fract(b.y), 1.0 - fract(b.y)));
    float grain = fbm(vec2(uv.x + board * 0.7, uv.y), vec2(4.0, 90.0));
    vec2 t = abs(fract(uv * vec2(2.0, 2.0)) - 0.5) / 2.0;
    float hole = smoothstep(0.012, 0.02, length(t));
    float crack = smoothstep(0.965, 0.995, ridge(uv + 0.11, vec2(4.0))) * smoothstep(0.45, 0.6, big);
    float drip = fbm(vec2(uv.x, uv.y * 0.5), vec2(26.0, 2.0));
    s.h = 0.55 + board * 0.12 + grain * 0.12 + fine * 0.12;
    s.h = mix(0.32, s.h, seam) * mix(0.25, 1.0, hole) - crack * 0.25;
    s.col = vec3(0.43, 0.425, 0.40) * (0.78 + 0.3 * board * 0.5 + 0.35 * fine) * (0.72 + 0.5 * big);
    s.col *= mix(1.0, 0.68, smoothstep(0.52, 0.72, drip));
    s.col *= mix(0.62, 1.0, seam) * mix(0.35, 1.0, hole) * (1.0 - crack * 0.6);
    s.rough = 0.86 - 0.22 * smoothstep(0.55, 0.75, drip) + 0.08 * grit;
#elif LAYER == 1
    // Riveted steel plates with rust creeping in from the edges.
    vec2 n = vec2(2.0, 2.0);
    vec2 e = grid(uv + vec2(floor(mod(uv.y * 2.0, 2.0)) * 0.25, 0.0), n);
    float edge = min(e.x, e.y);
    vec2 rv = fract((uv + vec2(floor(mod(uv.y * 2.0, 2.0)) * 0.25, 0.0)) * n * 6.0) - 0.5;
    float band = step(edge, 0.085);
    float rivet = smoothstep(0.3, 0.16, length(rv)) * band;
    float id = hash(floor((uv + vec2(floor(mod(uv.y * 2.0, 2.0)) * 0.25, 0.0)) * n));
    float rust = smoothstep(0.58, 0.76, fbm(uv + 0.2, vec2(7.0)) + 0.07 * smoothstep(0.05, 0.0, edge));
    // Rust runs down from the rivets.
    rust = max(rust, 0.7 * smoothstep(0.6, 0.8, fbm(vec2(uv.x, uv.y * 0.12 + 0.4), vec2(40.0, 2.0))) * smoothstep(0.45, 0.6, big));
    float gap = smoothstep(0.0, 0.014, edge);
    s.h = (0.6 + rivet * 0.3 + big * 0.06 - rust * 0.08 + fine * 0.05) * mix(0.25, 1.0, gap);
    s.col = mix(vec3(0.33, 0.36, 0.35) * (0.8 + id * 0.3), vec3(0.42, 0.19, 0.085) * (0.5 + fine), rust);
    s.col *= (0.72 + 0.5 * fine) * mix(0.25, 1.0, gap);
    s.rough = mix(0.42 + 0.2 * fine, 0.92, rust);
#elif LAYER == 2
    // Glazed tiles, some cracked, some dirty.
    vec2 n = vec2(8.0);
    vec2 id = mod(floor(uv * n), n);
    vec2 e = grid(uv, n);
    float edge = min(e.x, e.y);
    float grout = smoothstep(0.03, 0.06, edge);
    float r = hash(id + 4.0);
    float broken = step(0.95, r);
    float dirt = smoothstep(0.45, 0.8, fbm(uv, vec2(5.0)));
    float crack = step(0.86, r) * smoothstep(0.96, 0.99, ridge(uv, vec2(12.0)));
    s.h = mix(0.35, 0.75 + (hash(id) - 0.5) * 0.05 + 0.04 * smoothstep(0.06, 0.14, edge), grout) - broken * grout * (0.3 + 0.2 * fine) - crack * 0.1;
    s.col = mix(vec3(0.62, 0.68, 0.63), vec3(0.50, 0.58, 0.53), hash(id + 9.0));
    s.col = mix(s.col, vec3(0.34, 0.33, 0.29) * (0.6 + fine), max(broken, dirt * 0.55));
    s.col *= mix(0.42, 1.0, grout) * (1.0 - crack * 0.6);
    s.rough = mix(0.9, mix(0.16 + dirt * 0.4, 0.9, broken), grout);
#elif LAYER == 3
    // Poured floor: worn slabs, damp patches, oil.
    vec2 e = grid(uv, vec2(2.0));
    float joint = smoothstep(0.004, 0.012, min(e.x, e.y));
    float damp = smoothstep(0.5, 0.62, fbm(uv + 0.6, vec2(3.0)));
    float wear = fbm(uv, vec2(9.0));
    float crack = smoothstep(0.972, 0.996, ridge(uv + 0.31, vec2(3.0)));
    s.h = mix(0.3, 0.6 + 0.1 * wear + 0.1 * fine, joint) - crack * 0.2;
    s.h = mix(s.h, 0.62, damp * 0.7);
    s.col = vec3(0.36, 0.35, 0.33) * (0.65 + 0.7 * wear) * mix(1.0, 0.55, damp) * mix(0.4, 1.0, joint) * (1.0 - crack * 0.5);
    s.rough = mix(0.8 + 0.1 * grit, 0.12, damp);
#elif LAYER == 4
    // Chequer plate.
    vec2 p = uv * 10.0;
    vec2 c = floor(p);
    vec2 f = fract(p) - 0.5;
    float flip = mod(c.x + c.y, 2.0);
    f = flip > 0.5 ? vec2(f.x + f.y, f.y - f.x) : vec2(f.x - f.y, f.y + f.x);
    float lug = smoothstep(0.56, 0.44, abs(f.x) * 1.0 + abs(f.y) * 3.4);
    float rust = smoothstep(0.5, 0.75, fbm(uv, vec2(5.0)));
    s.h = 0.4 + 0.4 * lug + 0.05 * fine;
    s.col = mix(vec3(0.30, 0.31, 0.32), vec3(0.34, 0.18, 0.10), rust * 0.75) * (0.55 + 0.4 * lug + 0.4 * fine);
    s.rough = mix(0.36, 0.8, rust) - 0.1 * lug;
#elif LAYER == 5
    // Blasted rock.
    float a = ridge(uv, vec2(3.0));
    float b = ridge(uv + 0.5, vec2(8.0));
    float c = vn(uv * vec2(4.0, 14.0) + big * 3.0, vec2(4.0, 14.0));
    s.h = 0.1 + 0.42 * a + 0.22 * b + 0.18 * c + 0.12 * fine;
    s.col = mix(vec3(0.20, 0.205, 0.215), vec3(0.42, 0.40, 0.37), smoothstep(0.35, 0.95, s.h)) * (0.7 + 0.5 * fine);
    s.rough = 0.95 - 0.3 * smoothstep(0.55, 0.7, big);
#elif LAYER == 6
    // Planks.
    float n = 6.0;
    float id = hash(vec2(floor(uv.y * n), 7.0));
    float seam = smoothstep(0.0, 0.07, grid(uv, vec2(1.0, n)).y);
    float grain = fbm(vec2(uv.x + id, uv.y), vec2(3.0, 60.0));
    float ring = 0.5 + 0.5 * sin((uv.y * 60.0 + grain * 16.0));
    s.h = mix(0.2, 0.6 + 0.15 * grain + 0.06 * ring, seam);
    s.col = mix(vec3(0.33, 0.215, 0.115), vec3(0.50, 0.36, 0.21), grain * 0.7 + 0.25 * ring) * (0.75 + 0.4 * id) * mix(0.25, 1.0, seam);
    s.rough = 0.82;
#elif LAYER == 7
    // Hazard stripes, scuffed.
    float st = step(0.5, fract((uv.x + uv.y) * 4.0));
    float worn = smoothstep(0.5, 0.66, fbm(uv, vec2(10.0)));
    s.h = 0.6 - worn * 0.08 + fine * 0.05;
    s.col = mix(mix(vec3(0.05), vec3(0.72, 0.50, 0.06), st), vec3(0.28, 0.28, 0.28), worn) * (0.7 + 0.5 * fine);
    s.rough = 0.5 + 0.3 * worn;
#else
    // Painted metal, neutral grey: vertex colours tint it.
    float chip = smoothstep(0.70, 0.76, fbm(uv + 0.7, vec2(9.0)));
    float scratch = smoothstep(0.93, 1.0, vn(vec2(uv.x * 160.0 + uv.y * 24.0, uv.y * 6.0), vec2(160.0, 6.0)));
    s.h = 0.6 + 0.05 * fine - chip * 0.1 - scratch * 0.03;
    s.col = vec3(0.86) * (0.78 + 0.34 * big + 0.12 * fine) * (1.0 - 0.4 * chip) + scratch * 0.07;
    s.rough = 0.5 + 0.25 * fine + 0.2 * chip;
#endif
  return s;
}

void main() {
  Surf s = surf(vUv);
  if (!uRelief) { gl_FragColor = vec4(sqrt(clamp(s.col, 0.0, 1.0)), clamp(s.h, 0.0, 1.0)); return; }
  // Height in 16 bits, for the relief pass below.
  float h = clamp(s.h * 0.5, 0.0, 0.9999) * 255.0;
  gl_FragColor = vec4(floor(h) / 255.0, fract(h), clamp(s.rough, 0.0, 1.0), 1.0);
}`;

const RELIEF = /* glsl */ `
uniform sampler2D uPack;
uniform float uSize;
uniform float uDepth;
float height(ivec2 p) {
  int n = int(uSize);
  vec2 q = texelFetch(uPack, (p + n) % n, 0).rg;
  return (q.x * 255.0 + q.y) / 255.0 * 2.0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float dx = height(p + ivec2(1, 0)) - height(p - ivec2(1, 0));
  float dy = height(p + ivec2(0, 1)) - height(p - ivec2(0, 1));
  float k = uSize / 512.0 * uDepth;
  vec3 n = normalize(vec3(-dx * k, -dy * k, 1.0));
  gl_FragColor = vec4(n.xy * 0.5 + 0.5, texelFetch(uPack, p, 0).b, clamp(0.45 + height(p), 0.0, 1.0));
}`;

// Seamless noise for stains, puddles and mist: two sizes of cloud, then the slope
// of a fine grain in x and y.
const NOISE = FRAG.slice(FRAG.indexOf('float hash'), FRAG.indexOf('// Distance to')) + /* glsl */ `
void main() {
  float e = 1.0 / 256.0;
  float g = fbm(vUv + 0.37, vec2(32.0));
  vec2 slope = vec2(fbm(vUv + vec2(e, 0.0) + 0.37, vec2(32.0)), fbm(vUv + vec2(0.0, e) + 0.37, vec2(32.0))) - g;
  gl_FragColor = vec4(smoothstep(0.2, 0.8, fbm(vUv, vec2(5.0))), smoothstep(0.2, 0.8, fbm(vUv + 0.71, vec2(17.0))), clamp(0.5 - slope * 3.0, 0.0, 1.0));
}`;

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function fullscreen(material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

export const flatCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// One small program for each surface. A single program for all of them took
// Windows about ten seconds to compile. Kept, so changing quality is quick.
export function createSurfaces(renderer) {
  const flat = { vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false };
  const uRelief = { value: false };
  const layers = Array.from({ length: LAYERS }, (_, i) => new THREE.ShaderMaterial({ ...flat, fragmentShader: FRAG, defines: { LAYER: i }, uniforms: { uRelief } }));
  const relief = new THREE.ShaderMaterial({ ...flat, fragmentShader: RELIEF, uniforms: { uPack: { value: null }, uSize: { value: 1 }, uDepth: { value: 5 } } });
  const noise = new THREE.ShaderMaterial({ ...flat, fragmentShader: `precision highp float; varying vec2 vUv;\n${NOISE}` });
  const quad = fullscreen(layers[0]);
  const scene = new THREE.Scene();
  for (const m of [...layers, relief, noise]) scene.add(new THREE.Mesh(quad.geometry, m));
  const make = (size) => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, LAYERS, { depthBuffer: false, generateMipmaps: true });
    const t = rt.texture;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(size > 512 ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
    return rt;
  };
  const pass = (material, target, layer) => {
    quad.material = material;
    renderer.setRenderTarget(target, layer);
    renderer.render(quad, flatCamera);
  };
  return {
    scene,
    noise() {
      const rt = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      pass(noise, rt, 0);
      renderer.setRenderTarget(null);
      return rt.texture;
    },
    draw(size, withRelief) {
      const color = make(size);
      const bumps = withRelief ? make(size) : null;
      const pack = withRelief ? new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
      for (let i = 0; i < LAYERS; i++) {
        // Building mipmaps after every layer would redo the same work nine times.
        color.texture.generateMipmaps = i === LAYERS - 1;
        uRelief.value = false;
        pass(layers[i], color, i);
        if (!withRelief) continue;
        bumps.texture.generateMipmaps = i === LAYERS - 1;
        uRelief.value = true;
        pass(layers[i], pack, 0);
        relief.uniforms.uPack.value = pack.texture;
        relief.uniforms.uSize.value = size;
        relief.uniforms.uDepth.value = i === 5 ? 9 : i === 8 ? 3 : 5;
        pass(relief, bumps, i);
      }
      renderer.setRenderTarget(null);
      pack?.dispose();
      return { color: color.texture, relief: bumps?.texture || null, dispose() { color.dispose(); bumps?.dispose(); } };
    },
  };
}

// Compiles everything in a scene side by side, without freezing the page.
export async function compileAll(renderer, scene, camera, target, step = () => {}) {
  renderer.setRenderTarget(target);
  const waiting = new Set();
  for (const m of renderer.compile(scene, camera)) for (const p of renderer.properties.get(m).programs?.values() || []) waiting.add(p);
  renderer.setRenderTarget(null);
  const total = waiting.size;
  while (waiting.size) {
    for (const p of waiting) if (p.isReady()) waiting.delete(p);
    step(1 - waiting.size / Math.max(1, total));
    if (waiting.size) await new Promise((r) => { setTimeout(r, 16); });
  }
}

// The downloaded lightmap is three grey pictures on top of each other. Fold them
// into one texture on the GPU: reading pixels back in JavaScript is blocked or
// altered by some privacy browsers.
export function foldLightmap(renderer, image, width, height) {
  const src = new THREE.Texture(image);
  src.colorSpace = THREE.NoColorSpace;
  src.generateMipmaps = false;
  src.minFilter = src.magFilter = THREE.NearestFilter;
  src.flipY = false;
  src.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uMap: { value: src } },
    vertexShader: VERT,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv;
      void main() {
        vec2 p = vec2(vUv.x, vUv.y / 3.0);
        gl_FragColor = vec4(texture2D(uMap, p).r, texture2D(uMap, p + vec2(0.0, 1.0 / 3.0)).r, texture2D(uMap, p + vec2(0.0, 2.0 / 3.0)).r, 1.0);
      }`,
  });
  const quad = fullscreen(material);
  renderer.setRenderTarget(rt);
  renderer.render(quad, flatCamera);
  renderer.setRenderTarget(null);
  src.dispose();
  material.dispose();
  quad.geometry.dispose();
  return rt.texture;
}
