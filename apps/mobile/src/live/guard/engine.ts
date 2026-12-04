/**
 * Web only, loaded on demand by classifier.ts in a separate download (~2,6 Mo)
 * the first time a video call starts: TensorFlow.js + the NSFWJS model loader.
 */
import * as tf from '@tensorflow/tfjs';
import { load } from 'nsfwjs/core';

export async function createModel(url: string, size: number) {
  tf.enableProdMode();
  if (!(await tf.setBackend('webgl').catch(() => false))) await tf.setBackend('cpu');
  await tf.ready();
  return load(url, { size });
}
