import { useEffect, useRef, useState } from 'react';
import { GuardTracker, type GuardState } from './verdict';
import { guardSupported, watchStream } from './classifier';

const EVERY_MS = 600;

export interface StreamGuard extends GuardState {
  /** La détection tourne sur cet appareil (web aujourd'hui). */
  active: boolean;
  /** Au moins une image a été analysée et jugée correcte. */
  checked: boolean;
}

const idle: StreamGuard = { verdict: 'ok', confirmed: false, active: false, checked: false };

/**
 * Analyse un flux vidéo environ deux fois par seconde, sur l'appareil.
 * `onConfirmed` est appelé une seule fois quand un contenu sexuel est confirmé.
 */
export function useStreamGuard(stream: MediaStream | null, enabled: boolean, onConfirmed?: () => void): StreamGuard {
  const [state, setState] = useState<StreamGuard>(idle);
  const cb = useRef(onConfirmed);
  cb.current = onConfirmed;
  const tracker = useRef<GuardTracker | null>(null);
  const fired = useRef(false);

  useEffect(() => {
    if (!guardSupported || !enabled || !stream) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop = () => undefined as void;
    tracker.current ??= new GuardTracker();
    const t = tracker.current;
    (async () => {
      const w = await watchStream(stream);
      if (cancelled) { w?.stop(); return; }
      if (!w) return;
      stop = () => w.stop();
      setState((s) => ({ ...s, active: true }));
      const tick = async () => {
        if (cancelled) return;
        const preds = await w.check().catch(() => null);
        if (cancelled) return;
        if (preds) {
          const g = t.push(preds);
          setState((s) => (s.verdict === g.verdict && s.confirmed === g.confirmed && s.checked ? s
            : { ...g, active: true, checked: true }));
          if (g.confirmed && !fired.current) { fired.current = true; cb.current?.(); }
        }
        timer = setTimeout(tick, EVERY_MS);
      };
      void tick();
    })();
    return () => { cancelled = true; clearTimeout(timer); stop(); };
  }, [stream, enabled]);

  return state;
}
