/**
 * Protection des appels vidéo : la décision, sans dépendance (testable).
 *
 * Le modèle (exécuté sur le téléphone, aucune image ne quitte l'appareil)
 * donne pour chaque image une probabilité par classe :
 * Neutral, Drawing, Sexy, Porn, Hentai.
 */
export interface Prediction { className: string; probability: number }

export type Verdict = 'ok' | 'suggestive' | 'explicit';

/** Nudité / acte sexuel : la vidéo est masquée tout de suite. */
export const EXPLICIT = 0.6;
/** Une seule image aussi nette suffit à confirmer (sinon il en faut deux de suite). */
export const EXPLICIT_SURE = 0.85;
/** Très suggestif (sous-vêtements, pose) : flouté, la personne peut choisir d'afficher. */
export const SUGGESTIVE = 0.75;

export function scores(preds: readonly Prediction[]) {
  const p = (name: string) => preds.find((x) => x.className === name)?.probability ?? 0;
  return { explicit: p('Porn') + p('Hentai'), sexy: p('Sexy') };
}

export function judge(preds: readonly Prediction[]): Verdict {
  const s = scores(preds);
  if (s.explicit >= EXPLICIT) return 'explicit';
  if (s.sexy >= SUGGESTIVE || s.explicit + s.sexy >= 0.9) return 'suggestive';
  return 'ok';
}

export interface GuardState {
  /** Ce qu'il faut faire de l'image maintenant. */
  verdict: Verdict;
  /** Contenu sexuel confirmé (deux images de suite, ou une très nette) : sanction et signalement. */
  confirmed: boolean;
}

/**
 * Suit les images successives d'une même vidéo. Masquer est immédiat (une image
 * suffit) ; confirmer, qui coupe la caméra et signale, demande d'être sûr.
 * Une fois confirmé, ça reste confirmé jusqu'à la fin de l'appel.
 */
export class GuardTracker {
  private streak = 0;
  private sure = false;
  private okRun = 0;
  private last: Verdict = 'ok';

  push(preds: readonly Prediction[]): GuardState {
    const v = judge(preds);
    const s = scores(preds);
    if (v === 'explicit') {
      this.streak += 1;
      this.okRun = 0;
      if (this.streak >= 2 || s.explicit >= EXPLICIT_SURE) this.sure = true;
    } else {
      this.streak = 0;
      this.okRun = v === 'ok' ? this.okRun + 1 : 0;
    }
    // Après une image douteuse, il faut deux images propres de suite pour lever le flou.
    const shown: Verdict = v === 'ok' && this.last !== 'ok' && this.okRun < 2 ? this.last : v;
    this.last = shown;
    return { verdict: this.sure ? 'explicit' : shown, confirmed: this.sure };
  }

  get confirmed() { return this.sure; }
}
