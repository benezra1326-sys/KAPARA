import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { hitSlop, palette, radius, space } from '@kapara/design';
import { useForYou, useSuggestionFeedback } from '../../src/api/hooks';
import { DEMO_MODE } from '../../src/api/client';
import { useHydrateMe } from '../../src/me/api';
import { cityOf } from '../../src/me/identity';
import { useMe } from '../../src/me/store';
import { canBrowseOtherCity, LIMITS } from '../../src/premium/plans';
import { browseStore, useBrowseRegion } from '../../src/me/browse';
import { openPaywall, usePlan } from '../../src/premium/store';
import { useTheme } from '../../src/theme';
import { Button, CityButton, CitySheet, EmptyState, Screen, Text, useLayout } from '../../src/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StoryCard } from '../../src/ui/StoryCard';
import { ForYouSwitch } from '../../src/ui/ForYouSwitch';
import { phoneNavSpace } from '../../src/ui/AppNav';
import { AfterLikeBar, sentNotice, useQuickLike } from '../../src/social/QuickLike';

/**
 * "Pour toi": a finite daily selection, one person at a time, told as a
 * « Récit »: a photo and one thing they said per page. Like or pass with the
 * two buttons or by dragging the card; the selection ends, it never scrolls
 * on forever.
 */
export default function ForYou() {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const onboarded = useMe((s) => s.onboarded);
  const browse = useBrowseRegion();
  const regionCode = browse.code;
  const plan = usePlan();
  const hydrate = useHydrateMe();
  const q = useForYou();
  const feedback = useSuggestionFeedback();
  const [i, setI] = useState(0);
  const [reacted, setReacted] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [cityOpen, setCityOpen] = useState(false);
  // A new city is a new selection: start again from its first profile.
  useEffect(() => { setI(0); setNotice(null); }, [regionCode]);
  // Today's selection is the same all day: carry on from the first profile not yet seen.
  const resumed = useRef<string | null>(null);
  useEffect(() => {
    if (!q.data || resumed.current === regionCode) return;
    resumed.current = regionCode;
    const first = q.data.findIndex((r) => !r.state || r.state === 'new');
    setI(first < 0 ? q.data.length : first);
  }, [q.data, regionCode]);
  // Another city is a paid feature: back home when the plan no longer includes it.
  useEffect(() => {
    if (browse.elsewhere && plan.data && !canBrowseOtherCity(plan.data.plan, plan.data.isAdmin)) browseStore.set(null);
  }, [browse.elsewhere, plan.data]);
  const [passed, setPassed] = useState<number | null>(null);
  const { isPhone, width, height } = useLayout();
  const insets = useSafeAreaInsets();
  // The line after a pass or a match leaves by itself.
  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(null), 4000); return () => clearTimeout(id); }, [notice, i]);
  // A photo is liked in one gesture; the page moves on once the heart has bloomed.
  // A plain like is confirmed by the line under the page (with "Add a word?"); a match up here.
  const quick = useQuickLike((matched, p) => {
    setReacted((n) => n + 1);
    setNotice(matched ? sentNotice(t, p, true) : null);
    setI((x) => x + 1);
  });

  if (!DEMO_MODE && hydrate.isLoading) return <Loading />;
  if (!DEMO_MODE && hydrate.isError) return (
    <Screen title={t('forYou.title')}>
      <EmptyState title={t('pick.errorTitle')} body={t('common.offline')} action={{ label: t('common.retry'), onPress: () => void hydrate.refetch() }} />
    </Screen>
  );
  // Signed in but the profile isn't finished: carry on with it, don't start over.
  if (!onboarded) return <Redirect href="/onboarding/basics" />;
  if (q.isLoading) return <Loading />;
  if (q.isError) return (
    <Screen title={t('forYou.title')}>
      <EmptyState title={t('pick.errorTitle')} body={t('common.offline')} action={{ label: t('common.retry'), onPress: () => void q.refetch() }} />
    </Screen>
  );

  // The database already sizes the selection to the plan; the local demo is cut here.
  const picks = (q.data ?? []).slice(0, plan.data?.limits.picksPerDay ?? 40);
  const free = plan.data?.plan === 'free';
  const rec = picks[i];
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const advance = (msg: string) => { setNotice(msg); setI((x) => x + 1); };
  // Going back to a profile one passed: Plus and Cercle.
  const rewind = () => {
    if (passed == null) return;
    if (!plan.data?.limits.rewind) { openPaywall('rewind'); return; }
    setI(passed); setPassed(null); setNotice(null);
  };

  if (!picks.length) return (
    <Screen title={t('forYou.title')} subtitle={date} right={<CityButton />}>
      <EmptyState title={t('city.emptyTitle', { city: cityOf(regionCode) })} body={t('city.emptyBody')} action={{ label: t('city.pickAnother'), onPress: () => setCityOpen(true) }} />
      <CitySheet visible={cityOpen} onClose={() => setCityOpen(false)} />
    </Screen>
  );

  const pass = () => { if (!rec) return; feedback.mutate({ subjectId: rec.profile.id, signal: 'not_for_me' }); setPassed(i); advance(t('pick.passed')); };

  if (!rec) return (
    <Screen title={t('forYou.title')} subtitle={date} right={<CityButton />}>
      <View style={{ paddingHorizontal: space.xl, marginBottom: space.lg }}><ForYouSwitch active="selection" /></View>
      {notice ? <Text variant="label" tone="live" style={{ marginHorizontal: space.xl, marginBottom: space.lg }} accessibilityLiveRegion="polite">{notice}</Text> : null}
      <AfterLikeBarPanel quick={quick} />
      <Animated.View entering={FadeIn.duration(420)}>
        <EmptyState title={t('forYou.doneTitle')} body={reacted ? t('pick.doneReacted', { count: reacted }) : t('forYou.doneBody')} />
        <View style={{ paddingHorizontal: space.xl, gap: space.sm }}>
          {free ? <Button label={t('premium.morePicks', { count: LIMITS.plus.picksPerDay })} onPress={() => openPaywall('picks')} /> : null}
          <Button kind="secondary" label={t('pick.completeProfile')} onPress={() => router.push('/profile/edit')} />
        </View>
      </Animated.View>
    </Screen>
  );

  // « Récit »: the person full screen on a phone (under the floating tab bar), framed like a phone elsewhere.
  const navSpace = isPhone ? phoneNavSpace(insets.bottom) : space.lg;
  const frame = isPhone ? { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 }
    : { width: Math.min(440, width - 48), height: Math.min(880, height - 48), borderRadius: 36, overflow: 'hidden' as const, alignSelf: 'center' as const };
  const topBar = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md }}>
      <ForYouSwitch active="selection" onPhoto />
      <CityButton onPhoto />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: isPhone ? palette.wine0 : c.bg, justifyContent: 'center' }}>
      <View style={frame}>
        <StoryCard key={rec.profile.id} profile={rec.profile} reasons={rec.reasons} nextPhoto={picks[i + 1]?.profile.photos[0]?.url}
          onLike={(target) => quick.like(rec.profile, target)} onPass={pass} top={topBar} bottom={navSpace} insetTop={isPhone ? insets.top : space.sm} />
        {browse.elsewhere || notice ? (
          <View style={{ position: 'absolute', top: (isPhone ? insets.top : space.sm) + 96, start: space.lg, end: space.lg, gap: space.sm }} pointerEvents="box-none">
            {browse.elsewhere ? <Elsewhere city={cityOf(browse.code)} home={cityOf(browse.home)} /> : null}
            {notice ? (
              <Animated.View key={`n-${i}`} entering={FadeInDown.duration(260)} exiting={FadeOut} accessibilityLiveRegion="polite"
                style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: 'rgba(42,20,24,0.82)' }}>
                <Text variant="label" style={{ color: palette.cream, flexShrink: 1 }}>{notice}</Text>
                {passed != null && passed === i - 1 ? (
                  <Pressable onPress={rewind} accessibilityRole="button" accessibilityLabel={t('premium.rewind')} style={{ minHeight: hitSlop, justifyContent: 'center' }}>
                    <Text variant="label" style={{ color: palette.amber, textDecorationLine: 'underline' }}>{t('premium.rewind')}</Text>
                  </Pressable>
                ) : null}
              </Animated.View>
            ) : null}
          </View>
        ) : null}
        <View style={{ position: 'absolute', start: space.md, end: space.md, bottom: navSpace + space.sm }} pointerEvents="box-none">
          <AfterLikeBarPanel quick={quick} />
        </View>
      </View>
    </View>
  );

  function Loading() {
    return <Screen title={t('forYou.title')} subtitle={t('forYou.subtitle')}><ActivityIndicator color={c.accent} style={{ marginTop: space.xxxl }} accessibilityLabel={t('common.loading')} /></Screen>;
  }
}

/** Looking at another city: say so, and the way back, in one quiet line. */
function Elsewhere({ city, home }: { city: string; home: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.md,
      backgroundColor: c.accentSoft, flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' }} accessibilityLiveRegion="polite">
      <Text variant="caption" style={{ flex: 1, minWidth: 180 }}>{t('browse.elsewhere', { city, home })}</Text>
      <Pressable onPress={() => browseStore.set(null)} accessibilityRole="button" style={{ minHeight: hitSlop, justifyContent: 'center' }}>
        <Text variant="label" tone="accent" style={{ textDecorationLine: 'underline' }}>{t('browse.backHome', { city: home, home })}</Text>
      </Pressable>
    </View>
  );
}

/** "You like X": add a word or a rose, on a cream panel above the tab bar. Leaves by itself. */
function AfterLikeBarPanel({ quick }: { quick: ReturnType<typeof useQuickLike> }) {
  const { c } = useTheme();
  if (!quick.after && !quick.error) return null;
  return (
    <View style={{ backgroundColor: c.bg, borderRadius: radius.xl, padding: space.lg, borderWidth: 1, borderColor: c.border, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <AfterLikeBar after={quick.after} error={quick.error} onDismiss={quick.dismiss} />
    </View>
  );
}
