import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeInDown, FadeInLeft, FadeInRight, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue,
  withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import type { ProfilePublic, Recommendation } from '@kapara/shared';
import { fonts, palette, radius, space } from '@kapara/design';
import { photoSource } from '../demo/images';
import { ABOUT_FIELDS, answerLabel, JEWISH_FIELDS } from '../me/fields';
import { cityOf } from '../me/identity';
import { DemoBadge } from './DemoBadge';
import { Icon } from './Icon';
import { Text } from './Text';
import type { ReactTarget } from './ProfileCard';

type Photo = ProfilePublic['photos'][number];
type Page = { photo?: Photo; zoom: boolean; block: Block };
type Block =
  | { kind: 'prompt'; id: string; title: string; answer: string }
  | { kind: 'life'; title: string; chips: string[]; note?: string }
  | { kind: 'why'; title: string; lines: string[] }
  | { kind: 'none' };

const CREAM = palette.cream;
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
// Apple-style springs, described by how they feel (damping ratio, response).
const BACK = { damping: 16, stiffness: 220, mass: 1 }; // a little bounce when a card is let go too early
const THROW = { damping: 30, stiffness: 160, mass: 1, overshootClamping: true };

/**
 * « Récit »: one person, full screen. Each page is a photo with one thing the
 * person said (an answer, their Jewish life, why we suggest them). Tap the
 * right side for the next page, the left side to go back; nothing advances on
 * its own. Drag the card: right likes, left passes; it follows the finger,
 * tilts a little and keeps its momentum when let go. Let go too early, it
 * springs back. The buttons do the same for those who prefer them.
 *
 * `onLike` answers false when nothing was sent (no like left today): the card
 * comes back. `bottom` keeps the text and buttons above the floating tab bar.
 */
export function StoryCard({ profile: p, reasons, nextPhoto, onLike, onPass, top, bottom, insetTop }: {
  profile: ProfilePublic; reasons?: Recommendation['reasons']; nextPhoto?: string;
  onLike: (target: ReactTarget) => boolean; onPass: () => void;
  top?: ReactNode; bottom: number; insetTop: number;
}) {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const pages = usePages(p, reasons);
  const [page, setPage] = useState(0);
  const [dir, setDir] = useState(1);
  const [w, setW] = useState(390);
  const tx = useSharedValue(0);
  const settle = useSharedValue(1);
  const heart = useSharedValue(1);
  const ring = useSharedValue(0);
  const busy = useSharedValue(false);
  const cur = pages[page]!;

  const go = (d: number) => {
    const to = page + d;
    if (to < 0 || to >= pages.length) {
      // At the edge: the card leans a little and springs back, so a tap is never dead.
      if (!reduce) tx.value = withSequence(withTiming(d * 14, { duration: 90 }), withSpring(0, BACK));
      return;
    }
    setDir(d); setPage(to);
    if (!reduce) { settle.value = 1.035; settle.value = withTiming(1, { duration: 360, easing: OUT }); }
  };
  const target = (): ReactTarget => cur.block.kind === 'prompt' ? { kind: 'prompt', id: cur.block.id }
    : { kind: 'photo', id: (cur.photo ?? p.photos[0])?.id ?? '' };

  // Decided on the JS side: the like may be refused (no like left), then the card comes back.
  const commitLike = () => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!onLike(target())) { tx.value = withSpring(0, BACK); busy.value = false; }
  };
  // From the gesture (UI thread).
  const throwOut = (d: 1 | -1, velocity: number) => {
    'worklet';
    busy.value = true;
    const done = (fin?: boolean) => { 'worklet'; if (fin && d < 0) runOnJS(onPass)(); };
    tx.value = reduce ? withTiming(d * w * 1.5, { duration: 0 }, done) : withSpring(d * w * 1.5, { ...THROW, velocity }, done);
    if (d > 0) runOnJS(commitLike)();
  };
  // From the buttons (JS thread).
  const throwJS = (d: 1 | -1) => {
    busy.value = true;
    const done = (fin?: boolean) => { 'worklet'; if (fin && d < 0) runOnJS(onPass)(); };
    tx.value = reduce ? withTiming(d * w * 1.5, { duration: 0 }, done) : withSpring(d * w * 1.5, { ...THROW, velocity: d * 1400 }, done);
    if (d > 0) commitLike();
  };

  const pan = Gesture.Pan().activeOffsetX([-12, 12]).failOffsetY([-16, 16])
    .onUpdate((e) => { if (!busy.value) tx.value = e.translationX; })
    .onEnd((e) => {
      if (busy.value) return;
      // Where the card would land with its momentum (Apple's projection), not just where the finger stopped.
      const projected = e.translationX + e.velocityX * 0.2;
      if (projected > w * 0.45) throwOut(1, e.velocityX);
      else if (projected < -w * 0.45) throwOut(-1, e.velocityX);
      else tx.value = withSpring(0, { ...BACK, velocity: e.velocityX });
    });
  const tap = Gesture.Tap().maxDuration(300).onEnd((e) => { runOnJS(go)(e.x < w * 0.35 ? -1 : 1); });
  const gesture = Gesture.Race(pan, tap);

  const like = () => {
    if (busy.value) return;
    if (!reduce) {
      heart.value = withSequence(withTiming(0.72, { duration: 90 }), withSpring(1, { damping: 7, stiffness: 260 }));
      ring.value = 0; ring.value = withTiming(1, { duration: 640, easing: OUT });
    }
    // The heart blooms first, then the card leaves to the right.
    setTimeout(() => throwJS(1), reduce ? 0 : 220);
  };
  const pass = () => { if (!busy.value) throwJS(-1); };

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { rotate: `${(tx.value / w) * 9}deg` }],
  }));
  const photoStyle = useAnimatedStyle(() => ({ transform: [{ scale: settle.value * (cur.zoom ? 1.25 : 1) }] }));
  const nextStyle = useAnimatedStyle(() => {
    const q = Math.min(1, Math.abs(tx.value) / (w * 0.5));
    return { transform: [{ scale: 0.94 + 0.06 * q }], opacity: 0.55 + 0.45 * q };
  });
  const yesStyle = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [0, w * 0.3], [0, 1], 'clamp') }));
  const noStyle = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [0, -w * 0.3], [0, 1], 'clamp') }));
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: heart.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value ? 0.9 * (1 - ring.value) : 0, transform: [{ scale: 0.6 + 1.4 * ring.value }] }));

  const city = p.regionCode ? cityOf(p.regionCode) : p.city;
  const job = p.jewishLife.job && !p.jewishLife.job.preferNotToSay && p.jewishLife.job.value ? String(p.jewishLife.job.value) : null;

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}>
      {/* The next person already waits underneath and comes forward while this one is dragged. */}
      {nextPhoto ? (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.wine0 }, nextStyle]} pointerEvents="none">
          <Image source={photoSource(nextPhoto)} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" accessible={false} />
        </Animated.View>
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: palette.wine1, overflow: 'hidden' }, cardStyle]} pointerEvents="none">
          <Animated.View style={[StyleSheet.absoluteFill, photoStyle]}>
            {cur.photo ? (
              <Image source={photoSource(cur.photo.url)} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={cur.zoom ? 'top' : 'center'}
                transition={reduce ? 0 : { duration: 300, effect: 'cross-dissolve' }} accessible={false} />
            ) : null}
          </Animated.View>
          <LinearGradient colors={['rgba(20,8,12,0.42)', 'rgba(20,8,12,0)', 'rgba(26,10,15,0)', 'rgba(26,10,15,0.88)']} locations={[0, 0.2, 0.42, 0.8]}
            style={StyleSheet.absoluteFill} pointerEvents="none" />
          <Animated.View style={[styles.stamp, { start: space.xl, backgroundColor: palette.grenat }, yesStyle]} pointerEvents="none">
            <Text variant="heading" style={styles.stampText}>{t('story.like')}</Text>
          </Animated.View>
          <Animated.View style={[styles.stamp, { end: space.xl, backgroundColor: 'rgba(42,20,24,0.55)', borderWidth: 1, borderColor: 'rgba(255,246,236,0.4)' }, noStyle]} pointerEvents="none">
            <Text variant="heading" style={styles.stampText}>{t('pick.pass')}</Text>
          </Animated.View>
          {/* Words: the name stays, the answer changes with the page. */}
          <View style={{ position: 'absolute', start: space.xl, end: space.xl, bottom: bottom + 92 }} pointerEvents="none">
            <Animated.View entering={reduce ? undefined : FadeInDown.duration(440).easing(OUT)}>
              <Text variant="hero" accessibilityRole="header" numberOfLines={1} style={{ color: CREAM, fontSize: 34, lineHeight: 38 }}>
                {p.firstName}<Text variant="hero" style={{ color: 'rgba(255,246,236,0.85)', fontFamily: fonts.displayMedium, fontSize: 24 }}>{`  ${p.age}`}</Text>
              </Text>
              <Text variant="label" numberOfLines={1} style={{ color: 'rgba(255,246,236,0.86)', marginTop: 2 }}>
                {[job, city].filter(Boolean).join(' · ')}{p.verified && !p.isDemo ? `  ·  ${t('pick.verified')}` : ''}
              </Text>
            </Animated.View>
            <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: 'rgba(255,246,236,0.28)', minHeight: 84 }}>
              <Animated.View key={page} entering={reduce ? undefined : (dir > 0 ? FadeInRight : FadeInLeft).duration(300)}>
                <BlockView block={cur.block} />
              </Animated.View>
            </View>
          </View>
      </Animated.View>
      {/* The touch surface stays still while the card moves (measuring a moving view would fight the finger). */}
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill}
          accessible accessibilityRole="adjustable" accessibilityLabel={`${p.firstName}, ${p.age}. ${t('story.pageOf', { current: page + 1, total: pages.length })}`}
          accessibilityHint={t('story.hint')}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? 1 : -1)} />
      </GestureDetector>
      {/* Above the card so they never move with it: how far along, the switch, the badge. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: insetTop + 6, start: space.md, end: space.md, flexDirection: 'row', gap: 4 }}>
        {pages.map((_, i) => <Segment key={i} state={i < page ? 'done' : i === page ? 'now' : 'next'} reduce={reduce} />)}
      </View>
      {top ? <View style={{ position: 'absolute', top: insetTop + 18, start: space.lg, end: space.lg }}>{top}</View> : null}
      {p.isDemo ? <View pointerEvents="none" style={{ position: 'absolute', top: insetTop + 64, start: space.lg }}><DemoBadge /></View> : null}
      <View style={{ position: 'absolute', start: 0, end: 0, bottom: bottom + 14, flexDirection: 'row', justifyContent: 'center', gap: space.xxl }}>
        <Round label={t('pick.pass')} hint={t('pick.passHint')} onPress={pass} glass><Icon name="close" size={24} color={CREAM} /></Round>
        <Round label={t('story.likeA11y', { name: p.firstName })} onPress={like}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 62, height: 62, borderRadius: 31, borderWidth: 2, borderColor: palette.amber }, ringStyle]} />
          <Animated.View style={heartStyle}><Icon name="heart" size={26} color={CREAM} filled /></Animated.View>
        </Round>
      </View>
    </View>
  );
}

/** The person's own words for this page. */
function BlockView({ block }: { block: Block }) {
  if (block.kind === 'none') return null;
  const small = <Text variant="caption" style={{ color: 'rgba(255,246,236,0.75)', marginBottom: 3 }}>{block.title}</Text>;
  if (block.kind === 'prompt') return <View>{small}<Text variant="quote" numberOfLines={4} style={{ color: CREAM, fontSize: 21, lineHeight: 27 }}>{block.answer}</Text></View>;
  if (block.kind === 'why') return <View style={{ gap: 4 }}>{small}{block.lines.map((l) => <Text key={l} variant="bodyStrong" style={{ color: CREAM }}>{l}</Text>)}</View>;
  return (
    <View>
      {small}
      {block.note ? <Text variant="quote" numberOfLines={3} style={{ color: CREAM, fontSize: 20, lineHeight: 26, marginBottom: space.sm }}>{block.note}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {block.chips.map((c) => (
          <View key={c} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: 'rgba(255,246,236,0.16)', borderWidth: 1, borderColor: 'rgba(255,246,236,0.28)' }}>
            <Text variant="caption" style={{ color: CREAM }}>{c}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** One thin segment per page; the current one fills in. Never on a timer. */
function Segment({ state, reduce }: { state: 'done' | 'now' | 'next'; reduce: boolean }) {
  const v = useSharedValue(state === 'done' || reduce && state === 'now' ? 1 : 0);
  useEffect(() => {
    v.value = state === 'next' ? 0 : state === 'done' || reduce ? 1 : withTiming(1, { duration: 320, easing: OUT });
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const fill = useAnimatedStyle(() => ({ width: `${v.value * 100}%` }));
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,246,236,0.35)', overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', backgroundColor: CREAM }, fill]} />
    </View>
  );
}

/** Round button at thumb height; it gives way under the finger (feedback on touch, not on release). */
function Round({ label, hint, onPress, glass, children }: { label: string; hint?: string; onPress: () => void; glass?: boolean; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} hitSlop={8}
      style={({ pressed }) => ({ width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center',
        backgroundColor: glass ? 'rgba(255,246,236,0.16)' : palette.grenat, borderWidth: glass ? 1 : 0, borderColor: 'rgba(255,246,236,0.42)',
        transform: [{ scale: pressed ? 0.9 : 1 }] })}>
      {children}
    </Pressable>
  );
}

/** Pages: first answer, Jewish life, the other answers, then why we suggest them. Photos follow in order. */
function usePages(p: ProfilePublic, reasons?: Recommendation['reasons']): Page[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const has = (k: string) => {
      const a = (p.jewishLife as Record<string, { value?: unknown; preferNotToSay?: boolean } | undefined>)[k];
      return !!a && a.value !== null && a.value !== undefined && a.value !== '' && !a.preferNotToSay;
    };
    const prompt = (q: ProfilePublic['prompts'][number]): Block => ({ kind: 'prompt', id: q.id, title: t(`prompts.${q.id}`, { defaultValue: q.id }), answer: q.answer });
    const life = JEWISH_FIELDS.filter((f) => has(f.key) && f.kind !== 'text');
    const about = ABOUT_FIELDS.filter((f) => has(f.key) && f.key !== 'job');
    const chips = [...life.map((f) => answerLabel(t, f, p.jewishLife[f.key])), ...about.map((f) => answerLabel(t, f, p.jewishLife[f.key]))].filter(Boolean).slice(0, 6);
    const note = life.map((f) => p.jewishLife[f.key]?.note).find(Boolean) ?? undefined;
    const why = (reasons ?? []).slice(0, 2).map((r) => {
      const key = r.key.replace(/^reason\./, '');
      return t(`reason.${key}`, { ...(r.params ?? {}), defaultValue: '' }) || t('reason.fits_your_criteria');
    });
    const [first, ...others] = p.prompts;
    const blocks: Block[] = [];
    if (first) blocks.push(prompt(first));
    else if (p.headline) blocks.push({ kind: 'prompt', id: 'headline', title: t('story.about'), answer: p.headline });
    if (chips.length) blocks.push({ kind: 'life', title: t('jl.sharedTitle'), chips, note: note ?? undefined });
    others.forEach((q) => blocks.push(prompt(q)));
    if (why.length) blocks.push({ kind: 'why', title: t('forYou.whyName', { name: p.firstName }), lines: why });
    if (!blocks.length) blocks.push({ kind: 'none' });
    const n = p.photos.length;
    // More words than photos: a photo comes back, framed closer, so two pages never look the same.
    return blocks.map((block, i) => ({ block, photo: n ? p.photos[i % n] : undefined, zoom: n > 0 && i >= n }));
  }, [p, reasons, t]);
}

const styles = StyleSheet.create({
  stamp: { position: 'absolute', top: '24%', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 12 },
  stampText: { color: CREAM },
});
