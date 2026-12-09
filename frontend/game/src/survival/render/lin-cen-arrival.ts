import Phaser from 'phaser';

const NODE_NAME = 'District17LinCenArrival';
const DURATION = 2.4;
// Logical pixels around her feet, with room for the glow and drifting particles.
const FRAME = { width: 256, height: 296, footX: 128, footY: 262 };

const FRAGMENT = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform vec2 frameSize;
uniform vec2 feet;
uniform float height;
uniform float progress;
varying vec2 outTexCoord;

float hash(vec2 point) {
  vec3 key = fract(vec3(point.xyx) * .1031);
  key += dot(key, key.yzx + 33.33);
  return fract((key.x + key.y) * key.z);
}

vec4 nearbyInk(vec2 uv, vec2 offset) {
  return vec4(
    texture2D(uMainSampler, uv + offset).a,
    texture2D(uMainSampler, uv - offset).a,
    texture2D(uMainSampler, uv + vec2(-offset.x, offset.y)).a,
    texture2D(uMainSampler, uv + vec2(offset.x, -offset.y)).a
  );
}

void main() {
  vec2 p = outTexCoord * frameSize - feet;
  vec4 source = texture2D(uMainSampler, outTexCoord);
  float light = smoothstep(.02, .25, progress) * (1.0 - smoothstep(.53, .98, progress));
  vec3 white = vec3(.84, .96, 1.0);

  // Lead with the original silhouette, then reveal its ink cell by cell from the head down.
  float reveal = smoothstep(.12, .80, progress);
  vec2 cell = floor(p / vec2(4.0, 5.0));
  float descent = clamp(1.0 - p.y / height, 0.0, 1.0);
  float threshold = .26 + .43 * descent + (hash(cell) - .5) * .30;
  float coverage = smoothstep(threshold - .09, threshold + .08, reveal);
  float whiteEdge = (1.0 - smoothstep(threshold + .09, threshold + .39, reveal))
    * (1.0 - smoothstep(.65, .98, progress));
  vec4 figure = vec4(mix(source.rgb, white * source.a, whiteEdge), source.a) * coverage;

  // Sample the sprite's alpha at two distances so the light hugs its actual pose.
  vec4 nearInk = nearbyInk(outTexCoord, vec2(3.5, 4.0) / frameSize);
  vec4 farInk = nearbyInk(outTexCoord, vec2(8.5, 10.0) / frameSize);
  float edge = max(max(nearInk.x, nearInk.y), max(nearInk.z, nearInk.w));
  float halo = dot(nearInk + farInk, vec4(.125));
  float outlineReveal = smoothstep(threshold - .29, threshold - .09, reveal);
  float glow = light * outlineReveal * clamp(.64 * edge + .67 * halo, 0.0, .93);
  vec4 outline = vec4(white * glow, glow);

  // Small glints drift down and out around the figure, with an occasional thin tail.
  vec2 drift = vec2(p.x / (1.0 + progress * .32), p.y + progress * 49.0);
  vec2 grid = drift / vec2(18.0, 23.0);
  vec2 moteCell = floor(grid);
  float seed = hash(moteCell);
  vec2 mote = fract(grid) -
    mix(vec2(.25), vec2(.73), vec2(hash(moteCell + 2.0), hash(moteCell - 4.0)));
  float core = 1.0 - smoothstep(.034, .126, length(mote));
  float tail = (1.0 - smoothstep(.008, .048, abs(mote.x)))
    * smoothstep(-.01, .05, mote.y) * (1.0 - smoothstep(.07, .21, mote.y));
  float around = (1.0 - smoothstep(34.0, 93.0, abs(p.x)))
    * smoothstep(-12.0, 30.0, p.y) * (1.0 - smoothstep(height, height + 50.0, p.y));
  float sparkle = max(core, .40 * tail) * smoothstep(.57, .88, seed) * around * light;
  vec4 particles = vec4(vec3(.90, .97, 1.0) * sparkle, sparkle);
  vec4 litFigure = figure + outline * (1.0 - figure.a);
  gl_FragColor = litFigure + particles * (1.0 - litFigure.a);
}
`;

class ArrivalController extends Phaser.Filters.Controller {
  progress = 0;
  height = 1;
}

class ArrivalNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super(NODE_NAME, manager, undefined, FRAGMENT);
  }

  setupUniforms(controller: ArrivalController): void {
    this.programManager.setUniform('frameSize', [FRAME.width, FRAME.height]);
    this.programManager.setUniform('feet', [FRAME.footX, FRAME.height - FRAME.footY]);
    this.programManager.setUniform('height', controller.height);
    this.programManager.setUniform('progress', controller.progress);
  }
}

type Subject = { group: Phaser.GameObjects.Container; height: number };

/** Render Lin Cen's existing sprite into a small, local filter during her first arrival. */
export class LinCenArrival {
  private seenRun?: number;
  private age = DURATION;
  private playing?: { group: Subject['group']; alpha: number; shader: ArrivalController | null };
  private filter?: { group: Subject['group']; controller: ArrivalController };

  constructor(private readonly scene: Phaser.Scene) {}

  update(run: number | undefined, subject: Subject | undefined, delta: number, motion: boolean): void {
    if (run === undefined || !subject || this.playing && this.playing.group !== subject.group) this.finish();
    if (run === undefined || !subject) return;
    if (run !== this.seenRun) {
      this.finish();
      this.seenRun = run;
      if (!motion) return;
      this.age = 0;
      const { group } = subject;
      this.playing = { group, alpha: group.alpha, shader: this.shaderFor(group) };
    } else {
      this.age = Math.min(DURATION, this.age + delta);
    }
    if (!motion || this.age >= DURATION) this.finish();
    if (!this.playing) return;

    const progress = this.age / DURATION;
    const { shader, group, alpha } = this.playing;
    if (shader) {
      shader.active = true;
      shader.progress = progress;
      shader.height = subject.height;
    } else {
      const opacity = progress * progress * (3 - 2 * progress);
      group.setAlpha(alpha * Math.max(.001, opacity));
    }
  }

  private finish(): void {
    this.age = DURATION;
    if (!this.playing) return;
    const { group, alpha, shader } = this.playing;
    if (shader) shader.active = false;
    else group.setAlpha(alpha);
    this.playing = undefined;
  }

  private shaderFor(group: Subject['group']): ArrivalController | null {
    const renderer = this.scene.game.renderer;
    if (!('gl' in renderer) || !renderer.gl || typeof group.enableFilters !== 'function') return null;
    group.enableFilters();
    if (!group.filterCamera || !group.filters) return null;
    group.filtersFocusContext = false;
    group.focusFiltersOverride(FRAME.footX, FRAME.footY, FRAME.width, FRAME.height);
    if (this.filter?.group === group) return this.filter.controller;
    const nodes = renderer.renderNodes;
    if (!nodes.hasNode(NODE_NAME)) nodes.addNodeConstructor(NODE_NAME, ArrivalNode);
    const controller = new ArrivalController(group.filterCamera, NODE_NAME);
    group.filters.internal.add(controller);
    this.filter = { group, controller };
    return controller;
  }
}
