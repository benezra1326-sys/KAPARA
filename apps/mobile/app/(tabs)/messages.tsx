import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import type { ConversationSummary } from '@kapara/shared';
import { useLikesInbox } from '../../src/premium/store';
import { useConversations, useIntroInbox } from '../../src/social/api';
import { isUnseen, seenStore, useSeen } from '../../src/social/seen';
import { Avatar, DemoNotice, Loading, Pill, useFormat } from '../../src/social/ui';
import { useTheme } from '../../src/theme';
import { EmptyState, Icon, Screen, Text } from '../../src/ui';

/** Conversations. No read receipts, no unread pressure: just who and what was said last. */
export default function Messages() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useConversations();
  const inbox = useIntroInbox();
  const pending = (inbox.data ?? []).filter((i) => i.myAnswer === 'pending').length;
  const likes = useLikesInbox();
  const noticed = likes.data?.count ?? 0;
  const roses = likes.data?.roses ?? 0;
  useSeen(); // re-render when a conversation is opened
  // On Messages, the likes card is in view: those likes are no longer "new".
  useFocusEffect(useCallback(() => { if (likes.data) seenStore.likes(likes.data.count); }, [likes.data]));
  const all = q.data ?? [];
  // New matches (nothing written yet) get their own row: the first word is where most matches stop.
  const fresh = all.filter((c) => !c.lastMessage);
  const talking = all.filter((c) => c.lastMessage);

  return (
    <Screen title={t('messages.title')} subtitle={t('messages.subtitle')}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); void inbox.refetch(); }} tintColor={c.accent} />}>
      <DemoNotice real />
      {noticed > 0 ? (
        <Pressable onPress={() => router.push('/likes')} accessibilityRole="button"
          style={({ pressed }) => ({ marginHorizontal: space.lg, marginBottom: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: roses > 0 ? 1.5 : 1, borderColor: roses > 0 ? c.accent : c.border, opacity: pressed ? 0.85 : 1, flexDirection: 'row', alignItems: 'center', gap: space.md })}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={roses > 0 ? 'rose' : 'heart'} size={20} color={c.accent} filled />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{t('premium.likesCount', { count: noticed })}</Text>
            <Text variant="caption" tone={roses > 0 ? 'highlight' : 'textMuted'}>
              {roses > 0 ? t('roses.inboxHint', { count: roses }) : likes.data?.locked ? t('premium.likesLockedShort') : t('premium.likesOpen')}
            </Text>
          </View>
          <Icon name={likes.data?.locked && roses === 0 ? 'lock' : 'chevron'} size={20} color={c.textMuted} />
        </Pressable>
      ) : null}
      {pending > 0 ? (
        <Pressable onPress={() => router.push('/introductions')} accessibilityRole="button"
          style={({ pressed }) => ({ marginHorizontal: space.lg, marginBottom: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.accentSoft, opacity: pressed ? 0.85 : 1, flexDirection: 'row', alignItems: 'center', gap: space.md })}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="sparkle" size={20} color={c.accent} filled />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{t('intro.received')}</Text>
            <Text variant="caption" tone="textMuted">{t('intro.subtitle')}</Text>
          </View>
          <Icon name="chevron" size={20} color={c.textMuted} />
        </Pressable>
      ) : null}

      {q.isLoading ? <Loading /> : q.isError ? (
        <EmptyState title={t('common.offline')} action={{ label: t('common.retry'), onPress: () => void q.refetch() }} />
      ) : all.length === 0 ? (
        <EmptyState title={t('messages.empty')} />
      ) : (
        <View style={{ gap: space.xl }}>
          {fresh.length ? (
            <View style={{ gap: space.md }}>
              <Text variant="overline" tone="textMuted" style={{ paddingHorizontal: space.xl }}>{t('messages.newMatches')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.lg }}>
                {fresh.map((conv) => <NewMatch key={conv.id} conv={conv} />)}
              </ScrollView>
            </View>
          ) : null}
          {talking.length ? (
            <View style={{ gap: space.md }}>
              {fresh.length ? <Text variant="overline" tone="textMuted" style={{ paddingHorizontal: space.xl }}>{t('messages.conversations')}</Text> : null}
              <View style={{ marginHorizontal: space.lg, backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
                {talking.map((conv, i) => <ConversationRow key={conv.id} conv={conv} first={i === 0} />)}
              </View>
            </View>
          ) : null}
        </View>
      )}
      <Text variant="caption" tone="textSubtle" style={{ textAlign: 'center', marginTop: space.xl, paddingHorizontal: space.xxl }}>{t('messages.noReceipts')}</Text>
    </Screen>
  );
}

function ConversationRow({ conv, first }: { conv: ConversationSummary; first: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const f = useFormat();
  const last = conv.lastMessage;
  const preview = last ? `${last.mine ? `${t('common.you')} : ` : ''}${last.body}` : t('messages.startHint');
  const origin = conv.origin === 'other' ? '' : t(`messages.origin.${conv.origin}`);
  const unseen = isUnseen(conv);
  return (
    <Pressable onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: conv.id } })} accessibilityRole="button"
      accessibilityLabel={`${conv.other.firstName}. ${unseen ? `${t('messages.unseen')}. ` : ''}${preview}`}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ flexDirection: 'row', gap: space.md, padding: space.lg, alignItems: 'center', backgroundColor: pressed || hovered ? c.surfaceAlt : 'transparent', borderTopWidth: first ? 0 : 1, borderTopColor: c.border })}>
      <Avatar uri={conv.other.photoUrl} name={conv.other.firstName} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{conv.other.firstName}</Text>
          {unseen ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} /> : null}
          <Text variant="caption" tone="textSubtle">{f.when(last?.createdAt ?? conv.createdAt)}</Text>
        </View>
        <Text tone={unseen ? 'text' : last ? 'textMuted' : 'textSubtle'} numberOfLines={1} style={last ? undefined : { fontStyle: 'italic' }}>{preview}</Text>
        {origin && !last ? <Pill label={origin} /> : null}
      </View>
    </Pressable>
  );
}

/** A new match, waiting for a first word: a photo and a first name, one tap to write. */
function NewMatch({ conv }: { conv: ConversationSummary }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const unseen = isUnseen(conv);
  return (
    <Pressable onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: conv.id } })} accessibilityRole="button"
      accessibilityLabel={t('messages.newMatchA11y', { name: conv.other.firstName })}
      style={({ pressed }) => ({ width: 76, alignItems: 'center', gap: space.xs, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ padding: 3, borderRadius: 40, borderWidth: 2, borderColor: unseen ? c.accent : c.border }}>
        <Avatar uri={conv.other.photoUrl} name={conv.other.firstName} size={64} />
      </View>
      <Text variant="caption" numberOfLines={1}>{conv.other.firstName}</Text>
    </Pressable>
  );
}
