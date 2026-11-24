import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Scene } from 'three';

export const MODEL_URL = '/survival/assets/home-crash/utility-helicopter.glb';

function createAirframeMicroNormalMap() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return undefined;

  // Keep this detail layer independent of the baked atlas. It adds a very
  // shallow paint grain and abrasion response without replacing the authored
  // markings, soot and panel colors in the GLB.
  const height = new Float32Array(size * size);
  let seed = 0x6d2b79f5;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const noise = (x: number, y: number) => {
    const cellX = Math.floor(x), cellY = Math.floor(y);
    const fx = x - cellX, fy = y - cellY;
    const hash = (ix: number, iy: number) => {
      let value = Math.imul(ix * 374761393 + iy * 668265263, 1274126177) ^ seed;
      value = Math.imul(value ^ value >>> 13, 2246822519);
      return ((value ^ value >>> 16) >>> 0) / 0x100000000;
    };
    const fade = (value: number) => value * value * (3 - 2 * value);
    const sx = fade(fx), sy = fade(fy);
    const a = hash(cellX, cellY), b = hash(cellX + 1, cellY);
    const c = hash(cellX, cellY + 1), d = hash(cellX + 1, cellY + 1);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const broad = noise(u * 18, v * 18);
    const grain = noise(u * 76 + 7, v * 76 - 3);
    const scratches = Math.max(0, Math.sin((u * 91 + v * 13 + broad * 2.7) * Math.PI) - 0.97);
    height[y * size + x] = broad * 0.035 + grain * 0.025 + scratches * 0.55 + random() * 0.004;
  }
  const image = context.createImageData(size, size);
  const sample = (x: number, y: number) => height[(Math.max(0, Math.min(size - 1, y)) * size) + Math.max(0, Math.min(size - 1, x))]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = sample(x + 1, y) - sample(x - 1, y);
    const dy = sample(x, y + 1) - sample(x, y - 1);
    const length = Math.hypot(dx * 7.5, dy * 7.5, 1);
    const index = (y * size + x) * 4;
    image.data[index] = Math.round(255 * (0.5 - dx * 7.5 / length));
    image.data[index + 1] = Math.round(255 * (0.5 - dy * 7.5 / length));
    image.data[index + 2] = Math.round(255 * (0.5 + 1 / length));
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3.5, 3.5);
  texture.needsUpdate = true;
  return texture;
}

function enhanceAirframeMaterials(model: THREE.Object3D) {
  const microNormal = createAirframeMicroNormalMap();
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !object.geometry.attributes.uv || !microNormal) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => {
      if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) return;
      material.normalMap = microNormal;
      material.normalScale.setScalar(0.065);
      material.envMapIntensity = 1.18;
      material.needsUpdate = true;
    });
  });
}


export async function loadHelicopter(scene: Scene, signal: AbortSignal) {
  const response = await fetch(MODEL_URL, { signal });
  if (!response.ok) throw new Error(`Helicopter model unavailable (${response.status}).`);
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const { scene: model } = await new GLTFLoader().parseAsync(bytes, MODEL_URL.slice(0, MODEL_URL.lastIndexOf('/') + 1));
  scene.add(model);
  signal.throwIfAborted();
  const mainRotor = model.getObjectByName('MainRotor');
  const tailRotor = model.getObjectByName('TailRotor');
  if (!mainRotor || !tailRotor) throw new Error('Helicopter model is missing a rotor pivot.');
  return { model, mainRotor, tailRotor };
}
