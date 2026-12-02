import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { fonts, hitSlop, radius, space } from '@kapara/design';
import { isNoCreditError } from '@kapara/config';
import { useCredits, useSendDirect } from '../premium/credits';
import { openPaywall, PAYMENTS } from '../premium/store';
import { useConversations } from '../social/api';
import { useTheme } from '../theme';
import { Button } from './Button';
import { fontFor, Text } from './Text';

/**
 * "Écrire à …" on a profile, without a match: part of Plus and Cercle, as on
 * Hinge (Avishay, 02/12: subscriptions instead of message credits). On the
 * free plan the button opens the membership page; credits bought before stay
 * usable until spent. When
 * a conversation already exists (match, Live, they wrote first), it simply
 * opens it: writing there is free. The server decides and spends; this only
 * says plainly what it will cost before sending.
 */
export function DirectMessage({ profileId, name, isDemo }: { profileId: string; name: string; isDemo?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const convs = useConversations();
  const credits = useCredits();
  const send = useSendDirect();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const existing = convs.data?.find((x) => x.other.id === profileId);
  const cr = credits.data;

  if (existing) {
    return (
      <View style={{ alignItems: 'center', marginTop: space.xl }}>
        <Button kind="secondary" icon="messages" label={t('credits.direct.openConversation', { name })}
          onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: existing.id } })} />
      </View>
    );
  }

  if (sent) {
    return (
      <View accessibilityLiveRegion="polite" style={{ marginHorizontal: space.lg, marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.accentSoft }}>
        <Text variant="bodyStrong">{t('credits.direct.sentDemo', { name })}</Text>
      </View>
    );
  }

  // Free plan with no credit left: writing without a match is a Plus / Cercle feature.
  const locked = !!cr && !cr.directIncluded && cr.balance < cr.directCost;
  if (!open) {
    return (
      <View style={{ alignItems: 'center', marginTop: space.xl, gap: space.xs }}>
        <Button kind="secondary" icon={locked ? 'lock' : 'messages'} label={t('credits.direct.write', { name })}
          onPress={() => (locked ? openPaywall('direct') : (setOpen(true), setError(null)))} />
        {cr ? <Text variant="caption" tone="textMuted">{costLine(t, cr)}</Text> : null}
      </View>
    );
  }

  const submit = () => {
    setError(null);
    send.mutate({ to: profileId, body: draft }, {
      onSuccess: (r) => {
        setDraft('');
        if (r.conversationId) router.push({ pathname: '/conversation/[id]', params: { id: r.conversationId } });
        else setSent(true);
      },
      onError: (e) => setError(isNoCreditError(e) || /premium_required/.test(e.message) ? 'premium_required' : e.message),
    });
  };

  const known = ['premium_required', 'wait_for_reply', 'conversation_closed', 'demo_profile', 'not_visible', 'payments_closed', 'profile_incomplete'];
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.xl, padding: space.lg, gap: space.md, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
      <Text variant="bodyStrong" accessibilityRole="header">{t('credits.direct.write', { name })}</Text>
      <Text variant="caption" tone="textMuted">{t('credits.direct.rule', { name })}</Text>
      <TextInput
        value={draft} onChangeText={setDraft} multiline maxLength={2000} autoFocus
        placeholder={t('credits.direct.placeholder', { name })} placeholderTextColor={c.textSubtle} accessibilityLabel={t('credits.direct.placeholder', { name })}
        style={{ minHeight: 96, maxHeight: 200, borderRadius: radius.md, backgroundColor: c.surfaceAlt, padding: space.md, color: c.text, fontFamily: fontFor(fonts.body), fontSize: 16, textAlignVertical: 'top', textAlign: 'auto' }}
      />
      {cr ? <Text variant="caption" tone="textMuted">{costLine(t, cr)}</Text> : null}
      {isDemo ? <Text variant="caption" tone="textMuted">{t('credits.direct.demoProfile')}</Text> : null}
      {error ? (
        <View accessibilityLiveRegion="polite" style={{ gap: space.sm }}>
          <Text variant="caption" tone="danger">{t(`credits.errors.${known.includes(error) ? error : 'unknown'}`, { name })}</Text>
          {error === 'premium_required' && PAYMENTS !== 'closed' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Button kind="primary" label={t('credits.direct.seePlus')} onPress={() => openPaywall('direct')} />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, minHeight: hitSlop }}>
        <Button kind="ghost" label={t('common.cancel')} onPress={() => { setOpen(false); setError(null); }} />
        <Button kind="primary" label={t('credits.direct.send')} loading={send.isPending} disabled={!draft.trim() || send.isPending} onPress={submit} />
      </View>
    </View>
  );
}

function costLine(t: TFunction, cr: { balance: number; directIncluded: boolean; directCost: number }) {
  if (cr.directIncluded) return t('credits.direct.included');
  if (PAYMENTS === 'closed') return t('credits.direct.soon');
  return cr.balance >= cr.directCost ? t('credits.direct.costs', { count: cr.balance }) : t('credits.direct.plansOnly');
}
