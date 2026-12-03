import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ProfilePublic } from '@kapara/shared';
import { radius, space } from '@kapara/design';
import { DEMO_MODE } from '../api/client';
import { CLOUD } from '../cloud/client';
import { useSendLike } from '../api/hooks';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Field } from './Field';
import { Icon } from './Icon';
import type { ReactTarget } from './ProfileCard';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { photoSource } from '../demo/images';
import { isQuotaError, remaining } from '../premium/plans';
import { openPaywall, usePlan } from '../premium/store';
import { isNoRoseError } from '@kapara/config';
import { isRoseAlreadySent, openRoses, rosesLeft, useRoses, useSendRose } from '../premium/roses';

/** What the sheet opens on: one element, or the choice among all of them. */
export type ReactSheetTarget = ReactTarget | 'choose';

/**
 * Reacting to one photo or one answer, with an optional word — the way
 * first contact works on ZIV: always about something specific.
 *
 * Opened from a heart, it shows that element large. Opened from the general
 * "React" button, it first asks which photo or answer, then the same.
 * The liked element travels with the like: the other person sees it.
 */
export function ReactSheet({ profile, target, onClose, onDone, onLikePhoto }: {
  profile?: ProfilePublic; target: ReactSheetTarget | null; onClose: () => void; onDone: (matched: boolean) => void;
  /** Photos are liked in one gesture: picking one in the list sends the like at once (no second step). */
  onLikePhoto?: (photoId: string) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [comment, setComment] = useState('');
  const [picked, setPicked] = useState<ReactTarget | null>(null);
  const send = useSendLike();
  const plan = usePlan();
  const left = plan.data ? remaining(plan.data.limits, plan.data.used, 'like') : null;
  const roses = useRoses();
  const sendRose = useSendRose();
  const roseCount = roses.data ? rosesLeft(roses.data) : null;
  useEffect(() => {
    if (!target) return;
    setComment(''); send.reset(); sendRose.reset();
    setPicked(target === 'choose' ? null : target);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  const prompt = picked?.kind === 'prompt' ? profile?.prompts.find((q) => q.id === picked.id) : undefined;
  const photo = picked?.kind === 'photo' ? profile?.photos.find((p) => p.id === picked.id) : undefined;
  const name = profile?.firstName ?? '';

  const submit = () => {
    if (!profile || !picked) return;
    // Today's reactions are used: the database refused it. Offer more, calmly.
    if (left === 0) { onClose(); openPaywall('like'); return; }
    send.mutate({ toProfileId: profile.id, target: picked, comment: comment.trim() || undefined }, {
      onSuccess: (r) => onDone(r.matched),
      onError: (e) => { if (isQuotaError(e)) { onClose(); openPaywall('like'); } },
    });
  };

  // A rose: the like goes first in their list, set apart. One free each month, more to buy.
  const submitRose = () => {
    if (!profile || !picked) return;
    if (roseCount === 0) { onClose(); openRoses(); return; }
    sendRose.mutate({ toProfileId: profile.id, target: picked, comment: comment.trim() || undefined }, {
      onSuccess: (r) => onDone(r.matched),
      onError: (e) => { if (isNoRoseError(e)) { onClose(); openRoses(); } },
    });
  };
  const roseError = sendRose.isError && !isNoRoseError(sendRose.error)
    ? (isRoseAlreadySent(sendRose.error) ? t('roses.alreadySent', { name }) : t('pick.sendError')) : null;

  const quota = left != null ? (
    <Text variant="caption" tone="textSubtle" accessibilityLiveRegion="polite">
      {left > 0 ? t('premium.likesLeft', { count: left }) : t('premium.likesNone')}
    </Text>
  ) : null;

  // Step 1 (from the general button): which photo, which answer?
  if (target && !picked) return (
    <Sheet visible onClose={onClose}>
      <View style={{ gap: space.xs }}>
        <Text variant="heading" accessibilityRole="header">{t('liked.chooseTitle', { name })}</Text>
        <Text variant="caption" tone="textMuted">{t(onLikePhoto ? 'liked.chooseBodyQuick' : 'liked.chooseBody', { name })}</Text>
      </View>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.lg }} showsVerticalScrollIndicator={false}>
        {profile?.photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {profile.photos.map((ph, n) => (
              <Pressable key={ph.id} onPress={() => (onLikePhoto ? onLikePhoto(ph.id) : setPicked({ kind: 'photo', id: ph.id }))} accessibilityRole="button"
                accessibilityLabel={`${onLikePhoto ? t('liked.likeThisPhoto') : t('pick.reactToPhoto')}, ${t('pick.photoOf', { name, n: n + 1 })}`}
                style={({ pressed }) => ({ borderRadius: radius.md, overflow: 'hidden', opacity: pressed ? 0.8 : 1 })}>
                <Image source={photoSource(ph.url)} style={{ width: 104, height: 130 }} contentFit="cover" contentPosition="top" accessibilityIgnoresInvertColors />
                <View style={{ position: 'absolute', end: 6, bottom: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="heart" size={16} color={c.accent} />
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {profile?.prompts.map((q) => {
          const title = t(`prompts.${q.id}`, { defaultValue: q.id });
          return (
            <Pressable key={q.id} onPress={() => setPicked({ kind: 'prompt', id: q.id })} accessibilityRole="button" accessibilityLabel={t('pick.reactTo', { what: title })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: c.border,
                backgroundColor: pressed ? c.surfaceAlt : c.surface })}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="overline" tone="highlight" numberOfLines={1}>{title}</Text>
                <Text variant="quote" numberOfLines={2} style={{ fontSize: 17, lineHeight: 22 }}>{q.answer}</Text>
              </View>
              <Icon name="heart" size={20} color={c.accent} />
            </Pressable>
          );
        })}
      </ScrollView>
      {quota}
    </Sheet>
  );

  // Step 2: the element, large, and an optional word.
  return (
    <Sheet visible={!!target} onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
          {photo ? t('liked.likePhotoOf', { name }) : t('liked.likeAnswerOf', { name })}
        </Text>
        {target === 'choose' ? (
          <Pressable onPress={() => setPicked(null)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text variant="label" tone="accent" style={{ textDecorationLine: 'underline' }}>{t('liked.change')}</Text>
          </Pressable>
        ) : null}
      </View>
      {/* The element and the word scroll; the two buttons stay in view on a small phone. */}
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.lg }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {photo ? (
          <View style={{ alignSelf: 'center', width: '46%', maxWidth: 220, aspectRatio: 4 / 5, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: c.surfaceAlt }}>
            <Image source={photoSource(photo.url)} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" accessibilityLabel={photo.caption ?? t('pick.aboutPhoto')} />
            <View style={{ position: 'absolute', end: space.sm, bottom: space.sm, width: 40, height: 40, borderRadius: 20, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="heart" size={20} color={c.accent} filled />
            </View>
          </View>
        ) : prompt ? (
          <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.xl, gap: space.sm }}>
            <Text variant="overline" tone="highlight">{t(`prompts.${prompt.id}`, { defaultValue: prompt.id })}</Text>
            <Text variant="quote" numberOfLines={5} style={{ fontSize: 22, lineHeight: 29 }}>{prompt.answer}</Text>
          </View>
        ) : null}
        {/* On an answer, a word makes the difference: it is offered first, and the keyboard is already open. */}
        <Field label={prompt ? t('liked.wordFor', { name }) : t('pick.commentLabel')} placeholder={prompt ? t('liked.answerPlaceholder') : t('forYou.commentPlaceholder')} value={comment} onChangeText={setComment}
          maxLength={200} multiline counter autoFocus={!!prompt} hint={prompt ? t('liked.answerHint', { name }) : t('liked.commentHint', { name })} />
        {send.isError && !isQuotaError(send.error) ? <Text variant="caption" style={{ color: c.danger }}>{t('pick.sendError')}</Text> : null}
        {DEMO_MODE && !CLOUD ? <Text variant="caption" tone="textSubtle">{t('pick.demoSend')}</Text> : null}
      </ScrollView>
      {quota}
      <Button kind="accent" icon={left === 0 ? undefined : 'heart'} label={left === 0 ? t('premium.seePlans') : comment.trim() ? t('liked.sendWithWord') : t('liked.sendLike')} onPress={submit} loading={send.isPending} disabled={sendRose.isPending} />
      <View style={{ gap: space.xs }}>
        <Button kind="secondary" icon="rose" onPress={submitRose} loading={sendRose.isPending} disabled={send.isPending}
          label={roseCount === 0 ? t('roses.getMore') : t('roses.send')}
          accessibilityHint={t('roses.sendHint', { name })} />
        <Text variant="caption" tone="textSubtle" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
          {roseError ?? (roseCount == null ? t('roses.sendHint', { name }) : roseCount > 0 ? t('roses.left', { count: roseCount }) : t('roses.noneLeft'))}
        </Text>
      </View>
    </Sheet>
  );
}
