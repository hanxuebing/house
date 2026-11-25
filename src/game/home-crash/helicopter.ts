import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HELICOPTER_URL } from './model-url';

/** A small, tileable tangent-space map. The authored colour and wear atlases stay intact. */
function paintGrain() {
  const size = 128, mask = size - 1;
  const heights = new Float32Array(size * size);
  let seed = 0x6d2b79f5;
  for (let i = 0; i < heights.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    heights[i] = seed / 0x100000000;
  }
  const at = (x: number, y: number) => heights[(y & mask) * size + (x & mask)]!;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = at(x - 1, y) - at(x + 1, y), dy = at(x, y - 1) - at(x, y + 1);
    const scale = 127 / Math.hypot(1, dx, dy), i = 4 * (y * size + x);
    pixels[i] = 128 + dx * scale; pixels[i + 1] = 128 + dy * scale;
    pixels[i + 2] = 128 + scale; pixels[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 8); // The shared atlas is 2:1.
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function finishAirframe(model: THREE.Object3D) {
  let grain: THREE.Texture | undefined;
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = object.receiveShadow = true;
    for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (mat.map && object.geometry.hasAttribute('uv') && !mat.normalMap) {
        mat.normalMap = grain ??= paintGrain();
        mat.normalScale.setScalar(0.12);
      }
      if (mat.name === 'Landing lamp glass') mat.emissiveIntensity = 3.2;
      // Preserve the GLB's clearcoat and gaskets. Glass should pick up a clean
      // skyline at grazing angles, not inherit the stipple of the painted panels.
      if (mat instanceof THREE.MeshPhysicalMaterial && mat.clearcoat > 0) {
        mat.clearcoatRoughness = 0.095;
        mat.ior = 1.52;
      }
    }
  });
}

export async function loadHelicopter(scene: THREE.Scene, signal: AbortSignal, preloaded?: ArrayBuffer) {
  let bytes = preloaded;
  if (!bytes) {
    const response = await fetch(HELICOPTER_URL, { signal });
    if (!response.ok) throw new Error(`Helicopter model unavailable (${response.status}).`);
    bytes = await response.arrayBuffer();
  }
  signal.throwIfAborted();
  const { scene: model } = await new GLTFLoader().parseAsync(bytes, HELICOPTER_URL.slice(0, HELICOPTER_URL.lastIndexOf('/') + 1));
  scene.add(model);
  signal.throwIfAborted();
  const mainRotor = model.getObjectByName('MainRotor');
  const tailRotor = model.getObjectByName('TailRotor');
  if (!mainRotor || !tailRotor) throw new Error('Helicopter model is missing a rotor pivot.');
  finishAirframe(model);
  return { model, mainRotor, tailRotor };
}
