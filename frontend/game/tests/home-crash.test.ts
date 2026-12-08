import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Mesh, MeshStandardMaterial, Scene, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadHelicopter } from '../src/game/home-crash/helicopter';
import { CITY_FRAME, BODY_EXIT_TIME, HIT_TIME, IMPACT_TIME, REPLAY_PAUSE, SHOT_END, cityCrop, crashStage, flightPose, homeCrashCycle, impactBurst, rotorAngles } from '../src/game/home-crash/choreography';

const asset = new URL('../public/survival/assets/home-crash/utility-helicopter.glb', import.meta.url);

// Node can validate the mesh and glTF texture wiring but cannot decode browser images.
const modelLoader = () => new GLTFLoader().register(() => ({ name: 'NodeTextureStub', loadTexture: async () => new Texture() }));

test('the Blender export includes usable rotor pivots without studio objects or external files', async () => {
  const file = await readFile(asset);
  assert.ok(file.byteLength < 475_000, 'keep the textured opening asset within budget');
  const bytes = Uint8Array.from(file).buffer;
  const { scene, cameras, animations, parser } = await modelLoader().parseAsync(bytes, '');
  assert.equal(cameras.length, 0);
  assert.equal(animations.length, 0);
  const { images, textures, materials, buffers, bufferViews, meshes } = parser.json;
  assert.equal(buffers.length, 1);
  assert.equal(buffers[0].uri, undefined, 'geometry stays inside the GLB');
  assert.equal(images.length, 2, 'share one albedo atlas and one roughness/metallic atlas');
  for (const image of images) {
    assert.equal(image.uri, undefined, 'weathering must not introduce external asset requests');
    assert.equal(image.mimeType, 'image/png');
    const chunk = bufferViews[image.bufferView];
    assert.ok(chunk.byteLength > 0 && chunk.buffer === 0);
  }
  const weathered = materials.flatMap((material: { pbrMetallicRoughness?: {
    baseColorTexture?: { index: number; texCoord?: number };
    metallicRoughnessTexture?: { index: number; texCoord?: number };
  } }, index: number) => material.pbrMetallicRoughness?.baseColorTexture ? [index] : []);
  assert.ok(weathered.length >= 6, 'hull, covers and exhaust all show weathering');
  for (const index of weathered) {
    const { baseColorTexture, metallicRoughnessTexture } = materials[index].pbrMetallicRoughness;
    assert.notEqual(textures[baseColorTexture.index].source, textures[metallicRoughnessTexture.index].source);
    assert.equal(baseColorTexture.texCoord ?? 0, 0);
    assert.equal(metallicRoughnessTexture.texCoord ?? 0, 0);
    const primitives = meshes.flatMap((mesh: { primitives: { material: number; attributes: Record<string, number> }[] }) =>
      mesh.primitives.filter(p => p.material === index));
    assert.ok(primitives.length > 0);
    assert.ok(primitives.every((p: { attributes: Record<string, number> }) => p.attributes.TEXCOORD_0 !== undefined));
  }
  const main = scene.getObjectByName('MainRotor');
  const tail = scene.getObjectByName('TailRotor');
  const root = scene.getObjectByName('UtilityHelicopter');
  assert.ok(main && tail && root);
  assert.equal(main.parent, root);
  assert.equal(tail.parent, root);
  assert.equal(main.children.filter(child => /^Blade[_ ]/.test(child.name)).length, 4,
    'all main blades remain independently bendable after the impact');
  assert.equal(tail.children.filter(child => /^Tail[_ ]blade[_ ]/.test(child.name)).length, 3);
  const mainPosition = main.getWorldPosition(new Vector3());
  assert.ok(Math.abs(mainPosition.x) < 0.3 && mainPosition.y > 1 && Math.abs(mainPosition.z) < 0.1);
  const tailPosition = tail.getWorldPosition(new Vector3());
  assert.ok(tailPosition.x > 3.5 && tailPosition.y > 0.8);
  const size = new Box3().setFromObject(root).getSize(new Vector3());
  assert.ok(size.x > 6 && size.z > 6 && size.y < 3, 'the exported model is Y-up');
  let triangles = 0;
  let draws = 0;
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    triangles += (node.geometry.index?.count ?? node.geometry.attributes.position!.count) / 3;
    draws += Array.isArray(node.material) ? node.geometry.groups.length : 1;
  });
  assert.ok(triangles > 500 && triangles < 10_000, 'stay within the cinematic triangle budget');
  assert.ok(draws <= 45, 'batch detailed surfaces by material without flattening the rotor pivots');
});

test('the cockpit rushes into the lens and the intact airframe moves below the frame', () => {
  for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844], [320, 900]] as const) {
    const stage = crashStage(cityCrop(width, height, width <= 640), width <= 640);
    const { left, right, top, bottom } = stage;
    const far = flightPose(stage, 0);
    const hit = flightPose(stage, HIT_TIME);
    const impact = flightPose(stage, IMPACT_TIME);
    const exit = flightPose(stage, BODY_EXIT_TIME);
    for (const point of [far, hit, impact]) {
      assert.ok(point.x > left && point.x < right, 'horizontal crop');
      assert.ok(point.y > top && point.y < bottom, 'vertical crop');
    }
    assert.equal(far.towardLens, 0);
    assert.equal(impact.towardLens, 1);
    assert.ok(impact.scale > far.scale * 40, 'the cockpit fills the foreground');
    assert.ok(Math.abs((impact.x - left) / stage.width - 0.5) < 0.1, 'the impact targets the camera, not a corner');
    assert.ok(exit.y > bottom + 2 * stage.height, 'the body leaves below the frame before it is hidden');
    assert.ok(Math.abs((right - left) / (bottom - top) - width / height) < 0.000001);
    assert.ok(left >= 0 && right <= CITY_FRAME.width + 0.000001);
  }
  assert.ok(SHOT_END > BODY_EXIT_TIME, 'leave a short quiet tail after the impact');
});

test('the shipped mesh covers the lens and is fully offscreen before becoming invisible', async () => {
  const bytes = Uint8Array.from(await readFile(asset)).buffer;
  const { scene: model } = await modelLoader().parseAsync(bytes, '');
  for (const [width, height] of [[1366, 768], [390, 844]] as const) {
    const stage = crashStage(cityCrop(width, height, width <= 640), width <= 640);
    const bounds = (time: number) => {
      const pose = flightPose(stage, time);
      model.rotation.set(pose.roll, pose.yaw, pose.pitch, 'ZYX');
      model.scale.setScalar(pose.scale);
      const cockpit = new Vector3(-1.48 * pose.towardLens, 0.06 * pose.towardLens, 0)
        .multiplyScalar(pose.scale).applyQuaternion(model.quaternion);
      model.position.set(pose.x - cockpit.x, CITY_FRAME.height - pose.y - cockpit.y, -75 - cockpit.z);
      return new Box3().setFromObject(model, true);
    };
    const impact = bounds(IMPACT_TIME);
    const overlap = Math.min(impact.max.x, stage.right) - Math.max(impact.min.x, stage.left);
    assert.ok(overlap > stage.width * 0.5, 'the airframe goes across the middle of the frame');
    const last = bounds(BODY_EXIT_TIME);
    assert.ok(last.max.y < CITY_FRAME.height - stage.bottom, 'all geometry is below the visible frame at the cut');
  }
});

test('rotors keep spinning through the approach and coast after impact', () => {
  assert.ok(rotorAngles(1).main > rotorAngles(0.5).main);
  assert.ok(rotorAngles(1).tail < rotorAngles(0.5).tail);
  const before = rotorAngles(IMPACT_TIME);
  const after = rotorAngles(IMPACT_TIME + 0.4);
  assert.ok(after.main > before.main && after.tail < before.tail);
  assert.ok(rotorAngles(IMPACT_TIME + 2).main - after.main < after.main - before.main);
});


test('the crash ignites once at impact and gives way to smoke before the cut', () => {
  for (const time of [0, HIT_TIME, IMPACT_TIME - 0.01, IMPACT_TIME]) {
    const { flash, flame, smoke } = impactBurst(time);
    assert.deepEqual([flash, flame, smoke], [0, 0, 0]);
  }
  assert.ok(impactBurst(IMPACT_TIME + 0.04).flash > 0.9);
  assert.equal(impactBurst(IMPACT_TIME + 0.23).flash, 0);
  assert.ok(impactBurst(IMPACT_TIME + 0.23).flame > 0.9);
  const aftermath = impactBurst(IMPACT_TIME + 1.0);
  assert.equal(aftermath.flame, 0);
  assert.ok(aftermath.smoke > 0.9);
  assert.equal(impactBurst(SHOT_END - 0.05).smoke, 0);
});


test('the home shot holds on the empty city and replays from the opening', () => {
  const period = SHOT_END + REPLAY_PAUSE;
  assert.deepEqual(homeCrashCycle(0), { time: 0, wait: 0 });
  assert.deepEqual(homeCrashCycle(2), { time: 2, wait: 0 });
  const cut = homeCrashCycle(SHOT_END);
  assert.equal(cut.time, SHOT_END);
  assert.ok(Math.abs(cut.wait - REPLAY_PAUSE) < 1e-9);
  assert.deepEqual(homeCrashCycle(period - 0.5), { time: SHOT_END, wait: 0.5 });
  assert.deepEqual(homeCrashCycle(period), { time: 0, wait: 0 });
  assert.deepEqual(homeCrashCycle(period * 2 + 2), { time: 2, wait: 0 });
});

test('the scene consumes preloaded model bytes once and preserves authored PBR layers', async t => {
  const bytes = Uint8Array.from(await readFile(asset)).buffer;
  t.mock.method(globalThis, 'fetch', () => assert.fail('no extra model request after preloading'));
  const parse = GLTFLoader.prototype.parseAsync;
  t.mock.method(GLTFLoader.prototype, 'parseAsync', function (this: GLTFLoader, data: ArrayBuffer, base: string) {
    assert.equal(data, bytes);
    this.register(() => ({ name: 'NodeTextureStub', loadTexture: async () => new Texture() }));
    return parse.call(this, data, base);
  });
  const { model } = await loadHelicopter(new Scene(), new AbortController().signal, bytes);
  const normals = new Set<Texture>();
  model.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    assert.ok(mesh.castShadow && mesh.receiveShadow);
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(mat instanceof MeshStandardMaterial)) continue;
      if (mat.map) {
        assert.ok(mat.roughnessMap && mat.metalnessMap && mat.normalMap);
        normals.add(mat.normalMap);
      } else assert.equal(mat.normalMap, null, 'glass and bare fittings do not inherit paint grain');
    }
  });
  assert.equal(normals.size, 1);
});
