import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { hitSlop, palette, space } from '@kapara/design';
import { meStore } from '../me/store';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Text } from '../ui/Text';
import { Avatar } from './ui';

/**
 * "C'est réciproque": two people liked each other. The strongest moment of the
 * app gets its own screen (both photos, one way to write), instead of a line of
 * text. Shown by showMatch() from wherever the like was sent; <MatchHost /> once at the root.
 */
export interface Match { name: string; photoUrl?: string | null; conversationId?: string }
let current: Match | null = null;
const listeners = new Set<() => void>();
const set = (m: Match | null) => { current = m; listeners.forEach((l) => l()); };
export const showMatch = (m: Match) => set(m);

export function MatchHost() {
  const { t } = useTranslation();
  const m = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current, () => null);
  if (!m) return null;
  const mine = meStore.get().photos.find((p) => !p.status)?.url ?? null;
  const write = () => {
    set(null);
    if (m.conversationId) router.push({ pathname: '/conversation/[id]', params: { id: m.conversationId } });
    else router.push('/messages');
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => set(null)} statusBarTranslucent>
      <Animated.View entering={FadeIn.duration(250)} accessibilityViewIsModal accessibilityLiveRegion="polite"
        style={{ flex: 1, backgroundColor: 'rgba(26,17,24,0.92)', alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.xl }}>
        <Animated.View entering={ZoomIn.springify().damping(14)} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ borderRadius: 60, borderWidth: 3, borderColor: palette.night }}><Avatar uri={mine} name={meStore.get().firstName || '·'} size={108} /></View>
          <View style={{ marginLeft: -24, borderRadius: 60, borderWidth: 3, borderColor: palette.night }}><Avatar uri={m.photoUrl ?? null} name={m.name} size={108} /></View>
        </Animated.View>
        <Icon name="heart" size={28} color="#F2A7B8" filled />
        <View style={{ gap: space.sm, alignItems: 'center', maxWidth: 420 }}>
          <Text variant="title" style={{ color: '#FFF8F2', textAlign: 'center' }} accessibilityRole="header">{t('match.title')}</Text>
          <Text style={{ color: '#E9DCD6', textAlign: 'center' }}>{t('match.body', { name: m.name })}</Text>
        </View>
        <View style={{ gap: space.sm, width: '100%', maxWidth: 420 }}>
          <Button label={t('match.write', { name: m.name })} icon="messages" onPress={write} />
          <Pressable onPress={() => set(null)} accessibilityRole="button" style={{ minHeight: hitSlop, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="label" style={{ color: '#E9DCD6' }}>{t('match.later')}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}
