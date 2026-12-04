import type { Prediction } from './verdict';

/**
 * iPhone / Android (app installée) : la vidéo est affichée par un composant
 * natif, ses images ne sont pas lisibles depuis JavaScript. La détection
 * native (Core ML sur iPhone) est un chantier à part ; en attendant, la vidéo
 * reste voilée au début de l'appel et peut être masquée ou signalée à tout moment.
 */
export interface FrameWatcher { check(): Promise<Prediction[] | null>; stop(): void }
export async function watchStream(_stream: MediaStream): Promise<FrameWatcher | null> { return null; }
export function loadModel() { return Promise.resolve(null); }
export const guardSupported = false;
