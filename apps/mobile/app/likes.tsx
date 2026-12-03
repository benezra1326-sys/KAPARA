import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import { openPaywall, useLikesInbox, type LikesInbox } from '../src/premium/store';
import { Avatar, Loading, useFormat } from '../src/social/ui';
import { useMe } from '../src/me/store';
import { likedItem } from '../src/social/liked';
import { useTheme } from '../src/theme';
import { LikedItemQuote } from '../src/ui/LikedItem';
import { Button, DemoBadge, EmptyState, Icon, Screen, Text } from '../src/ui';

type Item = LikesInbox['items'][number];

/**
 * Who noticed you. Everyone sees how many. Roses come first, set apart, and
 * are shown to everyone (as on Hinge); the other likes, which the database
 * orders with paid members first, come one at a time on the free plan
 * (answer or pass to see the next) and all at once with Plus and Cercle. Answering is
 * the usual reaction on their profile: a mutual like opens the conversation.
 */
export default function Likes() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const q = useLikesInbox();
  const d = q.data;
  const roses = d?.items.filter((it) => it.rose) ?? [];
  const others = d?.items.filter((it) => !it.rose) ?? [];
  const hidden = d ? Math.max(0, d.count - d.items.length) : 0;

  return (
    <Screen back="back" title={t('premium.likesTitle')}>
      {q.isLoading || !d ? <Loading /> : d.count === 0 ? (
        <EmptyState title={t('premium.likesEmpty')} body={t('premium.likesEmptyBody')} />
      ) : (
        <View style={{ gap: space.xl }}>
          {roses.length ? (
            <View style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg }}>
                <Icon name="rose" size={18} color={c.accent} filled />
                <Text variant="overline" tone="highlight" accessibilityRole="header">{t('roses.received', { count: roses.length })}</Text>
              </View>
              <View style={{ marginHorizontal: space.lg, backgroundColor: c.accentSoft, borderRadius: radius.lg, borderWidth: 1.5, borderColor: c.accent, overflow: 'hidden' }}>
                {roses.map((it, i) => <Row key={it.from.id} it={it} first={i === 0} />)}
              </View>
            </View>
          ) : null}

          {others.length ? (
            <View style={{ marginHorizontal: space.lg, backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' }}>
              {others.map((it, i) => <Row key={it.from.id} it={it} first={i === 0} />)}
            </View>
          ) : null}

          {d.locked && hidden > 0 ? (
            <View style={{ marginHorizontal: space.lg, padding: space.xl, borderRadius: radius.xl, backgroundColor: c.surface, gap: space.lg, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row' }} accessible={false}>
                {Array.from({ length: Math.min(hidden, 3) }).map((_, i) => (
                  <View key={i} style={{ width: 64, height: 64, borderRadius: 32, marginLeft: i ? -16 : 0, backgroundColor: c.surfaceAlt, borderWidth: 3, borderColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="lock" size={20} color={c.textSubtle} />
                  </View>
                ))}
              </View>
              <Text variant="heading" style={{ textAlign: 'center' }}>
                {d.oneByOne && others.length ? t('premium.likesWaiting', { count: hidden }) : roses.length ? t('roses.othersCount', { count: hidden }) : t('premium.likesCount', { count: hidden })}
              </Text>
              <Text tone="textMuted" style={{ textAlign: 'center' }}>{t(d.oneByOne && others.length ? 'premium.likesOneByOne' : 'premium.likesLocked')}</Text>
              <Button label={t(d.oneByOne && others.length ? 'premium.seeAll' : 'premium.seeWho')} onPress={() => openPaywall('seeLikes')} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : null}
        </View>
      )}
      {d?.demo ? <Text variant="caption" tone="textSubtle" style={{ textAlign: 'center', marginTop: space.xl, paddingHorizontal: space.xxl }}>{t('premium.likesDemo')}</Text> : null}
    </Screen>
  );
}

function Row({ it, first }: { it: Item; first: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const f = useFormat();
  // What they liked is one of my own photos or answers: shown from my profile.
  const mine = useMe();
  const label = it.rose ? t('roses.sentYou')
    : it.target?.kind === 'photo' ? t('liked.theyLikedPhoto') : it.target?.kind === 'prompt' ? t('liked.theyLikedAnswer') : t('premium.likedYou');
  return (
    <Pressable onPress={() => router.push({ pathname: '/profile/[id]', params: { id: it.from.id, from: 'like' } })} accessibilityRole="button"
      accessibilityLabel={`${it.from.firstName}${it.rose ? `, ${t('roses.sentYou')}` : ''}${it.comment ? `. ${it.comment}` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, padding: space.lg, alignItems: 'flex-start', backgroundColor: pressed ? c.surfaceAlt : 'transparent',
        borderTopWidth: first ? 0 : 1, borderTopColor: it.rose ? c.accent : c.border })}>
      <View>
        <Avatar uri={it.from.photos[0]?.url ?? null} name={it.from.firstName} />
        {it.rose ? (
          <View style={{ position: 'absolute', end: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: c.bg, borderWidth: 1.5, borderColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="rose" size={14} color={c.accent} filled />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{it.from.firstName}, {it.from.age}</Text>
          {it.from.isDemo ? <DemoBadge compact /> : null}
          <Text variant="caption" tone="textSubtle">{f.when(it.createdAt)}</Text>
        </View>
        <LikedItemQuote mine size="sm" item={likedItem(it.target, mine)} comment={it.comment} label={label} rose={it.rose} />
      </View>
      <View style={{ alignSelf: 'center' }}><Icon name="chevron" size={18} color={c.textSubtle} /></View>
    </Pressable>
  );
}
