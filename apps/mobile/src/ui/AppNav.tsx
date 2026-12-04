import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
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

/** Routes kept out of the bar (none today: Croisés has its own tab again, Avishay 4/12). */
const HIDDEN = new Set<string>();
/** Height the floating phone bar takes at the bottom of the screen. */
export const phoneNavSpace = (bottomInset: number) => space.sm + 62 + Math.max(bottomInset, space.md);

/** Tab route name → icon. */
export const TAB_ICONS: Record<string, IconName> = { croises: 'crossed', index: 'forYou', live: 'live', messages: 'messages', moi: 'me' };

/**
 * Main navigation, five tabs. Phone: a light floating bar with icons and
 * labels; on « Pour toi » it turns to frosted glass over the photo. A small
 * amber line springs to the open tab. Tablet: a bar with labels beside
 * icons, centred. Desktop: a sidebar with the wordmark.
 */
export function AppNav({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const { c, dark } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { bp } = useLayout();
  const sidebar = bp === 'desktop';
  const phone = bp === 'phone';
  const hasNew = useHasNew();

  const current = state.routes[state.index]?.name;
  const visible = state.routes.filter((r) => !HIDDEN.has(r.name));
  const openName = current && HIDDEN.has(current) ? 'index' : current;
  const onPhoto = phone && current === 'index';
  const openIndex = Math.max(0, visible.findIndex((r) => r.name === openName));
  const items = visible.map((route) => {
    const { options } = descriptors[route.key]!;
    const label = typeof options.title === 'string' ? options.title : route.name;
    const focused = route.name === openName;
    const onPress = () => {
      const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (current !== route.name && !e.defaultPrevented) navigateToTab(route.key);
    };
    const color = onPhoto ? (focused ? palette.cream : 'rgba(255,246,236,0.74)') : focused ? c.accent : c.textSubtle;
    // A small dot: something new in Messages (a match, a message, a like). Never a number, never pressure.
    const dot = route.name === 'messages' && hasNew;
    const a11y = dot ? `${label}, ${t('nav.newBadge')}` : label;
    const icon = (
      <View>
        <Icon name={TAB_ICONS[route.name] ?? 'sparkle'} size={sidebar ? 22 : 21} color={color} filled={focused} />
        {dot ? <View style={{ position: 'absolute', top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: onPhoto ? palette.amber : c.accent,
          borderWidth: 1.5, borderColor: onPhoto ? 'transparent' : phone ? c.surface : c.bg }} /> : null}
      </View>
    );
    if (phone) {
      return (
        <Pressable key={route.key} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={a11y}
          style={({ pressed }) => ({ flex: 1, height: 62, alignItems: 'center', justifyContent: 'center', gap: 2, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
          {icon}
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color, fontFamily: focused ? fonts.bodySemibold : fonts.bodyMedium, fontSize: 11, lineHeight: 14 }}>{label}</Text>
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
      <View style={onPhoto ? { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.md) }
        : { backgroundColor: c.bg, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: Math.max(insets.bottom, space.md) }}>
        <View accessibilityRole="tablist" style={[{ flexDirection: 'row', height: 62, borderRadius: 31, paddingHorizontal: space.xs, overflow: 'hidden', borderWidth: 1,
          borderColor: onPhoto ? 'rgba(255,246,236,0.3)' : c.border, backgroundColor: onPhoto ? 'rgba(255,246,236,0.14)' : dark ? palette.wine1 : 'rgba(255,255,255,0.94)' },
          onPhoto ? null : shadow.card]}>
          {onPhoto ? <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} /> : null}
          <Marker index={openIndex} count={visible.length} />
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

/** The small amber line under the open tab; it springs from one tab to the next. */
function Marker({ index, count }: { index: number; count: number }) {
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const x = useSharedValue(-100);
  useEffect(() => {
    if (!w) return;
    const to = (w / count) * (index + 0.5) - 9;
    x.value = reduce || x.value < 0 ? to : withSpring(to, { damping: 18, stiffness: 260 });
  }, [index, count, w]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { marginHorizontal: space.xs }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Animated.View style={[{ position: 'absolute', bottom: 5, width: 18, height: 3, borderRadius: 2, backgroundColor: palette.amber }, style]} />
    </View>
  );
}
