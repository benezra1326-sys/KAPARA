import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { fonts, hitSlop, layout, palette, radius, shadow, space } from '@kapara/design';
import { DEMO_MODE } from '../api/client';
import { CLOUD } from '../cloud/client';
import { useHasNew } from '../social/seen';
import { useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';
import { useLayout } from './layout';
import { Text } from './Text';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** Tab route name → icon. */
export const TAB_ICONS: Record<string, IconName> = { croises: 'crossed', index: 'forYou', live: 'live', messages: 'messages', moi: 'me' };

/**
 * Main navigation. Phone: a floating dark pill above the safe area, icons
 * only (each tab keeps its name for screen readers), the open tab lit by a
 * cream disc. Tablet: a bar with labels beside icons, centred. Desktop: a
 * sidebar with the wordmark, so pages keep a readable width.
 */
export function AppNav({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const { c, dark } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { bp } = useLayout();
  const sidebar = bp === 'desktop';
  const phone = bp === 'phone';
  const hasNew = useHasNew();

  const items = state.routes.map((route, index) => {
    const { options } = descriptors[route.key]!;
    const label = typeof options.title === 'string' ? options.title : route.name;
    const focused = state.index === index;
    const onPress = () => {
      const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !e.defaultPrevented) navigateToTab(route.key);
    };
    const color = phone ? (focused ? palette.ink : 'rgba(255,246,236,0.62)') : focused ? c.accent : c.textSubtle;
    // A small dot: something new in Messages (a match, a message, a like). Never a number, never pressure.
    const dot = route.name === 'messages' && hasNew;
    const a11y = dot ? `${label}, ${t('nav.newBadge')}` : label;
    const icon = (
      <View>
        <Icon name={TAB_ICONS[route.name] ?? 'sparkle'} size={sidebar ? 22 : 23} color={color} filled={focused} />
        {dot ? <View style={{ position: 'absolute', top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: phone ? palette.amber : c.accent,
          borderWidth: 1.5, borderColor: phone ? (focused ? palette.cream : dark ? palette.wine2 : palette.ink) : c.bg }} /> : null}
      </View>
    );
    if (phone) {
      return (
        <Pressable key={route.key} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={a11y}
          style={({ pressed }) => ({ flex: 1, height: 64, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}>
          <View style={{ width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? palette.cream : 'transparent' }}>
            {icon}
          </View>
        </Pressable>
      );
    }
    return (
      <Pressable key={route.key} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={a11y}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => (sidebar ? {
          minHeight: hitSlop, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, borderRadius: radius.md,
          backgroundColor: focused ? c.accentSoft : hovered || pressed ? c.surface : 'transparent',
        } : {
          flex: 1, minHeight: phone ? 58 : 56, alignItems: 'center', justifyContent: 'center', gap: bp === 'tablet' ? space.sm : 3, paddingTop: phone ? 6 : 0,
          flexDirection: bp === 'tablet' ? 'row' : 'column', opacity: pressed ? 0.7 : 1,
        })}>
        {icon}
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3}
          style={{ color, fontFamily: focused ? fonts.bodySemibold : fonts.bodyMedium, fontSize: sidebar ? 15 : 14, lineHeight: 20 }}>
          {label}
        </Text>
      </Pressable>
    );
  });

  if (sidebar) {
    return (
      <View accessibilityRole="tablist" style={{ width: layout.sidebar, paddingTop: insets.top + space.xxl, paddingBottom: space.xl, paddingHorizontal: space.lg,
        backgroundColor: c.bg, borderRightWidth: 1, borderRightColor: c.border, gap: space.xs }}>
        <View style={{ paddingHorizontal: space.lg, marginBottom: space.xl }}><Logo size={36} header /></View>
        {items}
        <View style={{ flex: 1 }} />
        {DEMO_MODE ? <Text variant="caption" tone="textSubtle" style={{ paddingHorizontal: space.lg }}>{t(CLOUD ? 'cloud.navFooter' : 'nav.demoFooter')}</Text> : null}
      </View>
    );
  }
  if (phone) {
    return (
      <View style={{ backgroundColor: c.bg, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.md) }}>
        <View accessibilityRole="tablist" style={[{ flexDirection: 'row', borderRadius: 34, paddingHorizontal: space.sm,
          backgroundColor: dark ? palette.wine2 : 'rgba(42,20,24,0.94)', borderWidth: dark ? 1 : 0, borderColor: c.border }, shadow.float]}>
          {items}
        </View>
      </View>
    );
  }
  return (
    <View style={{ backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.border, paddingBottom: insets.bottom }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', width: '100%', maxWidth: bp === 'tablet' ? 720 : undefined, alignSelf: 'center' }}>{items}</View>
    </View>
  );
}
