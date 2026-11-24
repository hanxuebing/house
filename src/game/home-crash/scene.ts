import * as THREE from 'three';
import { createAtmosphere } from './atmosphere';
import { BODY_EXIT_TIME, CITY_FRAME, IMPACT_TIME, cityCrop, crashStage, flightPose, homeCrashCycle, impactBurst, rotorAngles, smooth } from './choreography';
import { createCityReflections } from './reflections';
import { loadHelicopter } from './helicopter';
import { createWebGLCrashRenderer, createWebGPUCrashRenderer, type CrashRenderer } from './renderer';

function releaseScene(scene: THREE.Scene) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  scene.traverse(object => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) geometries.add(object.geometry);
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
        if ('map' in material && material.map instanceof THREE.Texture) textures.add(material.map);
        if (material instanceof THREE.MeshStandardMaterial) {
          if (material.roughnessMap) textures.add(material.roughnessMap);
          if (material.metalnessMap) textures.add(material.metalnessMap);
        }
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}

export async function playHomeCrash(layer: HTMLElement, onFailure: () => void, signal: AbortSignal): Promise<(() => void) | undefined> {
  const scene = new THREE.Scene();
  let renderer: CrashRenderer | undefined;
  let failedDuringSetup = false;
  let onRendererFailure = () => { failedDuringSetup = true; };
  const notifyFailure = () => onRendererFailure();
  // A separate canvas is created if the primary backend cannot initialize.
  renderer = await createWebGPUCrashRenderer(layer, signal, notifyFailure);
  if (signal.aborted) { renderer?.dispose(); return; }
  renderer ??= createWebGLCrashRenderer(layer, notifyFailure);
  if (!renderer) return;
  const { model, mainRotor, tailRotor } = await loadHelicopter(scene, signal).catch(error => {
    releaseScene(scene);
    renderer?.dispose();
    throw error;
  });
  if (signal.aborted) { releaseScene(scene); renderer.dispose(); return; }
  const reflections = createCityReflections();
  scene.environment = reflections;
  scene.environmentIntensity = 1.08;
  scene.environmentRotation.y = 0.35;
  const camera = new THREE.OrthographicCamera(0, CITY_FRAME.width, CITY_FRAME.height, 0, 0.1, 7500);
  camera.position.z = 3200;
  scene.add(new THREE.HemisphereLight(0xc4d3df, 0x58635f, 1.6));
  const sky = new THREE.DirectionalLight(0xcbd7e0, 2.25);
  sky.position.set(-260, 750, 460);
  scene.add(sky);
  const city = new THREE.DirectionalLight(0xb18b68, 0.72);
  city.position.set(-100, -270, 350);
  scene.add(city);

  const animateAtmosphere = createAtmosphere(scene);
  const contactLight = new THREE.DirectionalLight(0xffb26b, 0);
  contactLight.position.set(1.1, -0.65, 2);
  scene.add(contactLight);
  const cockpitOffset = new THREE.Vector3();
  const blades = mainRotor.children.filter(child => /^Blade[_ ]/.test(child.name)).map(blade => ({ blade, rest: blade.quaternion.clone() }));
  const bladeBend = new THREE.Quaternion();
  const bendAxis = new THREE.Vector3(0, 0, 1);
  const compact = window.matchMedia('(max-width: 640px)');
  let stage = crashStage(cityCrop(1920, 819, false), false);
  const resize = () => {
    if (!renderer) return;
    const { clientWidth: width, clientHeight: height } = renderer.canvas;
    if (!width || !height) return;
    stage = crashStage(cityCrop(width, height, compact.matches), compact.matches);
    camera.left = stage.left;
    camera.right = stage.right;
    camera.top = CITY_FRAME.height - stage.top;
    camera.bottom = CITY_FRAME.height - stage.bottom;
    camera.updateProjectionMatrix();
    renderer.resize();
  };
  let frame: number | undefined;
  let wakeTimer: number | undefined;
  let start: number | undefined;
  let hiddenAt: number | undefined;
  let disposed = false;
  const cancelScheduledDraw = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (wakeTimer !== undefined) window.clearTimeout(wakeTimer);
    frame = wakeTimer = undefined;
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelScheduledDraw();
    document.removeEventListener('visibilitychange', syncVisibility);
    window.removeEventListener('resize', resize);
    releaseScene(scene);
    reflections.dispose();
    renderer?.dispose();
    renderer = undefined;
  };
  const stop = () => {
    dispose();
    onFailure();
  };
  onRendererFailure = () => {
    if (disposed) return;
    if (renderer?.backend !== 'webgpu' || signal.aborted) return stop();
    renderer.dispose();
    renderer = createWebGLCrashRenderer(layer, notifyFailure);
    if (!renderer) return stop();
    resize();
  };
  const queueFrame = () => {
    if (!disposed && !document.hidden && frame === undefined) frame = requestAnimationFrame(draw);
  };
  const syncVisibility = () => {
    if (document.hidden) {
      hiddenAt = performance.now();
      cancelScheduledDraw();
    } else {
      if (start !== undefined && hiddenAt !== undefined) start += performance.now() - hiddenAt;
      hiddenAt = undefined;
      queueFrame();
    }
  };
  const draw = (now: number) => {
    frame = undefined;
    if (disposed || document.hidden) return;
    start ??= now;
    const { time, wait } = homeCrashCycle((now - start) / 1000);
    const pose = flightPose(stage, time);
    model.visible = time < BODY_EXIT_TIME;
    model.scale.setScalar(pose.scale);
    model.rotation.set(pose.roll, pose.yaw, pose.pitch, 'ZYX');
    // Pin the cockpit, not the airframe origin, to the lens during the rush-in.
    // The full model stays in the shot and leaves across the bottom edge.
    cockpitOffset.set(-1.48 * pose.towardLens, 0.06 * pose.towardLens, 0)
      .multiplyScalar(pose.scale).applyQuaternion(model.quaternion);
    model.position.set(pose.x - cockpitOffset.x, CITY_FRAME.height - pose.y - cockpitOffset.y, -75 - cockpitOffset.z);
    const burst = impactBurst(time);
    contactLight.intensity = 3.2 * burst.flash + 1.38 * burst.flame;
    const rotors = rotorAngles(time);
    mainRotor.rotation.y = rotors.main;
    tailRotor.rotation.z = rotors.tail;
    const bend = smooth(IMPACT_TIME + 0.015, IMPACT_TIME + 0.23, time);
    blades.forEach(({ blade, rest }, i) => {
      bladeBend.setFromAxisAngle(bendAxis, ([1.23, -0.34, -0.93, 0.16][i] ?? 0) * bend);
      blade.quaternion.copy(rest).multiply(bladeBend);
    });
    animateAtmosphere(time, stage);
    try { renderer?.render(scene, camera); }
    catch { onRendererFailure(); }
    if (disposed) return;
    if (wait > 0) {
      // The scene has fully cleared; leave the city still without redrawing or reallocating the renderer.
      wakeTimer = window.setTimeout(() => {
        wakeTimer = undefined;
        queueFrame();
      }, wait * 1000);
    } else queueFrame();
  };

  if (failedDuringSetup) onRendererFailure();
  if (disposed) return;
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', syncVisibility);
  resize();
  queueFrame();
  return dispose;
}
