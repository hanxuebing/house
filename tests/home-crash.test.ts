import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CITY_FRAME, BODY_EXIT_TIME, HIT_TIME, IMPACT_TIME, SHOT_END, cityCrop, crashStage, flightPose, rotorAngles } from '../src/game/home-crash/choreography';

const asset = new URL('../public/survival/assets/home-crash/utility-helicopter.glb', import.meta.url);

test('the Blender export includes usable rotor pivots without studio objects or external files', async () => {
  const file = await readFile(asset);
  assert.ok(file.byteLength < 250_000, 'keep the optional home asset small');
  const bytes = Uint8Array.from(file).buffer;
  const { scene, cameras, animations } = await new GLTFLoader().parseAsync(bytes, '');
  assert.equal(cameras.length, 0);
  assert.equal(animations.length, 0);
  const main = scene.getObjectByName('MainRotor');
  const tail = scene.getObjectByName('TailRotor');
  const root = scene.getObjectByName('UtilityHelicopter');
  assert.ok(main && tail && root);
  assert.equal(main.parent, root);
  assert.equal(tail.parent, root);
  assert.ok(main.children.length >= 4);
  assert.ok(tail.children.length >= 3);
  const mainPosition = main.getWorldPosition(new Vector3());
  assert.ok(Math.abs(mainPosition.x) < 0.3 && mainPosition.y > 1 && Math.abs(mainPosition.z) < 0.1);
  const tailPosition = tail.getWorldPosition(new Vector3());
  assert.ok(tailPosition.x > 3.5 && tailPosition.y > 0.8);
  const size = new Box3().setFromObject(root).getSize(new Vector3());
  assert.ok(size.x > 6 && size.z > 6 && size.y < 3, 'the exported model is Y-up');
  let triangles = 0;
  root.traverse(node => {
    if (node instanceof Mesh) triangles += (node.geometry.index?.count ?? node.geometry.attributes.position!.count) / 3;
  });
  assert.ok(triangles > 500 && triangles < 10_000, 'retain the low-poly silhouette');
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
  const { scene: model } = await new GLTFLoader().parseAsync(bytes, '');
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
