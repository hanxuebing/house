import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Scene } from 'three';

export const MODEL_URL = '/survival/assets/home-crash/utility-helicopter.glb';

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
