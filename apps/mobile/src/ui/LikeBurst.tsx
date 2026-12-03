import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { palette } from '@kapara/design';
import { Icon } from './Icon';

/**
 * The heart that blooms over a photo when it is liked (double-tap or heart):
 * a short spring, an amber ring of light that opens out, a light tap on the
 * phone, then it fades. Purely visual:
 * the confirmation that counts is the line under the page.
 * Bump `play` (1, 2, 3…) to play it again.
 */
export function LikeBurst({ play, size = 104 }: { play: number; size?: number }) {
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);
  // The light: an amber ring that opens out behind the heart and fades.
  const ring = useSharedValue(0);
  const ringOpacity = useSharedValue(0);
  useEffect(() => {
    if (!play) return;
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    scale.value = 0.3;
    opacity.value = 1;
    scale.value = withSequence(withSpring(1.12, { damping: 9, stiffness: 240 }), withTiming(1, { duration: 140 }));
    opacity.value = withDelay(560, withTiming(0, { duration: 280 }));
    ring.value = 0.4; ringOpacity.value = 0.9;
    ring.value = withTiming(1.9, { duration: 620 });
    ringOpacity.value = withTiming(0, { duration: 620 });
  }, [play]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ringOpacity.value, transform: [{ scale: ring.value }] }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: size * 0.08, borderColor: palette.amber, opacity: 0 }, ringStyle]} />
      <Animated.View style={[{ width: size + 12, height: size + 12, alignItems: 'center', justifyContent: 'center', opacity: 0 }, style]}>
        <View style={{ position: 'absolute' }}><Icon name="heart" size={size + 12} color="#FFFFFF" filled /></View>
        {/* Positioned too, so it paints over the white outline on the web as on phones. */}
        <View style={{ position: 'absolute' }}><Icon name="heart" size={size} color={palette.grenatLift} filled /></View>
      </Animated.View>
    </View>
  );
}

/**
 * One tap opens, two taps like. The single tap waits a moment to be sure
 * no second one follows (the same short delay as Instagram's double-tap).
 */
export function useTaps(onSingle?: () => void, onDouble?: () => void) {
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return () => {
    const now = Date.now();
    if (onDouble && now - last.current < 300) {
      clearTimeout(timer.current);
      last.current = 0;
      onDouble();
      return;
    }
    last.current = now;
    if (!onDouble) { onSingle?.(); return; }
    clearTimeout(timer.current);
    if (onSingle) timer.current = setTimeout(onSingle, 280);
  };
}
