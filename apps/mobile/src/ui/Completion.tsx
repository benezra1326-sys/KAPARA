import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import { completion } from '../me/completion';
import { useMe } from '../me/store';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

/**
 * "Profil complet à 60 %" and the one thing to do next, so a member never
 * has to guess where to go. Same steps on Moi and in Mon profil.
 */
export function Completion({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const me = useMe();
  const { percent, next } = completion(me);
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.sm }}>
        <Text variant="label">{percent === 100 ? t('complete.done') : t('complete.percent', { percent })}</Text>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={t('complete.percent', { percent })} accessibilityValue={{ min: 0, max: 100, now: percent }}
          style={{ height: 6, borderRadius: 3, backgroundColor: c.border, overflow: 'hidden' }}>
          <View style={{ width: `${percent}%`, height: '100%', borderRadius: 3, backgroundColor: c.accent }} />
        </View>
      </View>
      {next ? (
        <Pressable onPress={() => router.push(next.href)} accessibilityRole="button"
          accessibilityLabel={`${t('complete.next')} : ${t(`complete.step.${next.id}`)}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.md,
            borderRadius: radius.md, backgroundColor: pressed ? c.surfaceAlt : c.accentSoft })}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="overline" tone="textMuted">{t('complete.next')}</Text>
            <Text variant="bodyStrong">{t(`complete.step.${next.id}`)}</Text>
            {!compact ? <Text variant="caption" tone="textMuted">{t(`complete.why.${next.id}`)}</Text> : null}
          </View>
          <Icon name="chevron" size={18} color={c.text} />
        </Pressable>
      ) : null}
    </View>
  );
}
