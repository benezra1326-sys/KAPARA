import { useEffect } from 'react';

type SC = typeof import('expo-screen-capture');
let mod: SC | null | undefined;
function load(): SC | null {
  if (mod !== undefined) return mod;
  try { mod = require('expo-screen-capture') as SC; } catch { mod = null; }
  return mod;
}

/**
 * Captures d'écran interdites dans toute l'app (Avishay, 04/12) : les profils,
 * les messages et les appels vidéo ne peuvent pas être photographiés.
 * iPhone (iOS 13+) : la capture et l'enregistrement d'écran sortent noirs ;
 * l'aperçu dans le sélecteur d'apps est flouté. Android : capture bloquée par le système.
 */
export function NoScreenshots() {
  useEffect(() => {
    const sc = load();
    if (!sc) return;
    void sc.preventScreenCaptureAsync('ziv').catch(() => undefined);
    void sc.enableAppSwitcherProtectionAsync?.(0.9).catch(() => undefined);
    return () => { void sc.allowScreenCaptureAsync('ziv').catch(() => undefined); };
  }, []);
  return null;
}
