import type { Prediction } from './verdict';

/**
 * Web : le modèle de détection tourne dans le navigateur (TensorFlow.js,
 * MobileNetV2 entraîné pour la nudité, ~2,6 Mo servis par l'app elle-même).
 * Les images de la caméra ne quittent jamais l'appareil : rien n'est envoyé,
 * rien n'est enregistré. Chargé seulement au premier appel vidéo.
 */
export interface FrameWatcher {
  /** Analyse l'image actuelle ; null si la vidéo n'a pas encore d'image. */
  check(): Promise<Prediction[] | null>;
  stop(): void;
}

type Model = { classify(img: HTMLCanvasElement, topk?: number): Promise<Prediction[]> };
let model: Promise<Model | null> | null = null;

const SIZE = 224;
const MODEL_URL = '/models/nsfw/';

export function loadModel(): Promise<Model | null> {
  model ??= (async () => {
    try {
      const { createModel } = await import('./engine');
      return (await createModel(MODEL_URL, SIZE)) as unknown as Model;
    } catch {
      model = null; // réessayé au prochain appel
      return null;
    }
  })();
  return model;
}

/** Surveille un flux vidéo (le mien ou celui de l'autre personne). */
export async function watchStream(stream: MediaStream): Promise<FrameWatcher | null> {
  if (typeof document === 'undefined') return null;
  const m = await loadModel();
  if (!m) return null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  // Safari (iPhone) only decodes images for a video that is in the page: tiny and invisible.
  Object.assign(video.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none' });
  document.body.appendChild(video);
  void video.play().catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let stopped = false;
  return {
    async check() {
      if (stopped || !ctx || video.readyState < 2 || !video.videoWidth) return null;
      // Carré central, comme le modèle a été entraîné.
      const w = video.videoWidth, h = video.videoHeight, side = Math.min(w, h);
      ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
      return m.classify(canvas, 5);
    },
    stop() { stopped = true; video.pause(); video.srcObject = null; video.remove(); },
  };
}

export const guardSupported = true;
