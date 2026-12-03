import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { Like, ProfilePublic } from '@kapara/shared';
import { isNoRoseError } from '@kapara/config';
import { hitSlop, radius, space } from '@kapara/design';
import { useAddLikeWord, useSendLike } from '../api/hooks';
import { DEMO_MODE } from '../api/client';
import { CLOUD } from '../cloud/client';
import { photoSource } from '../demo/images';
import { isQuotaError, remaining } from '../premium/plans';
import { openPaywall, usePlan } from '../premium/store';
import { isRoseAlreadySent, openRoses, rosesLeft, useRoses, useSendRose } from '../premium/roses';
import { useTheme } from '../theme';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';

/** What was just liked, kept after the screen moved on to the next profile. */
export interface JustLiked { like: Like; name: string; photoUrl?: string; answer?: string }

/** The line said once a like is sent (or matched), the same on every screen. */
export function sentNotice(t: TFunction, p: ProfilePublic, matched: boolean) {
  if (matched) return t('pick.matched', { name: p.firstName });
  return t(CLOUD ? (p.isDemo ? 'cloud.sentToDemo' : 'pick.sent') : DEMO_MODE ? 'pick.sentDemo' : 'pick.sent');
}

/**
 * A photo or an answer is liked in one gesture (its heart, or a double-tap on
 * a photo): no sheet, no required word, no second confirmation. The like leaves at once; the heart has time to bloom before
 * the screen moves on (`onSent`). Then `AfterLikeBar` offers, for a few
 * seconds, to add a word or turn it into a rose: both optional.
 *
 * `like()` answers false when nothing is sent (no reaction left today: the
 * offers open instead), so the photo does not show a heart for nothing.
 */
export function useQuickLike(onSent: (matched: boolean, p: ProfilePublic) => void) {
  const { t } = useTranslation();
  const send = useSendLike();
  const plan = usePlan();
  const left = plan.data ? remaining(plan.data.limits, plan.data.used, 'like') : null;
  const [after, setAfter] = useState<JustLiked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const liked = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const like = (p: ProfilePublic, target: Like['target']): boolean => {
    // Already liked in this visit: the heart again, nothing sent twice.
    if (liked.current.has(p.id)) return true;
    if (left === 0 || send.isPending) { if (left === 0) openPaywall('like'); return left !== 0; }
    const l: Like = { toProfileId: p.id, target };
    const photoUrl = target.kind === 'photo' ? p.photos.find((ph) => ph.id === target.id)?.url : undefined;
    const answer = target.kind === 'prompt' ? p.prompts.find((q) => q.id === target.id)?.answer : undefined;
    const started = Date.now();
    setError(null);
    setAfter(null);
    send.mutate(l, {
      onSuccess: (r) => {
        liked.current.add(p.id);
        // Let the heart finish (~0.7 s) before the page changes.
        timer.current = setTimeout(() => {
          onSent(r.matched, p);
          if (!r.matched) setAfter({ like: l, name: p.firstName, photoUrl, answer });
        }, Math.max(0, 700 - (Date.now() - started)));
      },
      onError: (e) => { if (isQuotaError(e)) openPaywall('like'); else setError(t('liked.quickError')); },
    });
    return true;
  };
  return { like, after, dismiss: () => setAfter(null), error, sending: send.isPending };
}

/**
 * The quiet line under the page after a like: "You like X's photo", then
 * "Add a word?" and the rose. It leaves by itself after a few seconds;
 * ignoring it is fine, the like is already sent.
 */
export function AfterLikeBar({ after, error, onDismiss }: { after: JustLiked | null; error?: string | null; onDismiss: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [writing, setWriting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const roses = useRoses();
  const sendRose = useSendRose();
  const roseCount = roses.data ? rosesLeft(roses.data) : null;
  const key = after ? `${after.like.toProfileId}` : '';

  useEffect(() => { setDone(null); setWriting(false); sendRose.reset(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaves by itself: 8 s to decide, 2.5 s for a confirmation. Never while writing.
  useEffect(() => {
    if (!after || writing) return;
    const id = setTimeout(onDismiss, done ? 2500 : 8000);
    return () => clearTimeout(id);
  }, [after, writing, done]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !after) return <Text variant="caption" style={{ color: c.danger, textAlign: 'center' }} accessibilityLiveRegion="polite">{error}</Text>;
  if (!after) return null;

  const rose = () => {
    if (roseCount === 0) { openRoses(); return; }
    sendRose.mutate(after.like, {
      onSuccess: () => setDone(t('liked.roseSent', { name: after.name })),
      onError: (e) => {
        if (isNoRoseError(e)) openRoses();
        else setDone(isRoseAlreadySent(e) ? t('roses.alreadySent', { name: after.name }) : t('pick.sendError'));
      },
    });
  };

  return (
    <Animated.View key={key} entering={FadeInDown.duration(260)} exiting={FadeOut.duration(200)} style={{ gap: space.sm, paddingBottom: space.xs }} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="heart" size={14} color={c.accent} filled />
        </View>
        <Text variant="label" style={{ flex: 1 }} numberOfLines={2}>{done ?? t(after.like.target.kind === 'prompt' ? 'liked.quickSentAnswer' : 'liked.quickSent', { name: after.name })}</Text>
        {done ? null : (
          <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={t('ui.close')} hitSlop={10}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={16} color={c.textSubtle} />
          </Pressable>
        )}
      </View>
      {done ? null : (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Pressable onPress={() => setWriting(true)} accessibilityRole="button"
            style={({ pressed }) => ({ flex: 3, minHeight: hitSlop, flexDirection: 'row', gap: space.xs, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm,
              borderRadius: radius.pill, backgroundColor: pressed ? c.surfaceAlt : c.accentSoft })}>
            <Text variant="label" tone="accent" numberOfLines={1}>{t('liked.addWord')}</Text>
          </Pressable>
          <Pressable onPress={rose} disabled={sendRose.isPending} accessibilityRole="button" accessibilityLabel={roseCount === 0 ? t('roses.getMore') : t('liked.roseInstead')} accessibilityHint={t('roses.sendHint', { name: after.name })}
            style={({ pressed }) => ({ flex: 2, minHeight: hitSlop, flexDirection: 'row', gap: space.xs, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm,
              borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, opacity: sendRose.isPending ? 0.5 : 1, backgroundColor: pressed ? c.surfaceAlt : c.bg })}>
            <Icon name="rose" size={18} color={c.accent} />
            <Text variant="label" numberOfLines={1}>{t('liked.roseShort')}</Text>
          </Pressable>
        </View>
      )}
      <WordSheet after={writing ? after : null} onClose={() => setWriting(false)} onSent={() => { setWriting(false); setDone(t('liked.wordSent')); }} />
    </Animated.View>
  );
}

/** "A word for X?": the liked photo small, one field, one button. */
function WordSheet({ after, onClose, onSent }: { after: JustLiked | null; onClose: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [word, setWord] = useState('');
  const add = useAddLikeWord();
  useEffect(() => { if (after) { setWord(''); add.reset(); } }, [after]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!after) return null;
  const tooLate = add.isError && /like_not_found/.test(String(add.error?.message));
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        {after.photoUrl ? (
          <View style={{ width: 56, height: 70, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.surfaceAlt }}>
            <Image source={photoSource(after.photoUrl)} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" accessibilityIgnoresInvertColors />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" accessibilityRole="header">{t('liked.addWordTitle', { name: after.name })}</Text>
          {after.answer ? <Text variant="quote" numberOfLines={2} style={{ fontSize: 17, lineHeight: 22 }}>« {after.answer} »</Text> : null}
          <Text variant="caption" tone="textMuted">{t('liked.alreadySentNote', { name: after.name })}</Text>
        </View>
      </View>
      <Field label={t('liked.wordFor', { name: after.name })} placeholder={t('forYou.commentPlaceholder')} value={word} onChangeText={setWord}
        maxLength={200} multiline counter autoFocus hint={t('liked.commentHint', { name: after.name })} />
      {add.isError ? <Text variant="caption" style={{ color: c.danger }}>{tooLate ? t('liked.wordTooLate') : t('liked.wordError')}</Text> : null}
      <Button kind="accent" label={t('liked.sendWord')} disabled={!word.trim()} loading={add.isPending}
        onPress={() => add.mutate({ like: after.like, word }, { onSuccess: onSent })} />
    </Sheet>
  );
}
