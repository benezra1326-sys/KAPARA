import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Platform, Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, hitSlop, palette, radius, shadow, space } from '@kapara/design';
import { useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Kind = 'primary' | 'accent' | 'secondary' | 'ghost' | 'onColor' | 'onColorGhost';

/**
 * One button for the whole app. Primary = the one action of a screen (garnet pill);
 * accent = an action toward a person (react): garnet too;
 * secondary = an alternative of equal standing; ghost = a quiet link.
 * onColor / onColorGhost: on a coloured ground (the welcome glow): a cream
 * pill with a garnet label, or a cream label alone.
 * Hover and focus are visible on the web; press feedback is a slight scale.
 */
export function Button({ label, kind = 'primary', loading, onPress, icon, style, ...rest }: Omit<PressableProps, 'style'> & {
  label: string; kind?: Kind; loading?: boolean; icon?: IconName; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const solid = kind === 'primary' || kind === 'accent';
  // Both solid kinds wear the garnet signature, in either theme.
  const onColor = kind === 'onColor';
  const bg = solid ? c.primary : onColor ? palette.cream : 'transparent';
  const pressedBg = c.primaryPressed;
  const fg = solid ? c.onPrimary : onColor ? palette.grenat : kind === 'onColorGhost' ? palette.cream : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: loading, disabled: rest.disabled ?? undefined }}
      onPress={(e) => { if (Platform.OS !== 'web') void Haptics.selectionAsync(); onPress?.(e); }}
      style={(state) => {
        const { pressed, hovered, focused } = state as typeof state & { hovered?: boolean; focused?: boolean };
        return [{
          minHeight: hitSlop + 4, borderRadius: radius.pill, paddingHorizontal: space.xl, justifyContent: 'center', alignItems: 'center',
          flexDirection: 'row', gap: space.sm,
          // Secondary: a white pill that floats on the cream ground (no outline box).
          backgroundColor: solid ? (pressed || hovered ? pressedBg : bg) : onColor ? (pressed || hovered ? '#FFFFFF' : bg) : kind === 'onColorGhost' ? (pressed || hovered ? 'rgba(255,246,236,0.12)' : bg) : kind === 'secondary' ? (pressed || hovered ? c.surfaceAlt : c.surface) : (pressed || hovered) ? c.surfaceAlt : bg,
          borderWidth: kind === 'secondary' ? 1 : 0, borderColor: c.border,
          opacity: rest.disabled ? 0.5 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
          ...(solid ? shadow.card : null),
          ...(Platform.OS === 'web' ? { transitionDuration: '160ms', transitionProperty: 'background-color, transform', outlineStyle: focused ? 'solid' : 'none', outlineWidth: 2, outlineColor: c.accent, outlineOffset: 2 } as object : {}),
        }, style];
      }}
      {...rest}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon ? <View><Icon name={icon} size={20} color={fg} /></View> : null}
          <Text variant="label" style={{ color: fg, fontFamily: fonts.bodySemibold, fontSize: 16, letterSpacing: -0.1 }} numberOfLines={1}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}
