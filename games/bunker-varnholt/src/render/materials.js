// One shader lights everything in the bunker. Walls read the lightmap directly;
// props, machines and the weapon in hand read the same light from a grid of probes.
// On top come the flashlight (with shadows), two moving point lights for muzzle
// flashes and explosions, and highlights from the nearest ceiling lamps.
//
// Surfaces are physically based: GGX highlights, roughness and occlusion maps,
// and a clear coat over paint and varnish. The better quality levels also reflect
// a live HDR picture of the room, and wet floors mirror what stands on them.
import * as THREE from 'three';
import { OX, ON, ROOMS } from '../sim/level.js';

export const GROUPS = 3;
const COUNT = ROOMS.length;

const VERT = /* glsl */ `
#include <common>
#include <color_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
attribute vec2 aUv;
attribute vec4 aMat;
varying vec2 vTex;
flat varying vec4 vMat;
flat varying float vRoom;
varying vec3 vView;
varying vec3 vN;
varying vec3 vW;
uniform vec3 uLamp[${COUNT * GROUPS}];
uniform vec3 uScale;
uniform sampler2D uRoomMap;
#ifdef WORLD
  attribute vec2 aLight;
  attribute vec3 aInfo;
  varying vec2 vLight;
  flat varying vec3 vMains;
  flat varying vec3 vEmerg;
  flat varying vec3 vAlarm;
  varying vec2 vWall;
#else
  uniform sampler2D uLightmap;
  uniform vec4 uProbe;
  varying vec3 vAmb;
  varying vec3 vDir;
  flat varying vec3 vOwn;
  vec3 lampSum(vec3 q, int r) {
    q = q * q * uScale;
    return q.x * uLamp[r] + q.y * uLamp[r + ${COUNT}] + q.z * uLamp[r + ${COUNT * 2}];
  }
  vec3 probe(vec2 p, int r) { return lampSum(textureLod(uLightmap, (uProbe.xy + p) * uProbe.zw, 0.0).rgb, r); }
#endif

void main() {
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  vec4 worldPosition = wp;
  #include <shadowmap_vertex>
  vTex = aUv;
  vMat = aMat;
  vView = mvPosition.xyz;
  vW = wp.xyz;
  vN = normalize(transformedNormal);
  #ifdef WORLD
    int r = int(aInfo.x + 0.5);
    vLight = aLight;
    vMains = uLamp[r] * uScale.x;
    vEmerg = uLamp[r + ${COUNT}] * uScale.y;
    vAlarm = uLamp[r + ${COUNT * 2}] * uScale.z;
    vWall = aInfo.yz;
  #else
    vec2 cell = vec2(wp.x - ${OX}.0, -wp.z - ${ON}.0);
    int r = int(texelFetch(uRoomMap, ivec2(clamp(cell, vec2(0.0), vec2(59.0, 169.0))), 0).r * 255.0 + 0.5);
    vAmb = probe(cell, r);
    float ex = dot(probe(cell + vec2(0.9, 0.0), r) - probe(cell - vec2(0.9, 0.0), r), vec3(1.0));
    float ez = dot(probe(cell - vec2(0.0, 0.9), r) - probe(cell + vec2(0.0, 0.9), r), vec3(1.0));
    vDir = normalize(vec3(ex, 0.35 * dot(vAmb, vec3(1.0)) + 0.02, ez));
    vDir = (viewMatrix * vec4(vDir, 0.0)).xyz;
    int g = int(aMat.w) - 2;
    vOwn = g >= 0 ? uLamp[r + g * ${COUNT}] * 7.0 : vec3(0.0);
  #endif
  vRoom = float(r);
  #ifdef VIEWMODEL
    // Squeeze the weapon into the nearest slice of depth so it never pokes into walls.
    gl_Position.z = gl_Position.z * 0.08 - gl_Position.w * 0.92;
  #endif
}`;

const FRAG = /* glsl */ `
precision highp sampler2DArray;
#include <common>
#include <packing>
#include <color_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec2 vTex;
flat varying vec4 vMat;
flat varying float vRoom;
varying vec3 vView;
varying vec3 vN;
varying vec3 vW;
uniform sampler2DArray uSurf;
uniform vec4 uFog;
uniform float uTime;
#ifdef RELIEF
  uniform sampler2DArray uRelief;
  uniform sampler2D uNoise;
#endif
#ifdef ENV
  uniform samplerCube uEnv;
  uniform vec3 uEnvPos;
  uniform vec3 uBoxMin;
  uniform vec3 uBoxMax;
  uniform float uEnvLod;
  // The picture was taken from one point. Following the ray to the walls of the
  // room first puts reflections where the real things are.
  vec3 envAt(vec3 r, float rough) {
    if (any(lessThan(vW, uBoxMin)) || any(greaterThan(vW, uBoxMax))) return textureLod(uEnv, r, rough * uEnvLod).rgb;
    vec3 far = max((uBoxMax - vW) / r, (uBoxMin - vW) / r);
    float t = max(0.0, min(min(far.x, far.y), far.z));
    return textureLod(uEnv, vW + r * t - uEnvPos, rough * uEnvLod).rgb;
  }
  vec3 envShine(vec3 f0, float rough, float nv) {
    vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
    return f0 * ab.x + ab.y;
  }
#endif
#ifdef MIRROR
  uniform sampler2D uMirror;
  uniform mat4 uMirrorMat;
  uniform vec2 uMirrorAt; // height of the mirrored floor, and how much of it shows
#endif
#ifdef LAMPS
  uniform vec4 uNear[LAMPS];
  uniform vec3 uNearCol[LAMPS];
#endif
#ifdef WORLD
  uniform sampler2D uLightmap;
  uniform vec3 uPaint[${COUNT}];
  varying vec2 vLight;
  flat varying vec3 vMains;
  flat varying vec3 vEmerg;
  flat varying vec3 vAlarm;
  varying vec2 vWall;
#else
  varying vec3 vAmb;
  varying vec3 vDir;
  flat varying vec3 vOwn;
#endif
#ifdef RIM
  uniform vec3 uRim;
#endif

vec3 gDiff, gSpec, gCoat;
float gCoatK, gCoatA;
#ifdef RELIEF
  float ggx(vec3 N, vec3 V, vec3 L, float a, out float vh) {
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0), nl = max(dot(N, L), 0.0), nv = abs(dot(N, V)) + 1e-4;
    vh = max(dot(V, H), 0.0);
    float a2 = a * a;
    float d = nh * nh * (a2 - 1.0) + 1.0;
    // Diffuse light here is not divided by pi, so neither is the highlight.
    return min(a2 / (d * d) * 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-4), 400.0) * nl;
  }
#endif
void lit(vec3 L, vec3 color, vec3 N, vec3 Ng, vec3 V, float a, vec3 f0) {
  gDiff += color * max(dot(N, L), 0.0);
  #ifdef RELIEF
    float vh;
    float k = ggx(N, V, L, a, vh);
    gSpec += color * k * (f0 + (1.0 - f0) * pow(1.0 - vh, 5.0));
    if (gCoatK > 0.0) { k = ggx(Ng, V, L, gCoatA, vh); gCoat += color * k * (0.04 + 0.96 * pow(1.0 - vh, 5.0)); }
  #endif
}

void main() {
  vec3 N = normalize(vN);
  vec3 Ng = N;
  vec3 V = normalize(-vView);
  float dist = length(vView);
  float layer = vMat.x;
  vec4 surf = texture(uSurf, vec3(vTex, layer));
  vec3 albedo = surf.rgb * surf.rgb;
  float rough = vMat.y;
  // The builder packs the clear coat above the metalness.
  float coat = floor(vMat.z * 0.5) * 0.125;
  float metal = vMat.z - coat * 16.0;
  float ao = 1.0;
  float wet = 0.0;
  #ifdef RELIEF
    vec4 rel = texture(uRelief, vec3(vTex, layer));
    vec2 nt = (rel.xy * 2.0 - 1.0) * (1.0 - smoothstep(14.0, 34.0, dist));
    vec3 dp1 = dFdx(vView), dp2 = dFdy(vView);
    vec2 du1 = dFdx(vTex), du2 = dFdy(vTex);
    vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x;
    vec3 B = dp2p * du1.y + dp1p * du2.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    N = normalize(T * inv * nt.x + B * inv * nt.y + Ng * sqrt(max(0.05, 1.0 - dot(nt, nt))));
    rough = clamp(rel.z * vMat.y, 0.06, 1.0);
    ao = rel.w;
    // Chips and rust have no varnish left on them.
    coat *= smoothstep(0.86, 0.66, rel.z);
    // Fine grain up close, where one repeat of the texture is not enough.
    float near = 1.0 - smoothstep(0.6, 3.5, dist);
    if (near > 0.0) {
      vec4 grain = texture(uNoise, vTex * 5.0);
      N = normalize(N + (T * (grain.b - 0.5) + B * (grain.a - 0.5)) * inv * near * 0.55 * rough);
      albedo *= 1.0 + (grain.g - 0.5) * 0.5 * near * rough;
    }
  #endif
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR)
    albedo *= vColor.rgb;
  #endif

  #ifdef WORLD
    // Two-tone paint on the lower walls, scuffed along the edge, and dirt at the skirting.
    if (vWall.y < 0.5 && (layer < 0.5 || (layer > 1.5 && layer < 2.5))) {
      float chips = smoothstep(0.50, 0.42, surf.a + 0.12 * sin(vTex.x * 9.0) * sin(vTex.x * 23.0 + vTex.y * 31.0));
      float edge = 1.22;
      float band = 1.0 - smoothstep(edge, edge + 0.01, vWall.x);
      float line = smoothstep(edge - 0.07, edge - 0.06, vWall.x) * band;
      vec3 paint = uPaint[int(vRoom + 0.5)];
      float lum = dot(albedo, vec3(0.333)) * 4.5;
      albedo = mix(albedo, mix(paint, paint * 0.25, line) * lum, band * (1.0 - chips) * 0.92);
    }
    if (vWall.y < 0.5) albedo *= mix(0.5, 1.0, smoothstep(0.0, 0.5, vWall.x));
    #ifdef RELIEF
      // Stains far larger than the texture hide its repeats.
      vec2 flat2 = vWall.y > 0.5 ? vW.xz : vec2(vW.x + vW.z, vW.y * 0.6);
      vec4 stain = texture(uNoise, flat2 * 0.047);
      vec4 stain2 = texture(uNoise, flat2 * 0.19 + 0.37);
      albedo *= 0.72 + 0.56 * (stain.r * 0.65 + stain2.r * 0.35);
      if (vWall.y > 0.5 && vWall.y < 1.5 && layer > 1.5 && layer < 3.5) {
        // Standing water gathers in the low places.
        float low = stain.r * 0.6 + stain2.r * 0.4 + (0.5 - surf.a) * 0.12;
        wet = smoothstep(0.50, 0.575, low);
        if (layer < 2.5) wet *= 0.55;
        albedo *= mix(1.0, 0.45, wet);
        rough = mix(rough, 0.05, wet);
        ao = mix(ao, 1.0, wet);
        vec2 ripple = texture(uNoise, vW.xz * 0.35 + vec2(uTime * 0.012, uTime * -0.009)).ba - 0.5;
        N = normalize(mix(N, Ng + (T * ripple.x + B * ripple.y) * inv * 0.02, wet * 0.92));
      }
    #endif
    vec3 q = texture(uLightmap, vLight).rgb;
    q *= q;
    vec3 light = q.x * vMains + q.y * vEmerg + q.z * vAlarm;
  #else
    vec3 light = vAmb * (0.55 + 0.75 * max(0.0, dot(N, normalize(vDir)) * 0.7 + 0.3));
  #endif

  gDiff = gSpec = gCoat = vec3(0.0);
  gCoatK = coat;
  // Metal has almost no colour of its own but what it reflects, so even dark steel must reflect some.
  vec3 f0 = mix(vec3(0.04), albedo * 1.5 + 0.07, metal);
  #ifdef RELIEF
    // Where the surface turns quickly, a tight highlight would flicker.
    vec3 dnx = dFdx(N), dny = dFdy(N);
    float curl = min(0.12, 0.3 * (dot(dnx, dnx) + dot(dny, dny)));
    float alpha = sqrt(min(1.0, max(rough * rough * rough * rough, 0.0004) + curl));
    dnx = dFdx(Ng); dny = dFdy(Ng);
    gCoatA = sqrt(0.0012 + min(0.25, 0.6 * (dot(dnx, dnx) + dot(dny, dny))));
  #else
    float alpha = 1.0;
  #endif

  #ifdef LAMPS
    // Which way the baked light came from, estimated from the nearest lamps, so
    // that bumps and wet floors catch it.
    float flatSum = 0.25, bumpSum = 0.25;
    for (int i = 0; i < LAMPS; i++) {
      if (abs(uNear[i].w - vRoom) > 0.5) continue;
      vec3 L = uNear[i].xyz - vView;
      float d2 = dot(L, L);
      L *= inversesqrt(d2);
      float a = 1.0 / (0.6 + d2 * 0.16);
      float g = dot(Ng, L);
      if (g <= 0.0) continue;
      flatSum += a * g;
      bumpSum += a * max(dot(N, L), 0.0);
      // Lamps have a size, which widens their highlight when they are close.
      float vh;
      float wide = min(1.0, alpha + 0.1 * inversesqrt(d2 + 0.2));
      vec3 c = uNearCol[i] * a * min(1.0, g * 4.0) * 0.32;
      gSpec += c * ggx(N, V, L, wide, vh) * (f0 + (1.0 - f0) * pow(1.0 - vh, 5.0));
      if (coat > 0.0) gCoat += c * ggx(Ng, V, L, min(1.0, gCoatA + 0.1 * inversesqrt(d2 + 0.2)), vh) * (0.04 + 0.96 * pow(1.0 - vh, 5.0));
    }
    light *= clamp(bumpSum / flatSum, 0.35, 1.7);
  #endif
  light *= ao;

  IncidentLight dl;
  #if NUM_POINT_LIGHTS > 0
    PointLight pl;
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      pl = pointLights[i];
      getPointLightInfo(pl, vView, dl);
      lit(dl.direction, dl.color, N, Ng, V, alpha, f0);
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
    SpotLight sl;
    #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
      SpotLightShadow ss;
    #endif
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
      sl = spotLights[i];
      getSpotLightInfo(sl, vView, dl);
      #if defined(USE_SHADOWMAP) && (UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS)
        ss = spotLightShadows[i];
        dl.color *= (dl.visible && receiveShadow) ? getShadow(spotShadowMap[i], ss.shadowMapSize, ss.shadowIntensity, ss.shadowBias, ss.shadowRadius, vSpotLightCoord[i]) : 1.0;
      #endif
      lit(dl.direction, dl.color, N, Ng, V, alpha, f0);
    }
    #pragma unroll_loop_end
  #endif

  float nv = max(dot(N, V), 0.0);
  #ifdef ENV
    vec3 sum = (light + gDiff) * albedo * (1.0 - metal * 0.8) + gSpec;
    vec3 up = inverseTransformDirection(N, viewMatrix);
    vec3 r = inverseTransformDirection(reflect(-V, N), viewMatrix) + 1e-5;
    // The baked light knows about corners and other rooms, the picture does not:
    // scale the picture by how bright it is here compared with its average.
    const vec3 LUM = vec3(0.3, 0.59, 0.11);
    float here = clamp((dot(light, LUM) + 0.01) / (dot(textureLod(uEnv, up, uEnvLod).rgb, LUM) * 2.0 + 0.01), 0.05, 1.8);
    vec3 env = envAt(r, rough) * here;
    #if defined(MIRROR) && defined(WORLD)
      if (vWall.y > 0.5 && vWall.y < 1.5 && abs(vW.y - uMirrorAt.x) < 0.05) {
        vec4 q = uMirrorMat * vec4(vW, 1.0);
        vec3 m = textureLod(uMirror, q.xy / q.w + up.xz * vec2(0.09, 0.05), rough * 6.0).rgb;
        env = mix(env, m, uMirrorAt.y * smoothstep(0.62, 0.4, rough));
      }
    #endif
    sum += env * envShine(f0, rough, nv) * mix(1.0, ao, 0.7);
    if (coat > 0.0) {
      float fc = (0.04 + 0.96 * pow(1.0 - max(dot(Ng, V), 0.0), 5.0)) * coat;
      vec3 rc = inverseTransformDirection(reflect(-V, normalize(mix(Ng, N, 0.12))), viewMatrix) + 1e-5;
      sum = sum * (1.0 - fc) + envAt(rc, 0.12) * here * fc + gCoat * coat;
    }
  #else
    vec3 sum = (light + gDiff) * albedo * (1.0 - metal * 0.75) + gSpec + gCoat * coat;
    sum += light * (f0 + (1.0 - f0) * pow(1.0 - nv, 4.0) * 0.35) * (1.0 - rough * 0.75) * 0.7;
    // Without a picture of the room to reflect, varnish still brightens at the edges.
    if (coat > 0.0) sum += light * coat * (0.03 + 0.5 * pow(1.0 - max(dot(Ng, V), 0.0), 5.0));
  #endif
  #ifdef RIM
    sum += uRim * (0.3 + dot(light, vec3(0.6))) * pow(1.0 - max(dot(Ng, V), 0.0), 3.0);
  #endif
  float glow = vMat.w;
  #ifndef WORLD
    if (glow > 1.5) sum += albedo * vOwn;
    else
  #endif
  sum += albedo * glow * 6.0;
  sum = mix(uFog.rgb, sum, exp(-uFog.w * dist));
  gl_FragColor = vec4(sum, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createMaterials() {
  // Shared by reference: changing a value here changes every material.
  const shared = {
    uSurf: { value: null }, uRelief: { value: null }, uLightmap: { value: null }, uRoomMap: { value: null },
    uScale: { value: new THREE.Vector3(1, 1, 1) }, uProbe: { value: new THREE.Vector4() },
    uLamp: { value: Array.from({ length: COUNT * GROUPS }, () => new THREE.Vector3()) },
    uPaint: { value: Array.from({ length: COUNT }, () => new THREE.Color()) },
    uFog: { value: new THREE.Vector4(0, 0, 0, 0.02) },
    uNear: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, -9)) },
    uNearCol: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
    uRim: { value: new THREE.Color(0.25, 0.32, 0.4) },
    uTime: { value: 0 }, uNoise: { value: null },
    uEnv: { value: null }, uEnvPos: { value: new THREE.Vector3() }, uBoxMin: { value: new THREE.Vector3() }, uBoxMax: { value: new THREE.Vector3() }, uEnvLod: { value: 5 },
    uMirror: { value: null }, uMirrorMat: { value: new THREE.Matrix4() }, uMirrorAt: { value: new THREE.Vector2(0, 0) },
  };
  const make = (defines) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, lights: true, vertexColors: !defines.WORLD, defines,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared },
  });
  const world = make({ WORLD: 1 });
  const things = make({});
  const machine = make({ RIM: 1 });
  const view = make({ VIEWMODEL: 1 });
  const all = [world, things, machine, view];
  return {
    shared, world, things, machine, view,
    setTier(tier) {
      for (const m of all) {
        for (const [key, on] of [['RELIEF', tier.relief], ['LAMPS', tier.lamps], ['ENV', tier.env], ['MIRROR', tier.mirror]]) {
          if (on) m.defines[key] = key === 'LAMPS' ? on : 1; else delete m.defines[key];
        }
        m.needsUpdate = true;
      }
    },
  };
}
