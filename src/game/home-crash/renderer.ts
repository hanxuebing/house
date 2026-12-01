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

function openingPixelRatio(): number {
  // The opening is decorative and rendered behind the menu. Keep iPhone/iPad
  // buffers below the memory pressure threshold while retaining full DPR on
  // ordinary desktop displays.
  const platform = `${navigator.platform || ''} ${navigator.userAgent || ''}`;
  const mobileApple = /iPhone|iPad|iPod/.test(platform) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(platform));
  return Math.min(window.devicePixelRatio || 1, mobileApple ? 1.25 : 1.5);
}

function resizeRenderer(renderer: { setPixelRatio: (ratio: number) => void; setSize: (width: number, height: number, updateStyle?: boolean) => void }, canvas: HTMLCanvasElement, state: { width: number; height: number; ratio: number }) {
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  const ratio = openingPixelRatio();
  if (width === state.width && height === state.height && ratio === state.ratio) return false;
  if (ratio !== state.ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  state.width = width; state.height = height; state.ratio = ratio;
  return true;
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
    const size = { width: 0, height: 0, ratio: 0 };
    gpuCanvas.dataset.renderer = 'webgpu';
    renderer.setClearColor(0x000000, 0);
    configureRenderer(renderer);
    renderer.onDeviceLost = onFailure;
    renderer.onError = onFailure;
    return {
      canvas: gpuCanvas, backend: 'webgpu',
      resize() {
        resizeRenderer(renderer, gpuCanvas, size);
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
    const size = { width: 0, height: 0, ratio: 0 };
    canvas.dataset.renderer = 'webgl2';
    renderer.setClearColor(0x000000, 0);
    configureRenderer(renderer);
    canvas.addEventListener('webglcontextlost', onFailure);
    return {
      canvas, backend: 'webgl2',
      resize() {
        resizeRenderer(renderer, canvas, size);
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
