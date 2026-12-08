import * as THREE from 'three';
import { createAirframeKey } from './airframe-key';
import { createAtmosphere } from './atmosphere';
import { BODY_EXIT_TIME, CITY_FRAME, IMPACT_TIME, cityCrop, crashStage, flightPose, homeCrashCycle, impactBurst, rotorAngles, smooth } from './choreography';
import { addRotorExposure } from './rotor-exposure';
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
          if (material.normalMap) textures.add(material.normalMap);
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

export interface PreparedHomeCrash {
  play(): void;
  dispose(): void;
}

export async function prepareHomeCrash(layer: HTMLElement, onFailure: () => void, signal: AbortSignal, modelBytes?: ArrayBuffer): Promise<PreparedHomeCrash | undefined> {
  const scene = new THREE.Scene();
  let renderer: CrashRenderer | undefined;
  let backendFailure = new AbortController();
  let onRendererFailure = () => backendFailure.abort(new Error('Opening renderer lost.'));
  const notifyFailure = () => onRendererFailure();
  // A separate canvas is created if the primary backend cannot initialize.
  renderer = await createWebGPUCrashRenderer(layer, signal, notifyFailure);
  if (signal.aborted) { renderer?.dispose(); return; }
  renderer ??= createWebGLCrashRenderer(layer, notifyFailure);
  if (!renderer) return;
  // Decoding embedded images is not cancellable. Drop the GPU context immediately
  // if the user leaves (or startup times out) while the decoder is still running.
  const releaseLoadingRenderer = () => { renderer?.dispose(); renderer = undefined; };
  signal.addEventListener('abort', releaseLoadingRenderer, { once: true });
  const { model, mainRotor, tailRotor } = await loadHelicopter(scene, signal, modelBytes).catch(error => {
    releaseScene(scene);
    releaseLoadingRenderer();
    throw error;
  }).finally(() => signal.removeEventListener('abort', releaseLoadingRenderer));
  if (signal.aborted) { releaseScene(scene); releaseLoadingRenderer(); return; }
  const reflections = createCityReflections();
  scene.environment = reflections;
  scene.environmentIntensity = 1.08;
  scene.environmentRotation.y = 0.35;
  const camera = new THREE.OrthographicCamera(0, CITY_FRAME.width, CITY_FRAME.height, 0, 0.1, 7500);
  camera.position.z = 3200;
  scene.add(new THREE.HemisphereLight(0xc4d3df, 0x596461, 1.12));
  const compact = window.matchMedia('(max-width: 640px)');
  const sky = createAirframeKey(scene, compact.matches);
  const city = new THREE.DirectionalLight(0xb18b68, 0.72);
  city.position.set(-100, -270, 350);
  scene.add(city);

  // A cool rear edge separates the rotor and roof from the dark skyline.
  const rim = new THREE.DirectionalLight(0xb7d6ef, 1.32);
  rim.position.set(0.8, 0.55, -1.2);
  scene.add(rim);
  const exposure = addRotorExposure(mainRotor);
  const animateAtmosphere = createAtmosphere(scene);
  const contactLight = new THREE.PointLight(0xffa05a, 0);
  scene.add(contactLight);
  const cockpitOffset = new THREE.Vector3();
  const blades = mainRotor.children.filter(child => /^Blade[_ ]/.test(child.name)).map(blade => ({ blade, rest: blade.quaternion.clone() }));
  const bladeBend = new THREE.Quaternion();
  const bendAxis = new THREE.Vector3(0, 0, 1);
  let stage = crashStage(cityCrop(1920, 819, false), false);
  const resizeNow = () => {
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
  let resizeFrame: number | undefined;
  const resize = () => {
    if (resizeFrame !== undefined) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = undefined;
      resizeNow();
    });
  };
  let frame: number | undefined;
  let wakeTimer: number | undefined;
  let start: number | undefined;
  let hiddenAt: number | undefined;
  let disposed = false;
  let playing = false;
  const cancelScheduledDraw = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame);
    if (wakeTimer !== undefined) window.clearTimeout(wakeTimer);
    frame = resizeFrame = wakeTimer = undefined;
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelScheduledDraw();
    signal.removeEventListener('abort', dispose);
    document.removeEventListener('visibilitychange', syncVisibility);
    window.removeEventListener('resize', resize);
    releaseScene(scene);
    sky.releaseMap();
    reflections.dispose();
    renderer?.dispose();
    renderer = undefined;
  };
  const stop = () => {
    dispose();
    onFailure();
  };
  const switchToWebGL = () => {
    if (disposed || signal.aborted || renderer?.backend !== 'webgpu') return false;
    sky.releaseMap();
    renderer.dispose();
    renderer = createWebGLCrashRenderer(layer, notifyFailure);
    if (!renderer) return false;
    resizeNow();
    return true;
  };
  const queueFrame = () => {
    if (playing && !disposed && !document.hidden && frame === undefined) frame = requestAnimationFrame(draw);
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
  const poseAt = (time: number) => {
    const pose = flightPose(stage, time);
    model.visible = time < BODY_EXIT_TIME;
    model.scale.setScalar(pose.scale);
    model.rotation.set(pose.roll, pose.yaw, pose.pitch, 'ZYX');
    // Pin the cockpit, not the airframe origin, to the lens during the rush-in.
    // The full model stays in the shot and leaves across the bottom edge.
    cockpitOffset.set(-1.48 * pose.towardLens, 0.06 * pose.towardLens, 0)
      .multiplyScalar(pose.scale).applyQuaternion(model.quaternion);
    model.position.set(pose.x - cockpitOffset.x, CITY_FRAME.height - pose.y - cockpitOffset.y, -75 - cockpitOffset.z);
    sky.update(model);
    const burst = impactBurst(time);
    // Light the underside locally from the ignition point. The shot is in city
    // pixels: inverse-square attenuation needs the square of the shot scale.
    const contact = flightPose(stage, IMPACT_TIME);
    contactLight.position.set(contact.x - 48 * stage.unit, CITY_FRAME.height - contact.y - 100 * stage.unit, 0.72 * contact.scale);
    contactLight.intensity = contact.scale ** 2 * (3.9 * burst.flash + 1.5 * burst.flame);
    exposure.material.opacity = 1 - smooth(IMPACT_TIME - 0.12, IMPACT_TIME + 0.10, time);
    exposure.visible = exposure.material.opacity > 0;
    const rotors = rotorAngles(time);
    mainRotor.rotation.y = rotors.main;
    tailRotor.rotation.z = rotors.tail;
    const bend = smooth(IMPACT_TIME + 0.015, IMPACT_TIME + 0.23, time);
    blades.forEach(({ blade, rest }, i) => {
      bladeBend.setFromAxisAngle(bendAxis, ([1.23, -0.34, -0.93, 0.16][i] ?? 0) * bend);
      blade.quaternion.copy(rest).multiply(bladeBend);
    });
    animateAtmosphere(time, stage);
  };
  const draw = (now: number) => {
    frame = undefined;
    if (disposed || document.hidden) return;
    start ??= now;
    const { time, wait } = homeCrashCycle((now - start) / 1000);
    poseAt(time);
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

  signal.addEventListener('abort', dispose, { once: true });
  // Render the opening pose on the very canvas the menu will reveal. A shader
  // compile alone doesn't upload vertex/index buffers or the embedded textures.
  try {
    resizeNow();
    for (;;) {
      const active = renderer!;
      const attempt = AbortSignal.any([signal, backendFailure.signal]);
      try {
        attempt.throwIfAborted();
        poseAt(0);
        active.render(scene, camera);
        await active.waitForFrame(attempt);
        attempt.throwIfAborted();
        break;
      } catch (error) {
        if (!switchToWebGL()) throw error;
        backendFailure = new AbortController();
      }
    }
  } catch (error) {
    dispose();
    throw error;
  }
  onRendererFailure = () => { if (!disposed && !switchToWebGL()) stop(); };
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', syncVisibility);
  return {
    play() { playing = true; queueFrame(); },
    dispose,
  };
}
