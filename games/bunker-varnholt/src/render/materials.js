// One shader lights everything in the bunker. Walls read the lightmap directly;
// props, machines and the weapon in hand read the same light from a grid of probes.
// On top come the flashlight (with shadows), two moving point lights for muzzle
// flashes and explosions, and highlights from the nearest ceiling lamps.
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
uniform sampler2DArray uSurf;
uniform vec4 uFog;
uniform float uTime;
#ifdef RELIEF
  uniform sampler2DArray uRelief;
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

vec3 gDiff, gSpec;
void lit(vec3 L, vec3 color, vec3 N, vec3 V, float shin, vec3 f0) {
  float nl = max(dot(N, L), 0.0);
  gDiff += color * nl;
  #ifdef RELIEF
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0);
    vec3 F = f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    gSpec += color * nl * F * pow(nh, shin) * (shin + 8.0) * 0.05;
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
  float metal = vMat.z;
  float ao = 1.0;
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
    vec3 q = texture(uLightmap, vLight).rgb;
    q *= q;
    vec3 light = q.x * vMains + q.y * vEmerg + q.z * vAlarm;
  #else
    vec3 light = vAmb * (0.55 + 0.75 * max(0.0, dot(N, normalize(vDir)) * 0.7 + 0.3));
  #endif

  gDiff = vec3(0.0);
  gSpec = vec3(0.0);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  float r2 = max(rough * rough, 0.004);
  float shin = min(2.0 / (r2 * r2) - 1.6, 900.0);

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
      vec3 H = normalize(L + V);
      vec3 F = f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
      gSpec += uNearCol[i] * a * F * pow(max(dot(N, H), 0.0), min(shin, 260.0)) * (min(shin, 260.0) + 8.0) * 0.03 * min(1.0, g * 4.0);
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
      lit(dl.direction, dl.color, N, V, shin, f0);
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
      lit(dl.direction, dl.color, N, V, shin, f0);
    }
    #pragma unroll_loop_end
  #endif

  vec3 sum = (light + gDiff) * albedo * (1.0 - metal * 0.75) + gSpec;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  sum += light * (f0 + (1.0 - f0) * fres * 0.35) * (1.0 - rough * 0.75) * 0.7;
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
    uTime: { value: 0 },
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
        for (const [key, on] of [['RELIEF', tier.relief], ['LAMPS', tier.lamps]]) {
          if (on) m.defines[key] = on === true ? 1 : on; else delete m.defines[key];
        }
        m.needsUpdate = true;
      }
    },
  };
}
