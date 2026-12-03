import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import { useProfile } from '../../src/api/hooks';
import { useMe } from '../../src/me/store';
import { passLike, useLikesInbox } from '../../src/premium/store';
import { useQueryClient } from '@tanstack/react-query';
import { likedItem } from '../../src/social/liked';
import { useTheme } from '../../src/theme';
import { LikedItemQuote } from '../../src/ui/LikedItem';
import { Button, EmptyState, Screen, Text } from '../../src/ui';
import { ProfileCard } from '../../src/ui/ProfileCard';
import { PhotoViewer } from '../../src/ui/PhotoViewer';
import { ReactSheet, type ReactSheetTarget } from '../../src/ui/ReactSheet';
import { ShareProfileButton } from '../../src/social/ShareButton';
import { DirectMessage } from '../../src/ui/DirectMessage';
import { AfterLikeBar, sentNotice, useQuickLike } from '../../src/social/QuickLike';

/** Full profile, opened from Croisés, Live, messages or an introduction. */
export default function Profile() {
  const { id, from, by } = useLocalSearchParams<{ id: string; from?: string; by?: string }>();
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useProfile(id);
  const [target, setTarget] = useState<ReactSheetTarget | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Opened from "Who noticed you": what this person liked of mine, quoted on top.
  const inbox = useLikesInbox();
  const me = useMe();
  // A photo is liked in one gesture; a match is said on top, a plain like by the line at the bottom.
  const quick = useQuickLike((matched, prof) => { setViewing(null); if (matched) setNotice(sentNotice(t, prof, true)); });
  const theirLike = from === 'like' ? inbox.data?.items.find((it) => it.from.id === id) : undefined;
  const qc = useQueryClient();
  const [passing, setPassing] = useState(false);
  // "Pas pour moi": the like leaves my list (the next one shows on the free plan); they are not told.
  const pass = () => {
    setPassing(true);
    void passLike(id).then(() => qc.invalidateQueries({ queryKey: ['likes-inbox'] }))
      .then(() => (router.canGoBack() ? router.back() : router.replace('/likes')), () => setPassing(false));
  };

  if (q.isLoading) return <Screen back="close"><ActivityIndicator color={c.accent} style={{ marginTop: space.xxxl }} accessibilityLabel={t('common.loading')} /></Screen>;
  if (q.isError) return <Screen back="close"><EmptyState title={t('pick.errorTitle')} body={t('common.offline')} action={{ label: t('common.retry'), onPress: () => void q.refetch() }} /></Screen>;
  const p = q.data;
  if (!p) return <Screen back="close"><EmptyState title={t('profile.notFound')} body={t('profile.notFoundBody')} /></Screen>;

  return (
    <Screen back="close" width="wide"
      footer={quick.after || quick.error ? <AfterLikeBar after={quick.after} error={quick.error} onDismiss={quick.dismiss} /> : undefined}>
      {notice ? <View style={{ marginHorizontal: space.xl, marginBottom: space.lg }} accessibilityLiveRegion="polite"><Text variant="label" tone="live">{notice}</Text></View> : null}
      {theirLike && !notice ? (
        <View style={{ marginHorizontal: space.lg, marginBottom: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.lg, backgroundColor: c.accentSoft }}>
          <LikedItemQuote mine item={likedItem(theirLike.target, me)} comment={theirLike.comment}
            label={theirLike.target?.kind === 'photo' ? t('liked.nameLikedPhoto', { name: p.firstName }) : theirLike.target?.kind === 'prompt' ? t('liked.nameLikedAnswer', { name: p.firstName }) : t('liked.nameLikedYou', { name: p.firstName })} />
          <Text variant="caption" tone="textMuted">{t('liked.likeBackHint', { name: p.firstName })}</Text>
          <Button kind="ghost" icon="close" label={t('liked.pass')} loading={passing} onPress={pass} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        </View>
      ) : null}
      {from === 'share' && !notice ? (
        <View style={{ marginHorizontal: space.lg, marginBottom: space.lg, padding: space.lg, gap: space.xs, borderRadius: radius.lg, backgroundColor: c.accentSoft }}>
          <Text variant="label">{by ? t('share.arrivedTitle', { by, name: p.firstName }) : t('share.arrivedTitleAnon', { name: p.firstName })}</Text>
          <Text variant="caption" tone="textMuted">{t('share.arrivedHint', { name: p.firstName })}</Text>
        </View>
      ) : null}
      <ProfileCard profile={p} onReact={setTarget} onOpenPhoto={setViewing} onLike={p.id === 'me' ? undefined : (target) => quick.like(p, target)} />
      <PhotoViewer profile={p} index={viewing} onClose={() => setViewing(null)}
        onReact={p.id === 'me' ? undefined : (photoId) => quick.like(p, { kind: 'photo', id: photoId })} />
      <ReactSheet profile={p} target={target} onClose={() => setTarget(null)}
        onLike={(target) => { setTarget(null); quick.like(p, target); }}
        onDone={(matched) => { setTarget(null); setNotice(sentNotice(t, p, matched)); }} />
      {p.id !== 'me' ? <DirectMessage profileId={p.id} name={p.firstName} isDemo={p.isDemo} /> : null}
      {p.id !== 'me' ? (
        <View style={{ alignItems: 'center', marginVertical: space.xl, gap: space.sm }}>
          <ShareProfileButton profileId={p.id} firstName={p.firstName} kind="secondary" />
          <Button kind="ghost" label={t('beta.report.profile', { name: p.firstName })}
            onPress={() => router.push({ pathname: '/safety/report', params: { userId: p.id, name: p.firstName, context: 'profile' } })} />
        </View>
      ) : null}
    </Screen>
  );
}
