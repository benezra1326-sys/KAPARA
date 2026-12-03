import { useTheme } from '../theme';

/**
 * Colours of the membership and roses pages. They follow the app theme
 * (cream by day, wine by night) like every other screen: white cards, the
 * accent for what is chosen, the garnet pill for the one action.
 */
export function useShopColors() {
  const { c } = useTheme();
  return {
    bg: c.bg, card: c.surface, cardOn: c.surface, line: c.border, text: c.text, muted: c.textMuted, subtle: c.textSubtle,
    /** What is chosen or offered: garnet by day, amber by night. */
    sand: c.accent, sandPressed: c.accentPressed, onSand: c.onAccent,
    /** A soft light behind the one line that answers what the member wanted. */
    wash: c.accentSoft, danger: c.danger,
    /** The one action: the garnet pill. */
    btn: c.primary, btnPressed: c.primaryPressed, onBtn: c.onPrimary,
  };
}
