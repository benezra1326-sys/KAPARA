// Nettoyage d'une photo de profil, octet par octet, sans la décoder.
// Le serveur ne croit jamais le type annoncé par l'app : seul un vrai JPEG passe.
// On reconstruit le fichier en ne gardant que ce qui sert à afficher l'image :
// - EXIF, XMP, position GPS, modèle du téléphone, commentaires, miniatures : supprimés ;
// - tout ce qui suit la fin de l'image (fichier caché collé derrière) : supprimé ;
// - structure invalide, dimensions absurdes : refusé.

export type JpegResult =
  | { ok: true; bytes: Uint8Array; width: number; height: number; removed: string[] }
  | { ok: false; code: 'not_jpeg' | 'corrupt' | 'bad_dimensions' | 'too_large' };

export const JPEG_LIMITS = { maxBytes: 5 * 1024 * 1024, minSide: 64, maxSide: 4096 };

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const KEEP = new Set([0xdb, 0xc4, 0xdd]); // tables de quantification, de Huffman, intervalle de reprise

const ascii = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

/** Segment APPn qu'on garde : en-tête JFIF sans miniature, Adobe (couleurs), profil ICC (couleurs). */
function keepApp(marker: number, seg: Uint8Array): boolean {
  if (marker === 0xe0) return ascii(seg, 4, 5) === 'JFIF\0' && seg.length === 18 && seg[16] === 0 && seg[17] === 0;
  if (marker === 0xee) return ascii(seg, 4, 5) === 'Adobe' && seg.length <= 18;
  if (marker === 0xe2) return ascii(seg, 4, 12) === 'ICC_PROFILE\0' && seg.length <= 256 * 1024;
  return false;
}

export function sanitizeJpeg(input: Uint8Array): JpegResult {
  if (input.length > JPEG_LIMITS.maxBytes) return { ok: false, code: 'too_large' };
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return { ok: false, code: 'not_jpeg' };
  const out: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  const removed: string[] = [];
  let i = 2;
  let frames = 0;
  let scans = 0;
  let width = 0;
  let height = 0;
  let ended = false;

  while (i < input.length) {
    if (input[i] !== 0xff) return { ok: false, code: 'corrupt' };
    while (i < input.length && input[i] === 0xff) i++; // octets de remplissage
    if (i >= input.length) return { ok: false, code: 'corrupt' };
    const marker = input[i++];

    if (marker === 0xd9) { // fin de l'image : on s'arrête, le reste du fichier est jeté
      if (!scans || frames !== 1) return { ok: false, code: 'corrupt' };
      out.push(new Uint8Array([0xff, 0xd9]));
      ended = true;
      if (i < input.length) removed.push(`trailing:${input.length - i}`);
      break;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return { ok: false, code: 'corrupt' };

    if (i + 2 > input.length) return { ok: false, code: 'corrupt' };
    const len = (input[i] << 8) | input[i + 1];
    if (len < 2 || i + len > input.length) return { ok: false, code: 'corrupt' };
    const seg = input.subarray(i - 2, i + len); // FF + marqueur + longueur + données
    i += len;

    if (SOF.has(marker)) {
      if (++frames > 1 || len < 8) return { ok: false, code: 'corrupt' };
      height = (seg[5] << 8) | seg[6];
      width = (seg[7] << 8) | seg[8];
      const comps = seg[9];
      if (comps !== 1 && comps !== 3) return { ok: false, code: 'corrupt' };
      const { minSide, maxSide } = JPEG_LIMITS;
      if (width < minSide || height < minSide || width > maxSide || height > maxSide) return { ok: false, code: 'bad_dimensions' };
      out.push(seg);
    } else if (KEEP.has(marker)) {
      out.push(seg);
    } else if (marker === 0xda) { // début des données de l'image
      if (frames !== 1) return { ok: false, code: 'corrupt' };
      scans++;
      out.push(seg);
      const start = i;
      // Données compressées : jusqu'au prochain marqueur qui n'est ni un 0xFF00 ni une reprise (RSTn).
      while (i < input.length) {
        if (input[i] === 0xff) {
          const n = input[i + 1];
          if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) { i += 2; continue; }
          if (n === 0xff) { i++; continue; }
          break;
        }
        i++;
      }
      if (i >= input.length) return { ok: false, code: 'corrupt' };
      out.push(input.subarray(start, i));
    } else if (marker >= 0xe0 && marker <= 0xef) {
      if (keepApp(marker, seg)) out.push(seg);
      else removed.push(marker === 0xe1 ? (ascii(seg, 4, 4) === 'Exif' ? 'exif' : 'xmp') : `app${marker - 0xe0}`);
    } else if (marker === 0xfe) {
      removed.push('comment');
    } else {
      return { ok: false, code: 'corrupt' }; // marqueur inconnu ou exotique (JPEG-LS, hiérarchique…)
    }
  }
  if (!ended) return { ok: false, code: 'corrupt' };

  const size = out.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(size);
  let o = 0;
  for (const p of out) { bytes.set(p, o); o += p.length; }
  return { ok: true, bytes, width, height, removed };
}
