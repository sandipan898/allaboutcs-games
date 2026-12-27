// What shiny things reflect: a live HDR picture of the room around the player, and
// the mirror image of everything that stands on a wet floor.
import * as THREE from 'three';
import { LEVEL, ROOMS, W, H, OX, ON } from '../sim/level.js';
import { cellAt, inGrid } from '../sim/world.js';

// The space each room takes up. Reflected rays end at its walls.
const boxes = ROOMS.map(() => new THREE.Box3());
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
  const i = r * W + c;
  if (LEVEL.solid[i]) continue;
  const b = boxes[LEVEL.room[i]];
  b.expandByPoint(new THREE.Vector3(c + OX, LEVEL.floor[i], -(r + ON)));
  b.expandByPoint(new THREE.Vector3(c + OX + 1, LEVEL.ceil[i], -(r + ON + 1)));
}

export function createReflections(renderer, scene, shared) {
  const black = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  black.needsUpdate = true;
  const dark = new THREE.CubeTexture(Array.from({ length: 6 }, () => black));
  dark.needsUpdate = true;
  shared.uMirror.value = black;
  shared.uEnv.value = dark;

  // --- the room, one side a frame, into the picture that is not being shown
  const eye = new THREE.CubeCamera(0.12, 70, null);
  eye.renderTarget = { activeMipmapLevel: 0 };
  eye.coordinateSystem = renderer.coordinateSystem;
  eye.updateCoordinateSystem();
  let cubes = null;
  let side = 0;
  let room = 0;

  const face = (place) => {
    const target = cubes[1];
    const cam = eye.children[side];
    target.texture.generateMipmaps = side === 5;
    place(cam);
    renderer.setRenderTarget(target, side);
    renderer.clear();
    renderer.render(scene, cam);
    if (++side < 6) return;
    side = 0;
    cubes.reverse();
    shared.uEnv.value = cubes[0].texture;
    shared.uEnvPos.value.copy(eye.position);
    shared.uBoxMin.value.copy(boxes[room].min).subScalar(0.02);
    shared.uBoxMax.value.copy(boxes[room].max).addScalar(0.02);
  };

  // --- the floor
  const mirrored = new THREE.PerspectiveCamera();
  mirrored.rotation.order = 'YXZ';
  let mirror = null;
  let level = NaN;
  let shown = 0;
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  const UP = new THREE.Vector3(0, 1, 0);
  const at = new THREE.Vector3();
  const HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  return {
    resize(w, h, tier) {
      mirror?.dispose();
      mirror = null;
      shared.uMirror.value = black;
      if (tier.mirror) {
        mirror = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w * tier.mirror)), Math.max(2, Math.round(h * tier.mirror)), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      }
      if (cubes?.[0].width === tier.env) return;
      cubes?.forEach((c) => c.dispose());
      cubes = null;
      side = 0;
      shared.uEnv.value = dark;
      if (!tier.env) return;
      cubes = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(tier.env, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }));
      shared.uEnvLod.value = Math.log2(tier.env) - 1;
    },
    // Draws the pictures for this frame. `place` readies the lamps for a camera.
    // `all` takes the whole room at once, for when the player has just appeared.
    draw(camera, inRoom, dt, place, all) {
      if (cubes) {
        shared.uMirrorAt.value.y = 0;
        for (let k = all ? 6 - side : 1; k > 0; k--) {
          if (side === 0) {
            room = inRoom;
            eye.position.copy(camera.position);
            eye.updateMatrixWorld(true);
          }
          face(place);
        }
      }
      if (!mirror) return;
      const { x, y, z } = camera.position;
      const floor = inGrid(x, z) ? LEVEL.floor[cellAt(x, z)] : NaN;
      // On stairs the mirror fades out before it moves to the next floor.
      if (all) { level = floor; shown = 1; }
      if (floor === level) shown = Math.min(1, shown + dt * 3);
      else if ((shown -= dt * 5) <= 0) { shown = 0; level = floor; }
      if (!(y > level + 0.05)) { shared.uMirrorAt.value.set(-999, 0); return; }

      mirrored.position.set(x, 2 * level - y, z);
      mirrored.rotation.set(-camera.rotation.x, camera.rotation.y, -camera.rotation.z);
      mirrored.updateMatrixWorld(true);
      mirrored.matrixWorldInverse.copy(mirrored.matrixWorld).invert();
      mirrored.projectionMatrix.copy(camera.projectionMatrix);
      shared.uMirrorMat.value.copy(HALF).multiply(mirrored.projectionMatrix).multiply(mirrored.matrixWorldInverse);
      // Tilt the near plane onto the floor, so nothing below it is drawn.
      plane.setFromNormalAndCoplanarPoint(UP, at.set(0, level + 0.004, 0)).applyMatrix4(mirrored.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = mirrored.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
      mirrored.projectionMatrixInverse.copy(mirrored.projectionMatrix).invert();

      // The floor must not read the picture that is being drawn.
      shared.uMirror.value = black;
      shared.uMirrorAt.value.y = 0;
      place(mirrored);
      renderer.setRenderTarget(mirror);
      renderer.clear();
      renderer.render(scene, mirrored);
      shared.uMirror.value = mirror.texture;
      shared.uMirrorAt.value.set(level, shown);
    },
  };
}
