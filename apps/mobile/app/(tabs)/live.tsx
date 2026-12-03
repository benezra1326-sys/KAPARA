import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, PanResponder, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { REGIONS } from '@kapara/config';
import type { CallSnapshot, LiveMember, LiveSearchFilters } from '@kapara/shared';
import { radius, shadow, space } from '@kapara/design';
import { Icon } from '../../src/live/icons';
import { useLive, useLiveStore } from '../../src/live/LiveProvider';
import { Pulse } from '../../src/live/Pulse';
import { LiveGate } from '../../src/live/LiveGate';
import { formatDuration, useNow } from '../../src/live/useNow';
import { liveFiltersUpsell } from '../../src/live/quota';
import { liveMaxRinging } from '../../src/live/store';
import { useTheme } from '../../src/theme';
import { Button, DemoBadge, EmptyState, Screen, Text } from '../../src/ui';
import { photoSource } from '../../src/demo/images';
import { openPaywall } from '../../src/premium/store';
import { imageFade } from '../../src/ui/imageFade';
import { cityOf } from '../../src/me/identity';

/**
 * Live: profiles online now, one at a time (swipe). « J'aime » calls in video.
 * Up to 5 calls ring at once (paid: 10); the first one who answers takes the
 * call, the others stop, and a call without an answer frees its place.
 * Free: everyone online, anywhere. Paid plans choose gender and city.
 * Consents stay separate: each person answers, and may keep the camera off.
 */
export default function Live() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const router = useRouter();
  const store = useLiveStore();
  const s = useLive();
  const now = useNow(2_000);
  const [refreshing, setRefreshing] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const onRefresh = useCallback(async () => { setRefreshing(true); await store.refresh(); setRefreshing(false); }, [store]);
  const enabled = s.settings?.liveEnabled === true;
  const searching = s.search.status === 'searching';

  useEffect(() => { if (enabled) void store.loadFiltersAllowed(); }, [enabled, store]);
  // Someone said yes: open the call.
  useEffect(() => {
    if (!s.searchMatch) return;
    router.push({ pathname: '/call/[id]', params: { id: s.searchMatch } });
    store.clearSearchMatch();
  }, [s.searchMatch, router, store]);
  // On Live: fresh profiles. Leaving Live stops the calls still ringing.
  useFocusEffect(useCallback(() => {
    // Back on Live: my requests (still ringing, refused, no answer) and fresh profiles.
    if (store.get().settings?.liveEnabled) { void store.loadSuggestions(); void store.resumeRinging(); }
    return () => { if (store.get().search.status === 'searching' && !store.get().call) void store.cancelAllCalls(); };
  }, [store]));

  const errorNotice = (
    <Pressable onPress={() => store.clearError()} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Notice tone={s.error === 'live_soon' ? 'highlight' : 'danger'} text={t(`live.errors.${s.error}`, { defaultValue: t('live.errors.unknown') })} />
    </Pressable>
  );

  return (
    <Screen title={t('live.title')} subtitle={t('liveChoose.subtitle')}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} />}>
      {/* Real build: calls between real members are real, so the demo notice is only for fictional profiles. */}
      {s.local ? (
        <Notice tone="highlight" text={s.local ? t('live.demoLocalNotice') : t('live.demoNotice')} />
      ) : null}
      {s.connection === 'offline' && !s.local ? <Notice tone="danger" text={t('live.offline')} /> : null}

      {s.mode === 'disabled' ? (
        // Production without a media server: Live is off, said plainly, never simulated.
        <EmptyState title={t('beta.live.offTitle')} body={t('beta.live.offBody')} />
      ) : !s.settings ? (
        s.settingsError
          ? <EmptyState title={t('live.offline')} action={{ label: t('common.retry'), onPress: () => void store.refresh() }} />
          : <ActivityIndicator color={c.accent} style={{ marginTop: space.xxl }} accessibilityLabel={t('common.loading')} />
      ) : !enabled ? (
        <Intro onEnable={() => void store.saveSettings({ ...s.settings!, liveEnabled: true })} onSettings={() => router.push('/settings/live')} />
      ) : (
        <LiveGate><View style={{ gap: space.md }}>
          {/* Above the card, so the answer to a call is on screen. */}
          {s.error && !s.call ? errorNotice : null}
          {showFilters ? <Filters allowed={s.filtersAllowed === true} value={s.search.filters} onChange={(f) => store.setFilters(f)} /> : null}
          <SwipeStage members={s.suggestions} status={s.suggestionsStatus} pending={s.search.pending} recent={s.search.recent} onDismiss={(id) => store.dismissRecent(id)} max={liveMaxRinging(s.filtersAllowed)} busy={!!s.call}
            filtered={!!(s.search.filters.gender || s.search.filters.regionCode)} filtersOpen={showFilters} onToggleFilters={() => setShowFilters((v) => !v)}
            onCall={(m) => void store.callMember(m)} onCancel={(id) => void store.cancelCall(id)}
            onCancelAll={() => void store.cancelAllCalls()} onMore={() => void store.loadSuggestions()} />
        </View></LiveGate>
      )}

      {s.lastEnded ? (
        <Pressable onPress={() => store.clearEnded()} accessibilityRole="button" accessibilityHint={t('call.close')}>
          <Notice tone="muted" text={t(`live.lastCall.${s.lastEnded.state}`, { name: s.lastEnded.peer.firstName, duration: formatDuration(s.lastEnded.durationSec) })} />
        </Pressable>
      ) : null}
      {s.error && !s.call && !enabled ? errorNotice : null}

      {s.local && enabled ? (
        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Button kind="ghost" label={t('live.demoIncoming')} onPress={() => store.simulateIncoming()} disabled={!!s.call || searching} />
        </View>
      ) : null}
    </Screen>
  );
}

/**
 * Live, immersive (inspired by the pace of random video apps, ZIV's own look):
 * one member online fills the screen; swipe right or « J'aime » calls in video,
 * swipe left or « Passer » shows the next one at once. Up to 5 calls ring at
 * once (paid: 10); the first one who answers takes the call. The deck ends
 * when everyone has been seen (no endless swipe): « Revoir les profils ».
 */
function SwipeStage({ members, status, pending, recent, onDismiss, max, busy, filtered, filtersOpen, onToggleFilters, onCall, onCancel, onCancelAll, onMore }: {
  members: LiveMember[]; status: 'idle' | 'loading' | 'ready' | 'error'; pending: CallSnapshot[]; recent: CallSnapshot[]; onDismiss: (callId: string) => void;
  max: number; busy: boolean;
  filtered: boolean; filtersOpen: boolean; onToggleFilters: () => void;
  onCall: (m: LiveMember) => void; onCancel: (callId: string) => void; onCancelAll: () => void; onMore: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const ringingBy = new Map(pending.map((p) => [p.peer.userId, p.callId]));
  const full = pending.length >= max;
  const deck = members.filter((m) => !seen.has(m.userId) && !ringingBy.has(m.userId));
  const current = deck[0];
  const next = deck[1];
  const pass = (m: LiveMember) => setSeen((x) => new Set(x).add(m.userId));
  const like = (m: LiveMember) => { onCall(m); pass(m); };
  const again = () => { setSeen(new Set()); onMore(); };
  // The card takes the screen: title above, tab bar below.
  const cardHeight = Math.max(420, Math.min(780, height - 230));

  const requests = pending.length || recent.length
    ? <RingingStrip pending={pending} recent={recent} max={max} onCancel={onCancel} onCancelAll={onCancelAll} onDismiss={onDismiss} />
    : null;
  const shell = (child: ReactNode) => (
    <View style={{ marginHorizontal: space.md, height: cardHeight, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#14100F' }}>
      {child}
      {requests ? <View style={{ position: 'absolute', top: space.md, left: space.md, right: space.md }}>{requests}</View> : null}
    </View>
  );

  return (
    <View style={{ gap: space.sm }}>
      {status === 'loading' && !members.length ? shell(
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#fff" accessibilityLabel={t('common.loading')} /></View>,
      ) : !members.length || !current ? shell(
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md }}>
          <Text variant="heading" style={{ color: '#fff', textAlign: 'center' }}>{t(members.length ? 'liveSwipe.endTitle' : 'liveChoose.emptyTitle')}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center' }}>{t(members.length ? 'liveSwipe.endBody' : 'liveChoose.emptyBody')}</Text>
          <Button label={t(members.length ? 'liveSwipe.again' : 'liveChoose.more')} onPress={members.length ? again : onMore} />
        </View>,
      ) : (
        <View style={{ marginHorizontal: space.md, height: cardHeight }}>
          {/* The next member waits under the current one, so « Passer » is instant. */}
          {next ? (
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{ position: 'absolute', inset: 0 }}>
              <SwipeCard m={next} />
            </View>
          ) : null}
          <SwipeableCard key={current.userId} m={current} canLike={!busy && !full} onLike={() => like(current)} onPass={() => pass(current)}>
            {/* Top: calls ringing, and the filters. */}
            <View style={{ position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                {requests}
              </View>
              <Pressable onPress={onToggleFilters} accessibilityRole="button" accessibilityLabel={t('liveRandom.filtersTitle')} accessibilityState={{ expanded: filtersOpen }}
                style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: pressed || filtersOpen || filtered ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)' })}>
                <Icon name="settings" size={22} color="#fff" />
              </Pressable>
            </View>
            {/* Bottom: who, then the two actions. */}
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, gap: space.md }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: space.xxl }}>
                <RoundButton icon="close" label={`${t('liveSwipe.pass')} : ${current.firstName}`} onPress={() => pass(current)} tone="neutral" />
                <RoundButton icon="heart" label={`${t('liveSwipe.like')} : ${current.firstName}`}
                  hint={current.isDemo ? t('liveChoose.demoHint') : t('liveSwipe.likeHint')}
                  onPress={() => like(current)} tone="accent" disabled={busy || full} />
              </View>
              <Text variant="caption" style={{ color: 'rgba(255,255,255,0.8)', textAlign: 'center' }}>
                {full ? t('liveSwipe.full', { max }) : t('liveSwipe.hint')}
              </Text>
            </View>
          </SwipeableCard>
        </View>
      )}
      <Text variant="caption" tone="textMuted" style={{ marginHorizontal: space.lg, textAlign: 'center' }}>{t('liveSwipe.body', { count: max })}</Text>
    </View>
  );
}

/** Calls ringing now, over the card: small faces, each can be cancelled. */
function RingingStrip({ pending, recent, max, onCancel, onCancelAll, onDismiss }: {
  pending: CallSnapshot[]; recent: CallSnapshot[]; max: number;
  onCancel: (id: string) => void; onCancelAll: () => void; onDismiss: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const face = (p: CallSnapshot, ring: string, dim: boolean) => (
    <View style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: ring, overflow: 'hidden', backgroundColor: '#333', opacity: dim ? 0.55 : 1 }}>
      {p.peer.photoUrl ? <Image source={photoSource(p.peer.photoUrl)} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" /> : null}
    </View>
  );
  return (
    <View style={{ alignSelf: 'flex-start', maxWidth: '100%', padding: space.sm, borderRadius: radius.lg, backgroundColor: 'rgba(0,0,0,0.5)', gap: space.xs }}
      accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {pending.length ? (
          <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
            <Pulse color={c.live} size={16} active />
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.live }} />
          </View>
        ) : null}
        <Text variant="caption" style={{ color: '#fff', flexShrink: 1 }}>
          {pending.length ? t('liveChoose.ringing', { count: pending.length, max }) : t('liveRequests.title')}
        </Text>
        {pending.length ? (
          <Pressable onPress={onCancelAll} accessibilityRole="button" hitSlop={12} style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text variant="caption" style={{ color: '#fff', textDecorationLine: 'underline' }}>{t('liveChoose.stopAll')}</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {pending.map((p) => (
          <Pressable key={p.callId} onPress={() => onCancel(p.callId)} accessibilityRole="button" hitSlop={4}
            accessibilityLabel={`${t('liveChoose.cancel')} : ${p.peer.firstName}`} style={{ alignItems: 'center', width: 52 }}>
            {face(p, c.live, false)}
            <Text variant="caption" numberOfLines={1} style={{ color: '#fff', fontSize: 11 }}>{t('liveRequests.ringing')}</Text>
          </Pressable>
        ))}
        {recent.map((p) => {
          const label = t(p.state === 'declined' ? 'liveRequests.declined' : 'liveRequests.noAnswer');
          return (
            <Pressable key={p.callId} onPress={() => onDismiss(p.callId)} accessibilityRole="button" hitSlop={4}
              accessibilityLabel={`${p.peer.firstName} : ${label}`} accessibilityHint={t('liveRequests.dismissHint')} style={{ alignItems: 'center', width: 52 }}>
              {face(p, 'rgba(255,255,255,0.5)', true)}
              <Text variant="caption" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Drag the card: right = « J'aime » (call), left = « Passer ». Buttons do the same for everyone. */
function SwipeableCard({ m, canLike, onLike, onPass, children }: { m: LiveMember; canLike: boolean; onLike: () => void; onPass: () => void; children?: ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const width = Dimensions.get('window').width;
  const latest = useRef({ canLike, onLike, onPass });
  latest.current = { canLike, onLike, onPass };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: Animated.event([null, { dx: x }], { useNativeDriver: false }),
    onPanResponderRelease: (_e, g) => {
      const { canLike: ok, onLike: like, onPass: pass } = latest.current;
      const right = (g.dx > 100 || g.vx > 0.8) && g.dx > 30 && ok;
      const left = g.dx < -100 || (g.vx < -0.8 && g.dx < -30);
      if (right || left) {
        Animated.timing(x, { toValue: (right ? 1 : -1) * width * 1.3, duration: 160, useNativeDriver: false }).start(() => (right ? like() : pass()));
      } else Animated.spring(x, { toValue: 0, useNativeDriver: false }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: false }).start(),
  })).current;
  const rotate = x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-10deg', '0deg', '10deg'] });
  const likeOpacity = x.interpolate({ inputRange: [0, 100], outputRange: [0, 1], extrapolate: 'clamp' });
  const passOpacity = x.interpolate({ inputRange: [-100, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  return (
    <Animated.View {...pan.panHandlers} style={{ position: 'absolute', inset: 0, transform: [{ translateX: x }, { rotate }] }}>
      <SwipeCard m={m} likeOpacity={likeOpacity} passOpacity={passOpacity} />
      {children}
    </Animated.View>
  );
}

/** Full-bleed portrait, name and city over a dark gradient, room for the actions at the bottom. */
function SwipeCard({ m, likeOpacity, passOpacity }: { m: LiveMember; likeOpacity?: Animated.AnimatedInterpolation<number>; passOpacity?: Animated.AnimatedInterpolation<number> }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const city = m.regionCode ? cityOf(m.regionCode) : null;
  return (
    <View style={[{ flex: 1, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#14100F' }, shadow.card]}>
      {m.photoUrl ? (
        <Image source={photoSource(m.photoUrl)} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" contentPosition="top"
          transition={imageFade(150)} accessibilityLabel={m.firstName} />
      ) : null}
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 140 }} />
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.9)']} locations={[0, 0.45, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%' }} />
      {/* Who: above the action buttons. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: 156, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
          {/* « En ligne » only for real members: a fictional profile is never presented as present. */}
          {!m.isDemo ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.live }} />
              <Text variant="caption" style={{ color: '#fff' }}>{t('liveChoose.online')}</Text>
            </View>
          ) : <DemoBadge compact />}
        </View>
        <Text variant="title" numberOfLines={1} style={{ color: '#fff' }}>{`${m.firstName}, ${m.age}`}</Text>
        {city ? <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.9)' }}>{city}</Text> : null}
        {m.headline ? <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)' }}>{m.headline}</Text> : null}
      </View>
      {likeOpacity ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: '30%', left: space.xl, opacity: likeOpacity, borderWidth: 3, borderColor: c.live,
          borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs, transform: [{ rotate: '-10deg' }] }}>
          <Text variant="heading" style={{ color: c.live }}>{t('liveSwipe.like')}</Text>
        </Animated.View>
      ) : null}
      {passOpacity ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: '30%', right: space.xl, opacity: passOpacity, borderWidth: 3, borderColor: '#fff',
          borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs, transform: [{ rotate: '10deg' }] }}>
          <Text variant="heading" style={{ color: '#fff' }}>{t('liveSwipe.pass')}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

function RoundButton({ icon, label, hint, onPress, tone, disabled }: { icon: 'close' | 'heart'; label: string; hint?: string; onPress: () => void; tone: 'accent' | 'neutral'; disabled?: boolean }) {
  const { c } = useTheme();
  const size = tone === 'accent' ? 76 : 60;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled }}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1,
        transform: [{ scale: pressed ? 0.94 : 1 }],
        backgroundColor: tone === 'accent' ? c.accent : 'rgba(255,255,255,0.18)',
        borderWidth: tone === 'neutral' ? 1.5 : 0, borderColor: 'rgba(255,255,255,0.7)' })}>
      <Icon name={icon} size={tone === 'accent' ? 34 : 26} color={tone === 'accent' ? c.onAccent : '#fff'} />
    </Pressable>
  );
}

const GENDERS = ['woman', 'man'] as const;

/** Who I am looking for. Paid plans only; otherwise shown locked with one line of explanation. */
function Filters({ allowed, value, onChange }: { allowed: boolean; value: LiveSearchFilters; onChange: (f: LiveSearchFilters) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  // Locked: straight to the offer page, on this reason (Plus put forward, Cercle beside it).
  const upsell = () => { const open = liveFiltersUpsell(); if (open) open(); else openPaywall('liveFilters'); };
  const chip = (key: string, label: string, selected: boolean, onPress: () => void) => (
    <Pressable key={key} onPress={allowed ? onPress : upsell} accessibilityRole="button" accessibilityState={{ selected, disabled: !allowed && !selected }}
      style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: space.lg, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: space.xs,
        borderWidth: 1, borderColor: selected ? c.text : c.border, backgroundColor: selected ? c.text : pressed ? c.surfaceAlt : 'transparent',
        opacity: !allowed && !selected ? 0.55 : 1 })}>
      {!allowed && !selected ? <Icon name="lock" size={14} color={c.textMuted} /> : null}
      <Text variant="label" style={{ color: selected ? c.bg : c.text }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: space.md }}>
      <View style={{ paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="overline" tone="textSubtle" style={{ flex: 1 }}>{t('liveRandom.filtersTitle')}</Text>
        {!allowed ? (
          <Pressable onPress={upsell} accessibilityRole="button" hitSlop={12}>
            <Text variant="caption" tone="accent">{t('liveRandom.filtersLocked')}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text variant="label" tone="textMuted" style={{ paddingHorizontal: space.xl }}>{t('liveRandom.gender')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}>
        {chip('any', t('liveRandom.anyGender'), !value.gender, () => onChange({ ...value, gender: undefined }))}
        {GENDERS.map((g) => chip(g, t(`liveRandom.genders.${g}`), value.gender === g, () => onChange({ ...value, gender: g })))}
      </ScrollView>
      <Text variant="label" tone="textMuted" style={{ paddingHorizontal: space.xl }}>{t('liveRandom.city')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}>
        {chip('world', t('liveRandom.anyCity'), !value.regionCode, () => onChange({ ...value, regionCode: undefined }))}
        {REGIONS.map((r) => chip(r.code, cityOf(r.code), value.regionCode === r.code, () => onChange({ ...value, regionCode: r.code })))}
      </ScrollView>
    </View>
  );
}

/**
 * Compact intro: what Live is in one line, the three consent steps as
 * small chips, then the one action. Details live in Live settings.
 */
function Intro({ onEnable, onSettings }: { onEnable: () => void; onSettings: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const steps: { label: string; icon: 'phone' | 'audio' | 'video' }[] = [
    { label: t('live.steps.invite'), icon: 'phone' }, { label: t('live.steps.accept'), icon: 'audio' }, { label: t('live.steps.camera'), icon: 'video' },
  ];
  return (
    <View style={[{ marginHorizontal: space.lg, padding: space.xl, borderRadius: radius.xl, backgroundColor: c.surface, gap: space.lg }, shadow.card]}>
      <View style={{ gap: space.xs }}>
        <Text variant="heading">{t('live.introTitle')}</Text>
        <Text tone="textMuted">{t('ux.liveIntroShort')}</Text>
      </View>
      <View accessibilityRole="list" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {steps.map((s, i) => (
          <View key={s.label} accessibilityLabel={`${i + 1}. ${s.label}`}
            style={{ maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg, backgroundColor: c.surfaceAlt }}>
            <Icon name={s.icon} size={16} color={c.textMuted} />
            <Text variant="caption" style={{ flexShrink: 1 }}>{`${i + 1}. ${s.label}`}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button label={t('live.enable')} onPress={onEnable} style={{ flexGrow: 1 }} />
        <Button kind="secondary" icon="settings" label={t('live.settingsLink')} onPress={onSettings} style={{ flexGrow: 1 }} />
      </View>
    </View>
  );
}

function Notice({ text, tone }: { text: string; tone: 'highlight' | 'danger' | 'muted' }) {
  const { c } = useTheme();
  const bg = tone === 'highlight' ? c.accentSoft : tone === 'danger' ? c.surfaceAlt : c.surfaceAlt;
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.md, backgroundColor: bg,
      flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
      <Icon name="info" size={16} color={tone === 'danger' ? c.danger : c.textMuted} />
      <Text variant="caption" tone={tone === 'highlight' ? 'text' : 'textMuted'} style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}
