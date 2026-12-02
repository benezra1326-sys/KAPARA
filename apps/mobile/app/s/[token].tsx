import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { REGIONS } from '@kapara/config';
import { space } from '@kapara/design';
import { useAuthStatus } from '../../src/account';
import { useMe } from '../../src/me/store';
import { openShare, pendingShare, previewShare } from '../../src/social/share';
import { useTheme } from '../../src/theme';
import { BrandMark, Button, EmptyState, Screen, Text } from '../../src/ui';

/**
 * A profile shared by a friend ("Partager ce profil").
 * Signed out: first names and city only, then create a profile (or sign in);
 * the link is kept and reopened once the profile is ready.
 * Signed in: straight to the profile, or a plain reason why not.
 */
export default function SharedProfile() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const status = useAuthStatus();
  const onboarded = useMe((s) => s.onboarded);
  if (!token || status === 'loading') return null;
  if (status === 'signedOut') return <SignedOut token={token} />;
  if (!onboarded) return <Later token={token} />;
  return <SignedIn token={token} />;
}

/** Signed in but the profile is not finished: keep the link, finish first (the tabs reopen it). */
function Later({ token }: { token: string }) {
  useEffect(() => { void pendingShare.set(token).then(() => router.replace('/')); }, [token]);
  return null;
}

function SignedOut({ token }: { token: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['share-preview', token], queryFn: () => previewShare(token) });
  useEffect(() => { void pendingShare.set(token); }, [token]);
  const go = (intent: 'create' | 'signin') => router.replace({ pathname: '/onboarding', params: { intent } });

  if (q.isLoading) return <Screen><ActivityIndicator color={c.accent} style={{ marginTop: space.xxxl }} accessibilityLabel={t('common.loading')} /></Screen>;
  const p = q.data;
  if (!p || p.status !== 'ok') {
    return (
      <Screen>
        <EmptyState title={t('share.unavailableTitle')} body={t('share.unavailableBody')} action={{ label: t('share.discover'), onPress: () => go('create') }} />
      </Screen>
    );
  }
  const city = REGIONS.find((r) => r.code === p.regionCode)?.city;
  return (
    <Screen>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.xxl, gap: space.lg, alignItems: 'center' }}>
        <BrandMark size={56} />
        <Text variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {p.sharedBy ? t('share.inviteTitle', { by: p.sharedBy, name: p.firstName }) : t('share.inviteTitleAnon', { name: p.firstName })}
        </Text>
        {city ? <Text tone="textMuted" style={{ textAlign: 'center' }}>{t('share.inviteCity', { name: p.firstName, city })}</Text> : null}
        <Text tone="textMuted" style={{ textAlign: 'center' }}>{t('share.inviteBody', { name: p.firstName })}</Text>
        <View style={{ alignSelf: 'stretch', gap: space.sm, marginTop: space.lg }}>
          <Button label={t('entry.create')} onPress={() => go('create')} />
          <Button kind="secondary" label={t('entry.haveAccount')} onPress={() => go('signin')} />
        </View>
        <Text variant="caption" tone="textSubtle" style={{ textAlign: 'center' }}>{t('share.privacy')}</Text>
      </View>
    </Screen>
  );
}

function SignedIn({ token }: { token: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useQuery({ queryKey: ['share-open', token], queryFn: () => openShare(token), staleTime: 0 });
  const r = q.data;
  useEffect(() => {
    if (!r) return;
    void pendingShare.set(null);
    if (r.status === 'ok') router.replace({ pathname: '/profile/[id]', params: { id: r.id, from: 'share', by: r.sharedBy ?? '' } });
  }, [r]);
  const home = { label: t('share.goForYou'), onPress: () => router.replace('/') };

  if (q.isLoading || r?.status === 'ok') return <Screen><ActivityIndicator color={c.accent} style={{ marginTop: space.xxxl }} accessibilityLabel={t('common.loading')} /></Screen>;
  if (q.isError) return <Screen back="close"><EmptyState title={t('pick.errorTitle')} body={t('common.offline')} action={{ label: t('common.retry'), onPress: () => void q.refetch() }} /></Screen>;
  if (r?.status === 'not_seeking') return <Screen back="close"><EmptyState title={t('share.notSeekingTitle')} body={t('share.notSeekingBody', { name: r.firstName })} action={home} /></Screen>;
  if (r?.status === 'self') return <Screen back="close"><EmptyState title={t('share.selfTitle')} body={r.sharedBy ? t('share.selfBody', { by: r.sharedBy }) : t('share.selfBodyAnon')} action={home} /></Screen>;
  return <Screen back="close"><EmptyState title={t('share.unavailableTitle')} body={t('share.unavailableBody')} action={home} /></Screen>;
}
