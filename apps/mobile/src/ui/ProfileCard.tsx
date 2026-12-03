import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import type { ProfilePublic, Recommendation } from '@kapara/shared';
import { radius, shadow, space } from '@kapara/design';
import { photoSource } from '../demo/images';
import { ABOUT_FIELDS, answerLabel, JEWISH_FIELDS } from '../me/fields';
import { cityOf } from '../me/identity';
import { useTheme } from '../theme';
import { useMe } from '../me/store';
import { DemoBadge } from './DemoBadge';
import { Icon } from './Icon';
import { useLayout } from './layout';
import { Text } from './Text';
import { imageFade } from './imageFade';
import { LikeBurst, useTaps } from './LikeBurst';

export type ReactTarget = { kind: 'photo' | 'prompt'; id: string };

/**
 * Editorial profile: hero photo, why we suggest it, then prompts and photos
 * interleaved, and only the Jewish-life answers this person chose to share.
 * Every photo and answer has its own "react" control — first contact is
 * always about something specific. Pass no `onReact` for a read-only preview.
 *
 * Responsive: one column on phones (photos capped to ~60 % of the screen
 * height so name, reasons and actions stay close), two columns from 720 px
 * of available width (photos on the left at a fixed width, words on the right).
 */
export function ProfileCard({ profile: p, reasons, onReact, onOpenPhoto, onLike }: {
  profile: ProfilePublic; reasons?: Recommendation['reasons']; onReact?: (target: ReactTarget) => void;
  /** Tapping a photo opens it full screen (index in profile.photos). */
  onOpenPhoto?: (index: number) => void;
  /**
   * One gesture likes: the heart of a photo or an answer (or a double-tap on a photo), no sheet.
   * Answers false when nothing was sent (e.g. no reaction left), so no heart blooms.
   * Without it, hearts fall back to `onReact` (the sheet).
   */
  onLike?: (target: ReactTarget) => boolean;
}) {
  const { t } = useTranslation();
  const { contentWidth, height } = useLayout();
  // Real width of the card's container (a preview inside a narrower page
  // must not pick the two-column layout); first frame uses the page estimate.
  const [measured, setMeasured] = useState(0);
  const available = measured || contentWidth('wide');
  const onLayout = (e: LayoutChangeEvent) => setMeasured(Math.round(e.nativeEvent.layout.width));
  const twoCol = available >= 700;
  const [first, ...photos] = p.photos;
  const photoMax = Math.max(280, Math.round(height * (height < 700 ? 0.52 : 0.64)));
  // A suggestion: the main photo leaves room for the first reasons above the pinned actions.
  const heroMax = reasons ? Math.max(260, Math.round(height * (height < 700 ? 0.40 : 0.46))) : photoMax;

  const likeOf = (target: ReactTarget) => onLike ? () => onLike(target) : onReact ? () => { onReact(target); return false; } : undefined;
  const prompt = (q: ProfilePublic['prompts'][number]) => <PromptBlock key={`q-${q.id}`} q={q} onLike={likeOf({ kind: 'prompt', id: q.id })} quick={!!onLike} />;
  const photo = (ph: ProfilePublic['photos'][number], style?: object) => (
    <PhotoBlock key={`p-${ph.id}`} profile={p} photo={ph} maxHeight={twoCol ? undefined : photoMax} style={style}
      onOpen={onOpenPhoto ? () => onOpenPhoto(p.photos.indexOf(ph)) : undefined}
      onLike={likeOf({ kind: 'photo', id: ph.id })} quick={!!onLike} />
  );
  const hero = first ? <Hero profile={p} photo={first} maxHeight={twoCol ? undefined : heroMax} onOpen={onOpenPhoto ? () => onOpenPhoto(0) : undefined}
    onLike={likeOf({ kind: 'photo', id: first.id })} quick={!!onLike} /> : null;
  // Hinge-like first contact, said once: a heart on each photo and each answer.
  const howTo = onReact || onLike ? <HowToReact name={p.firstName} quick={!!onLike} key="how" /> : null;
  const intro = p.headline || p.languages.length ? (
    <View style={{ gap: space.sm }}>
      {p.headline ? <Text variant="heading">{p.headline}</Text> : null}
      {p.languages.length ? <Text variant="caption" tone="textMuted">{t('pick.speaks', { list: p.languages.map((l) => t(`lang.${l}`, { defaultValue: l })).join(', ') })}</Text> : null}
    </View>
  ) : null;
  // Shown whenever this is a suggestion (reasons given, even an empty list).
  const why = reasons ? <Why reasons={reasons} profile={p} /> : null;

  if (twoCol) {
    const photoCol = Math.min(400, Math.round(available * 0.42));
    return (
      <View onLayout={onLayout} style={{ marginHorizontal: space.lg, flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' }}>
        <View style={{ width: photoCol, gap: space.lg }}>
          {[hero, ...photos.map((ph) => photo(ph))].map((b, i) => <Rise key={i} i={i}>{b}</Rise>)}
        </View>
        <View style={{ flex: 1, gap: space.lg, maxWidth: 560 }}>
          {[howTo, why, intro, ...p.prompts.map(prompt), <SharedLife profile={p} key="life" />].map((b, i) => <Rise key={i} i={i + 1}>{b}</Rise>)}
        </View>
      </View>
    );
  }

  // Phone rhythm: answer, photo, (life), answer, photo, answer…
  const blocks: ReactNode[] = [];
  const prompts = [...p.prompts];
  const rest = [...photos];
  const shared = <SharedLife profile={p} key="life" />;
  for (let i = 0; prompts.length || rest.length; i++) {
    const q = prompts.shift();
    if (q) blocks.push(prompt(q));
    const ph = rest.shift();
    if (ph) blocks.push(photo(ph));
    if (i === 0) blocks.push(shared);
  }
  if (!blocks.includes(shared)) blocks.push(shared);

  return (
    <View onLayout={onLayout} style={{ marginHorizontal: space.lg, gap: space.lg }}>
      <Rise i={0}>{hero}</Rise>
      {howTo ? <Rise i={1}>{howTo}</Rise> : null}
      <Rise i={1}>{why}</Rise>
      {intro ? <Rise i={2}><View style={{ paddingHorizontal: space.xs }}>{intro}</View></Rise> : null}
      {blocks.map((b, i) => <Rise key={i} i={i + 3}>{b}</Rise>)}
    </View>
  );
}

/** Blocks rise into place one after the other: calm, eased, no bounce. */
function Rise({ i, children }: { i: number; children: ReactNode }) {
  if (!children) return null;
  return <Animated.View entering={FadeInDown.delay(70 * Math.min(i, 6)).duration(520)}>{children}</Animated.View>;
}

/** Main photo with name, age, city and badges over a soft gradient. Faces stay in the upper part (contentPosition top). */
function Hero({ profile: p, photo, maxHeight, onLike, quick, onOpen }: { profile: ProfilePublic; photo: ProfilePublic['photos'][number]; maxHeight?: number; onLike?: () => boolean; quick?: boolean; onOpen?: () => void }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const [burst, like] = useBurst(onLike);
  const onReact = onLike;
  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: c.surfaceAlt, width: '100%', aspectRatio: 4 / 5, maxHeight, alignSelf: 'center' }}>
      <OpenPhoto onOpen={onOpen} onDouble={quick ? like : undefined}>
        <Image source={photoSource(photo.url)} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" transition={imageFade(300)}
          accessibilityLabel={photo.caption ?? t('pick.photoOf', { name: p.firstName, n: 1 })} />
      </OpenPhoto>
      <LinearGradient colors={['transparent', 'rgba(10,10,12,0.30)', 'rgba(10,10,12,0.74)']} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '46%' }} pointerEvents="none" />
      {p.isDemo ? <View style={{ position: 'absolute', top: space.lg, start: space.lg }}><DemoBadge /></View> : null}
      {/* After Raya: the first name alone, large and light; the facts on one quiet tracked line. */}
      <View style={{ position: 'absolute', start: space.xl, end: onReact ? 84 : space.xl, bottom: space.xl, gap: 6 }}>
        <Text variant="hero" style={{ color: '#FFFFFF', fontSize: 42, lineHeight: 46 }} accessibilityRole="header" numberOfLines={1}
          accessibilityLabel={`${p.firstName}, ${p.age}`}>{p.firstName}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
          <Text variant="overline" style={{ color: 'rgba(255,255,255,0.92)' }}>{[String(p.age), p.regionCode ? cityOf(p.regionCode) : p.city].filter(Boolean).join('  ·  ')}</Text>
          {/* "Verified" only after a real check: never on a demo profile. */}
          {p.verified && !p.isDemo ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Text variant="overline" style={{ color: 'rgba(255,255,255,0.5)' }}>·</Text>
              <Icon name="check" size={13} color="rgba(255,255,255,0.92)" />
              <Text variant="overline" style={{ color: 'rgba(255,255,255,0.92)' }}>{t('pick.verified')}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <LikeBurst play={burst} />
      {onReact ? <ReactButton label={quick ? t('liked.likeThisPhoto') : t('pick.reactToPhoto')} onPress={like} filled={burst > 0} /> : null}
    </View>
  );
}

function PhotoBlock({ profile: p, photo, maxHeight, style, onLike, quick, onOpen }: { profile: ProfilePublic; photo: ProfilePublic['photos'][number]; maxHeight?: number; style?: object; onLike?: () => boolean; quick?: boolean; onOpen?: () => void }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const [burst, like] = useBurst(onLike);
  const onReact = onLike;
  return (
    <View style={[{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: c.surfaceAlt, width: '100%', aspectRatio: 4 / 5, maxHeight, alignSelf: 'center' }, style]}>
      <OpenPhoto onOpen={onOpen} onDouble={quick ? like : undefined}>
        <Image source={photoSource(photo.url)} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" transition={imageFade(300)}
          accessibilityLabel={photo.caption ?? t('pick.photoOf', { name: p.firstName, n: p.photos.indexOf(photo) + 1 })} />
      </OpenPhoto>
      {photo.caption ? (
        <View style={{ position: 'absolute', start: space.md, end: onReact ? 76 : space.md, bottom: space.md, backgroundColor: 'rgba(10,10,12,0.6)', borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm }}>
          <Text variant="caption" style={{ color: '#fff' }} numberOfLines={3}>{photo.caption}</Text>
        </View>
      ) : null}
      <LikeBurst play={burst} size={88} />
      {onReact ? <ReactButton label={quick ? t('liked.likeThisPhoto') : t('pick.reactToPhoto')} onPress={like} filled={burst > 0} /> : null}
    </View>
  );
}

/** Plays the heart only when the like was really sent. */
function useBurst(onLike?: () => boolean): [number, () => void] {
  const [burst, setBurst] = useState(0);
  return [burst, () => { if (onLike?.()) setBurst((n) => n + 1); }];
}

function PromptBlock({ q, onLike, quick }: { q: ProfilePublic['prompts'][number]; onLike?: () => boolean; quick?: boolean }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const title = t(`prompts.${q.id}`, { defaultValue: q.id });
  const [burst, like] = useBurst(onLike);
  const onReact = onLike;
  return (
    <View style={{ backgroundColor: c.bg, borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, padding: space.xl, paddingBottom: onReact ? space.xxl + space.sm : space.xl, gap: space.md }}
      accessibilityLabel={`${title}. ${q.answer}`}>
      <Text variant="overline" tone="highlight">{title}</Text>
      <Text variant="quote" style={{ fontSize: 25, lineHeight: 32, paddingEnd: onReact ? space.xl : 0 }}>{q.answer}</Text>
      {onReact ? <ReactButton inline label={quick ? t('liked.likeThisAnswer', { what: title }) : t('pick.reactTo', { what: title })} onPress={like} filled={burst > 0} /> : null}
      <LikeBurst play={burst} size={64} />
    </View>
  );
}

/**
 * "Why this suggestion": built only from answers both people chose to share
 * and from the criteria the member set. The first two reasons are shown
 * plainly; the others on request. What the two have in common (languages)
 * follows, then how to correct it: the member's own criteria are one tap away.
 * No score is ever shown.
 */
function Why({ reasons, profile: p }: { reasons: Recommendation['reasons']; profile: ProfilePublic }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const myLanguages = useMe((s) => s.languages);
  // The API sends full keys ("reason.nearby"), the demo data short ones ("nearby").
  const say = (r: Recommendation['reasons'][number]) => {
    const key = r.key.replace(/^reason\./, '');
    return t(`reason.${key}`, { ...(r.params ?? {}), defaultValue: '' }) || t('reason.fits_your_criteria');
  };
  const shown = all ? reasons : reasons.slice(0, 2);
  const hidden = reasons.length - shown.length;
  const common = p.languages.filter((l) => myLanguages.includes(l)).map((l) => t(`lang.${l}`, { defaultValue: l }));
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.lg, gap: space.md }}>
      <View accessible accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="sparkle" size={16} color={c.highlight} filled />
        <Text variant="overline" tone="highlight">{t('forYou.whyName', { name: p.firstName })}</Text>
      </View>
      <View style={{ gap: space.sm }} accessible accessibilityLabel={shown.map(say).join('. ') || t('forYou.noReason')}>
        {shown.length ? shown.map((r) => (
          <View key={r.key + JSON.stringify(r.params ?? {})} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent, marginTop: 9 }} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>{say(r)}</Text>
          </View>
        )) : <Text tone="textMuted">{t('forYou.noReason')}</Text>}
      </View>
      {hidden > 0 || all && reasons.length > 2 ? (
        <Pressable onPress={() => setAll(!all)} accessibilityRole="button" style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text variant="label" tone="accent">{all ? t('forYou.lessReasons') : t('forYou.moreReasons', { count: hidden })}</Text>
        </Pressable>
      ) : null}
      {common.length ? (
        <View style={{ gap: space.xs }}>
          <Text variant="caption" tone="textMuted">{t('forYou.inCommon')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {common.map((l) => (
              <View key={l} style={{ paddingHorizontal: space.md, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: c.accentSoft }}>
                <Text variant="label" tone="accent">{l}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.sm, gap: 2 }}>
        {/* No link to my own criteria here (Avishay, 3/12): someone else's profile is about them. */}
        <Text variant="caption" tone="textSubtle">{t('pick.whyFootnote')}</Text>
      </View>
    </View>
  );
}

/** Only the answers this person shared with the viewer (filtered server-side). */
function SharedLife({ profile: p }: { profile: ProfilePublic }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const has = (k: (typeof JEWISH_FIELDS)[number]['key']) => { const a = p.jewishLife[k]; return !!a && a.value !== null && a.value !== undefined && !a.preferNotToSay; };
  const items = JEWISH_FIELDS.filter((f) => has(f.key)).map((f) => {
    const a = p.jewishLife[f.key]!;
    return { key: f.key, label: t(`jl.short.${f.key}`), text: answerLabel(t, f, a), note: a.note };
  });
  // Height, job, situation, habits: one short line, like the info row of other apps.
  const about = ABOUT_FIELDS.filter((f) => has(f.key)).map((f) => answerLabel(t, f, p.jewishLife[f.key]));
  if (!items.length && !about.length) return null;
  return (
    <View style={{ backgroundColor: c.surfaceAlt, borderRadius: radius.lg, padding: space.xl, gap: space.lg }}>
      {about.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityLabel={about.join(', ')}>
          {about.map((x) => (
            <View key={x} style={{ paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border }}>
              <Text variant="caption">{x}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {items.length ? <>
      <View style={{ gap: space.xs }}>
        <Text variant="overline" tone="textMuted" accessibilityRole="header">{t('jl.sharedTitle')}</Text>
        <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' }}>
          <Icon name="eye" size={16} color={c.textSubtle} />
          <Text variant="caption" tone="textSubtle" style={{ flex: 1 }}>{t('ux.sharedNote', { name: p.firstName })}</Text>
        </View>
      </View>
      {items.map((it) => (
        <View key={it.key} style={{ gap: 2 }}>
          <Text variant="caption" tone="textMuted">{it.label}</Text>
          <Text variant="bodyStrong">{it.text}</Text>
          {it.note ? <Text variant="quote" style={{ fontSize: 19, lineHeight: 24 }}>« {it.note} »</Text> : null}
        </View>
      ))}
      </> : null}
    </View>
  );
}

/** The photo itself opens full screen when the screen offers it. */
/** With `onDouble`: one tap opens, two taps like (the heart stays for those who prefer it). */
function OpenPhoto({ onOpen, onDouble, children }: { onOpen?: () => void; onDouble?: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const tap = useTaps(onOpen, onDouble);
  if (!onOpen && !onDouble) return <>{children}</>;
  return (
    <Pressable onPress={tap} accessibilityRole="imagebutton" accessibilityHint={onDouble ? t('liked.doubleTapHint') : t('liked.openPhotoHint')}
      accessibilityActions={onDouble ? [{ name: 'like', label: t('liked.likeThisPhoto') }] : undefined}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'like') onDouble?.(); }}
      style={{ width: '100%', height: '100%' }}>
      {children}
    </Pressable>
  );
}

/** One quiet line under the main photo: what to do, and what the other person will see. */
function HowToReact({ name, quick }: { name: string; quick?: boolean }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="heart" size={15} color={c.accent} />
      </View>
      <Text variant="caption" tone="textMuted" style={{ flex: 1 }}>{t(quick ? 'liked.howToQuick' : 'liked.howTo', { name })}</Text>
    </View>
  );
}

function ReactButton({ label, onPress, inline, filled }: { label: string; onPress: () => void; inline?: boolean; filled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => [{
        width: 52, height: 52, borderRadius: 26, borderWidth: inline ? 1 : 0, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center',
        transform: [{ scale: pressed ? 0.9 : 1 }],
      }, inline ? { position: 'absolute', end: space.md, bottom: space.md, width: 44, height: 44, borderRadius: 22, backgroundColor: c.bg } : { position: 'absolute', end: space.lg, bottom: space.lg }, shadow.float]}>
      <Icon name="heart" size={inline ? 20 : 24} color={c.accent} filled={filled} />
    </Pressable>
  );
}
