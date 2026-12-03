import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { hitSlop, radius, space } from '@kapara/design';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

/**
 * Sign-up: the member ticks that they accept the terms and the community
 * rules (zero tolerance for abusive content), with both texts one tap away.
 * Required by the App Store for apps where members publish photos and messages.
 */
export function TermsConsent({ value, onChange, showError }: { value: boolean; onChange: (v: boolean) => void; showError?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const link = (doc: 'terms' | 'rules') => (
    <Text tone="accent" onPress={() => router.push(`/legal/${doc}`)} accessibilityRole="link"
      style={{ textDecorationLine: 'underline' }}>{t(`terms.${doc}`)}</Text>
  );
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <Pressable onPress={() => onChange(!value)} accessibilityRole="checkbox" accessibilityState={{ checked: value }}
          accessibilityLabel={t('terms.a11y')} hitSlop={12}
          style={{ width: hitSlop, height: hitSlop, alignItems: 'center', justifyContent: 'center', marginTop: -10, marginLeft: -10 }}>
          <View style={{ width: 26, height: 26, borderRadius: radius.sm, borderWidth: 2, borderColor: value ? c.accent : showError ? c.danger : c.textSubtle,
            backgroundColor: value ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {value ? <Icon name="check" size={18} color="#fff" /> : null}
          </View>
        </Pressable>
        <Text style={{ flex: 1 }}>
          {t('terms.before')}{link('terms')}{t('terms.and')}{link('rules')}{t('terms.after')}
        </Text>
      </View>
      {showError && !value ? <Text variant="caption" style={{ color: c.danger }} accessibilityLiveRegion="polite">{t('terms.required')}</Text> : null}
    </View>
  );
}
