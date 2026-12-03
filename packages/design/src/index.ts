/**
 * ZIV design tokens. Platform-agnostic (plain numbers/strings) so the
 * mobile app, a future web app and email templates share one source.
 *
 * Direction "Éclat" (Avishay's choice, 3 Dec 2026). "Ziv" means radiance,
 * light, in Hebrew: the brand is a warm light, like Shabbat candles.
 * - Light "Éclat": warm cream ground, white cards that float on a soft glow,
 *   garnet for the main action and a like, amber for the light (halos,
 *   highlights, "your turn").
 * - Dark "Éclat de nuit": a deep wine-black, cream type, amber as the light.
 * Titles in Gabarito (round, confident), text in Instrument Sans; Hebrew gets
 * Heebo. Photos are large and their colour spills around them.
 * Never: the four-point AI sparkle, tracked small capitals, pink boxes.
 * Every text tone passes WCAG AA (4.5:1) on `bg`, `surface` and `surfaceAlt`
 * (checked: docs/design-system.md).
 */
export const palette = {
  /** The signature: deep garnet. Cream on it = 8.3:1. */
  grenat: '#8C1D3C',
  grenatPressed: '#73162F',
  /** Garnet lifted for fills on the night ground (cream on it = 6.2:1). */
  grenatLift: '#A8304D',
  /** A brighter garnet for the like button's light side. */
  grenatGlow: '#D4466A',
  /** The light: candle amber. Night ground on it = 9.4:1. */
  amber: '#F2A65A',
  amberSoft: '#F5B97A',
  /** Amber as text on cream (5.7:1). */
  amberInk: '#A3461C',
  /** Amber wash behind chips, "your turn" and selected rows. */
  amberWash: '#FDE6CC',
  amberNight: '#3A2116',
  // Éclat (light)
  cream: '#FFF6EC',
  white: '#FFFFFF',
  sand: '#FBEBDA',
  sandLine: '#F0DECA',
  ink: '#2A1418',
  inkSoft: '#5E4342',
  inkFaint: '#73585A',
  // Éclat de nuit (dark)
  wine0: '#1A0D11',
  wine1: '#25141A',
  wine2: '#311B22',
  wineLine: '#46272F',
  creamInk: '#FFF1E4',
  creamSoft: '#E3CBBF',
  dusk: '#B89A90',
  // Status
  green: '#1F6B45',
  greenSoft: '#86D3A4',
  red: '#B42318',
  redSoft: '#FF8A7A',
  /** Calls stay dark whatever the theme (video first). */
  night: '#140A0D',
  // Former names kept so existing screens (calls, premium) follow the new palette.
  grenatRose: '#F5B97A',
  grenatNight: '#3A2116',
  ivory: '#FFF6EC',
  linen: '#FBEBDA',
  parchment: '#F6E2CC',
  aubergine: '#1A0D11',
  plum: '#25141A',
  plumHigh: '#311B22',
  plumLine: '#46272F',
  mauve: '#B89A90',
} as const;

export const colors = {
  /** "Éclat": cream ground, white floating cards, garnet actions, amber light. */
  light: {
    bg: palette.cream, surface: palette.white, surfaceAlt: palette.sand, border: palette.sandLine,
    text: palette.ink, textMuted: palette.inkSoft, textSubtle: palette.inkFaint,
    /** Actions toward a person (like) and garnet text. */
    accent: palette.grenat, accentPressed: palette.grenatPressed, accentSoft: palette.amberWash,
    /** The one main action of a screen: garnet pill, cream label. */
    primary: palette.grenat, primaryPressed: palette.grenatPressed, onPrimary: palette.cream,
    /** The light: reasons, "your turn", small highlights. */
    highlight: palette.amberInk, live: palette.green, danger: palette.red, onAccent: palette.cream,
    /** Warm glow colour behind photos and the like button. */
    glow: palette.amber,
  },
  /** "Éclat de nuit": deep wine-black, cream type, amber light. */
  dark: {
    bg: palette.wine0, surface: palette.wine1, surfaceAlt: palette.wine2, border: palette.wineLine,
    text: palette.creamInk, textMuted: palette.creamSoft, textSubtle: palette.dusk,
    accent: palette.amber, accentPressed: palette.amberSoft, accentSoft: palette.amberNight,
    primary: palette.grenatLift, primaryPressed: palette.grenat, onPrimary: palette.cream,
    highlight: palette.amber, live: palette.greenSoft, danger: palette.redSoft, onAccent: palette.wine0,
    glow: palette.grenatGlow,
  },
} as const;
export type ColorScheme = keyof typeof colors;
export type ThemeColors = { [K in keyof typeof colors.light]: string };
/** Cream by default; members can switch to the night look in Moi. */
export const DEFAULT_SCHEME: ColorScheme = 'light';

export const fonts = {
  display: 'Gabarito_800ExtraBold',
  displayItalic: 'Gabarito_700Bold',
  displayRegular: 'Gabarito_700Bold',
  displayMedium: 'Gabarito_500Medium',
  body: 'InstrumentSans_400Regular',
  bodyMedium: 'InstrumentSans_500Medium',
  bodySemibold: 'InstrumentSans_600SemiBold',
} as const;

/** Hebrew: Gabarito and Instrument Sans have no Hebrew glyphs; Heebo carries both roles. */
export const hebrewFonts: Record<string, string> = {
  Gabarito_800ExtraBold: 'Heebo_800ExtraBold',
  Gabarito_700Bold: 'Heebo_700Bold',
  Gabarito_500Medium: 'Heebo_500Medium',
  InstrumentSans_400Regular: 'Heebo_400Regular',
  InstrumentSans_500Medium: 'Heebo_500Medium',
  InstrumentSans_600SemiBold: 'Heebo_600SemiBold',
};

/**
 * Type scale (pt). Components must allow Dynamic Type / font scaling.
 * Confident round titles, tight tracking; a readable 16 pt sans for
 * everything you read or press. No tracked capitals anywhere.
 */
export const type = {
  hero: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, letterSpacing: -1.4 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, letterSpacing: -1 },
  heading: { fontFamily: fonts.displayRegular, fontSize: 21, lineHeight: 27, letterSpacing: -0.4 },
  /** A member's own words (answers to questions): large, warm, medium weight. */
  quote: { fontFamily: fonts.displayMedium, fontSize: 23, lineHeight: 30, letterSpacing: -0.4 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, letterSpacing: -0.1 },
  bodyStrong: { fontFamily: fonts.bodyMedium, fontSize: 16, lineHeight: 24, letterSpacing: -0.1 },
  label: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 20, letterSpacing: -0.05 },
  caption: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  /** Small section label: bold, sentence case (no tracked capitals). */
  overline: { fontFamily: fonts.displayRegular, fontSize: 15, lineHeight: 20, letterSpacing: -0.2 },
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
/** Generous and soft: cards 24, photo cards 32, controls pill-shaped. */
export const radius = { sm: 10, md: 14, lg: 24, xl: 32, pill: 999 } as const;

/**
 * Responsive layout. The web demo is a real web app: phones get one column
 * and a bottom bar, tablets more air, desktops a sidebar and readable widths.
 */
export const breakpoints = { tablet: 640, desktop: 1024 } as const;
export const layout = {
  /** Max width of reading content (forms, lists, settings). */
  readable: 680,
  /** Max width of richer pages (profile with photo column, grids). */
  wide: 1080,
  /** Desktop sidebar width. */
  sidebar: 248,
  /** Horizontal page gutter per breakpoint. */
  gutter: { phone: 16, tablet: 28, desktop: 40 },
} as const;
export const motion = {
  /** One motion language (warm and lively, a soft spring on what you touch): 160 / 240 / 400 ms. */
  fast: 160, base: 240, slow: 400,
  spring: { damping: 18, stiffness: 180, mass: 1 },
} as const;
/** Minimum hit target (iOS HIG 44pt, Material 48dp). */
export const hitSlop = 48;

export const shadow = {
  /** Warm, garnet-tinted: cards seem lit from above, not grey-shadowed. */
  card: { shadowColor: '#8C1D3C', shadowOpacity: 0.09, shadowRadius: 22, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  float: { shadowColor: '#8C1D3C', shadowOpacity: 0.18, shadowRadius: 30, shadowOffset: { width: 0, height: 14 }, elevation: 6 },
  /** The amber halo around the like button and the logo. */
  glow: { shadowColor: '#F2A65A', shadowOpacity: 0.75, shadowRadius: 26, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
} as const;
