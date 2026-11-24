import * as THREE from 'three';
import { WebGLRenderer } from 'three';
import type { Camera, Scene } from 'three';

export interface CrashRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly backend: 'webgpu' | 'webgl2';
  resize(): void;
  render(scene: Scene, camera: Camera): void;
  dispose(): void;
}

function configureRenderer(renderer: { outputColorSpace: string; toneMapping: THREE.ToneMapping; toneMappingExposure: number }) {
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
    await renderer.init();
    const backend = renderer.backend;
    // Use the already verified legacy renderer if Three initialized its own
    // WebGL backend instead. A canvas cannot change context type in place.
    if (signal.aborted || !('isWebGPUBackend' in backend && backend.isWebGPUBackend === true)) {
      dispose();
      return;
    }
    const gpuCanvas = canvas;
    gpuCanvas.dataset.renderer = 'webgpu';
    renderer.setClearColor(0x000000, 0);
    configureRenderer(renderer);
    renderer.onDeviceLost = onFailure;
    renderer.onError = onFailure;
    return {
      canvas: gpuCanvas, backend: 'webgpu',
      resize() {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.setSize(gpuCanvas.clientWidth, gpuCanvas.clientHeight, false);
      },
      render: (scene, camera) => { renderer.render(scene, camera); },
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
    return {
      canvas, backend: 'webgl2',
      resize() {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      },
      render: (scene, camera) => { renderer.render(scene, camera); },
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
