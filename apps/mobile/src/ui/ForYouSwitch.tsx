import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { fonts, palette, space } from '@kapara/design';
import { useTheme } from '../theme';
import { Text } from './Text';

/**
 * « Sélection · Croisés »: the two ways to meet inside « Pour toi » (Croisés
 * no longer has its own tab). Two words, the open one underlined in amber.
 * `onPhoto`: cream type over a photo.
 */
export function ForYouSwitch({ active, onPhoto }: { active: 'selection' | 'crossed'; onPhoto?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const item = (key: 'selection' | 'crossed', label: string, href: '/' | '/croises') => {
    const on = active === key;
    const color = onPhoto ? (on ? palette.cream : 'rgba(255,246,236,0.72)') : on ? c.text : c.textSubtle;
    return (
      <Pressable key={key} onPress={() => { if (!on) router.navigate(href); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
        hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text variant="bodyStrong" style={{ color, fontFamily: on ? fonts.bodySemibold : fonts.bodyMedium }}>{label}</Text>
        <View style={{ height: 2, borderRadius: 1, marginTop: 2, backgroundColor: on ? palette.amber : 'transparent' }} />
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="tablist" accessibilityLabel={t('story.switchA11y')} style={{ flexDirection: 'row', gap: space.lg }}>
      {item('selection', t('story.selection'), '/')}
      {item('crossed', t('tabs.crossed'), '/croises')}
    </View>
  );
}
