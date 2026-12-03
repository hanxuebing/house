import * as THREE from 'three';
import { WebGLRenderer } from 'three';
import type { Camera, Scene } from 'three';
import { untilAbort, waitForWebGLFrame } from './gpu-ready';

export interface CrashRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly backend: 'webgpu' | 'webgl2';
  resize(): void;
  render(scene: Scene, camera: Camera): void;
  waitForFrame(signal: AbortSignal): Promise<void>;
  dispose(): void;
}

function configureRenderer(renderer: Pick<WebGLRenderer, 'outputColorSpace' | 'toneMapping' | 'toneMappingExposure'> & { shadowMap: { enabled: boolean } }) {
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
}

function newCanvas(layer: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.className = 'home-crash-canvas';
  layer.append(canvas);
  return canvas;
}

export async function createWebGPUCrashRenderer(layer: HTMLElement, signal: AbortSignal, onFailure: () => void): Promise<CrashRenderer | undefined> {
  if (!('gpu' in navigator) || !navigator.gpu || signal.aborted) return;
  let canvas: HTMLCanvasElement | undefined;
  let release: (() => void) | undefined;
  try {
    const { WebGPURenderer } = await import('three/webgpu');
    if (signal.aborted) return;
    canvas = newCanvas(layer);
    const renderer = new WebGPURenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    const dispose = release = () => { void renderer.dispose().catch(() => {}); canvas?.remove(); };
    await untilAbort(renderer.init(), signal);
    const backend = renderer.backend;
    // Use the already verified legacy renderer if Three initialized its own
    // WebGL backend instead. A canvas cannot change context type in place.
    if (signal.aborted || !('isWebGPUBackend' in backend && backend.isWebGPUBackend === true)) {
      dispose();
      return;
    }
    // Three exposes the initialized device on WebGPUBackend, not on WebGPURenderer.
    const { device } = backend as typeof backend & { device: { queue: { onSubmittedWorkDone(): Promise<void> } } };
    const gpuCanvas = canvas;
    gpuCanvas.dataset.renderer = 'webgpu';
    renderer.setClearColor(0x000000, 0);
    configureRenderer(renderer);
    renderer.onDeviceLost = onFailure;
    renderer.onError = onFailure;
    let lastWidth = -1;
    let lastHeight = -1;
    let lastPixelRatio = -1;
    return {
      canvas: gpuCanvas, backend: 'webgpu',
      resize() {
        const width = gpuCanvas.clientWidth;
        const height = gpuCanvas.clientHeight;
        const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
        if (width === lastWidth && height === lastHeight && pixelRatio === lastPixelRatio) return;
        lastWidth = width;
        lastHeight = height;
        lastPixelRatio = pixelRatio;
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
      },
      render: (scene, camera) => { renderer.render(scene, camera); },
      waitForFrame: signal => untilAbort(device.queue.onSubmittedWorkDone(), signal),
      dispose() { renderer.onDeviceLost = renderer.onError = () => {}; dispose(); },
    };
  } catch {
    release?.();
    canvas?.remove();
  }
}

export function createWebGLCrashRenderer(layer: HTMLElement, onFailure: () => void): CrashRenderer | undefined {
  const canvas = newCanvas(layer);
  let context: WebGL2RenderingContext | null = null;
  try {
    context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!context) { canvas.remove(); return; }
    const gl = context;
    const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
    canvas.dataset.renderer = 'webgl2';
    renderer.setClearColor(0x000000, 0);
    configureRenderer(renderer);
    canvas.addEventListener('webglcontextlost', onFailure);
    let lastWidth = -1;
    let lastHeight = -1;
    let lastPixelRatio = -1;
    return {
      canvas, backend: 'webgl2',
      resize() {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
        if (width === lastWidth && height === lastHeight && pixelRatio === lastPixelRatio) return;
        lastWidth = width;
        lastHeight = height;
        lastPixelRatio = pixelRatio;
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
      },
      render: (scene, camera) => { renderer.render(scene, camera); },
      waitForFrame: signal => waitForWebGLFrame(gl, signal),
      dispose() {
        canvas.removeEventListener('webglcontextlost', onFailure);
        renderer.dispose();
        if (!gl.isContextLost()) renderer.forceContextLoss();
        canvas.remove();
      },
    };
  } catch {
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  }
}
