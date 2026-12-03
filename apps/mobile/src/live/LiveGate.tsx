import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import { liveStatus, type LiveGate as Gate } from '../cloud/trust';
import { useTheme } from '../theme';
import { Button, Text } from '../ui';

/**
 * Before the Live deck: Live may be closed (set times at launch, so everyone is
 * there at once), limited to verified profiles, or wait for the profile review.
 * The database enforces the same rules (live_here): this screen only explains them.
 */
export function LiveGate({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const router = useRouter();
  const [g, setG] = useState<Gate | null>(null);
  useFocusEffect(useCallback(() => {
    let on = true;
    const check = () => void liveStatus().then((x) => { if (on) setG(x); });
    check();
    const id = setInterval(check, 60_000);
    return () => { on = false; clearInterval(id); };
  }, []));

  if (!g) return null;
  const when = (iso?: string | null) => iso
    ? new Date(iso).toLocaleString(i18n.language, { weekday: 'long', hour: '2-digit', minute: '2-digit' })
    : null;

  if (g.gate === 'closed' || g.gate === 'verify_required' || g.gate === 'under_review') {
    const key = g.gate === 'closed' ? 'closed' : g.gate === 'verify_required' ? 'verify' : 'review';
    const next = when(g.nextStart);
    return (
      <View style={{ marginHorizontal: space.lg, marginTop: space.md, borderRadius: radius.xl, backgroundColor: c.accent, padding: space.xxl, gap: space.md }}>
        <Text variant="title" style={{ color: c.onAccent }}>{t(`trust.live.${key}Title`)}</Text>
        {g.gate === 'closed' ? (
          <Text variant="heading" style={{ color: c.onAccent }}>{next ? t('trust.live.closedNext', { when: next }) : t('trust.live.closedNone')}</Text>
        ) : null}
        <Text style={{ color: c.onAccent, opacity: 0.88 }}>{t(`trust.live.${key}Body`)}</Text>
        {g.gate === 'verify_required' ? (
          <Button kind="secondary" label={t('trust.live.verifyCta')} onPress={() => router.push('/verify')} />
        ) : null}
      </View>
    );
  }
  return (
    <>
      {g.mode === 'slots' && g.endsAt ? (
        <Text variant="caption" tone="textMuted" style={{ marginHorizontal: space.xl }}>
          {t('trust.live.openUntil', { time: new Date(g.endsAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) })}
        </Text>
      ) : null}
      {children}
    </>
  );
}
