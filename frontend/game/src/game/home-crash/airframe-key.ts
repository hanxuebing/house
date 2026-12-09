import * as THREE from 'three';

/** One shadow pass for the moving airframe; the painted city is neither a caster nor a receiver. */
export function createAirframeKey(scene: THREE.Scene, compact: boolean) {
  const light = new THREE.DirectionalLight(0xd8e6f6, 2.8);
  const direction = new THREE.Vector3(-0.58, 0.82, 0.44).normalize();
  const shadow = light.shadow;
  shadow.mapSize.setScalar(compact ? 512 : 1024);
  shadow.bias = -0.00035;
  shadow.autoUpdate = false;
  light.castShadow = true;
  scene.add(light, light.target);
  return {
    update(model: THREE.Object3D) {
      if (!model.visible) return;
      // The shot scales from a distant speck to a cockpit filling the lens.
      // Keep texel density and bias in model units rather than city units.
      const scale = model.scale.x, radius = 4.6 * scale, cam = shadow.camera;
      light.target.position.copy(model.position);
      light.position.copy(model.position).addScaledVector(direction, 2 * radius);
      cam.left = cam.bottom = -radius; cam.right = cam.top = radius;
      cam.near = radius; cam.far = 3 * radius; cam.updateProjectionMatrix();
      shadow.normalBias = 0.006 * scale;
      shadow.needsUpdate = true;
    },
    releaseMap() {
      shadow.dispose();
      shadow.map = null; // A WebGL fallback must allocate its own render target.
    },
  };
}
