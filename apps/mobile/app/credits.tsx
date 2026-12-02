import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CREDIT_PACKS, creditSaving } from '@kapara/config';
import { fonts, hitSlop, palette, radius, space } from '@kapara/design';
import { useBuyCredits, useCredits } from '../src/premium/credits';
import { openPaywall, PAYMENTS } from '../src/premium/store';
import { Icon, Text } from '../src/ui';

/**
 * Buying credits (spent on direct messages on the free plan). Same night page
 * as the membership. Payment is simulated in the demo and says so; on the
 * production app nothing can be bought until Apple purchases are checked by
 * the server. Opened with `to`/`name` from a profile: once bought, one tap
 * goes back to writing to that person.
 */
const N = {
  bg: palette.night, card: palette.plum, cardOn: palette.grenatNight, line: palette.plumLine, text: palette.cream, muted: palette.creamSoft,
  subtle: palette.mauve, sand: palette.grenatRose, sandPressed: '#F5C4D0', onSand: palette.aubergine,
};

export default function Credits() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { name } = useLocalSearchParams<{ to?: string; name?: string }>();
  const credits = useCredits();
  const buy = useBuyCredits();
  const [choice, setChoice] = useState(CREDIT_PACKS[1]!.credits);
  const [done, setDone] = useState(false);
  const money = (n: number) => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'EUR' }).format(n);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const pack = CREDIT_PACKS.find((p) => p.credits === choice)!;
  const cr = credits.data;

  return (
    <View style={{ flex: 1, backgroundColor: N.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + 200 }}>
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('ui.close')}
            style={{ width: hitSlop, height: hitSlop, alignItems: 'center', justifyContent: 'center', marginLeft: space.sm }}>
            <Icon name="close" size={24} color={N.text} />
          </Pressable>

          <Animated.View entering={FadeInDown.duration(500)} style={{ paddingHorizontal: space.xl, paddingTop: space.xl, gap: space.md }}>
            <Text variant="overline" style={{ color: N.sand }}>{t('credits.overline')}</Text>
            <Text variant="hero" accessibilityRole="header" style={{ color: N.text }}>{done ? t('credits.thanks') : t('credits.title')}</Text>
            <Text style={{ color: N.muted, fontSize: 17, lineHeight: 26 }}>{t('credits.subtitle')}</Text>
          </Animated.View>

          <View accessibilityRole="text" style={{ marginHorizontal: space.lg, marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: N.line, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name="messages" size={22} color={N.sand} />
            {cr ? <Text style={{ color: N.text, flex: 1 }}>{cr.directIncluded ? t('credits.included') : t('credits.balance', { count: cr.balance })}</Text>
              : <ActivityIndicator color={N.sand} accessibilityLabel={t('common.loading')} />}
          </View>

          {done ? (
            <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.md }}>
              <SandButton label={name ? t('credits.backTo', { name }) : t('premium.continue')} onPress={close} />
            </View>
          ) : cr?.directIncluded ? null : (
            <View accessibilityRole="radiogroup" style={{ paddingHorizontal: space.lg, marginTop: space.xl, gap: space.md }}>
              {CREDIT_PACKS.map((p) => {
                const on = p.credits === choice;
                const off = creditSaving(p);
                return (
                  <Pressable key={p.credits} onPress={() => setChoice(p.credits)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    accessibilityLabel={`${t('credits.pack', { count: p.credits })}, ${money(p.price)}${off ? `, −${off} %` : ''}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: hitSlop + 16, padding: space.lg, borderRadius: radius.lg,
                      borderWidth: on ? 1.5 : 1, borderColor: on ? N.sand : N.line, backgroundColor: on ? N.cardOn : N.card }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: N.text, fontFamily: fonts.bodySemibold, fontSize: 18 }}>{t('credits.pack', { count: p.credits })}</Text>
                      <Text variant="caption" style={{ color: N.muted }}>{t('credits.packHint', { count: p.credits })}</Text>
                    </View>
                    {off ? <Text variant="overline" style={{ color: N.sand }}>−{off} %</Text> : null}
                    <Text style={{ color: N.text, fontFamily: fonts.bodySemibold, fontSize: 18 }}>{money(p.price)}</Text>
                  </Pressable>
                );
              })}
              <Pressable onPress={() => openPaywall('direct')} accessibilityRole="button" style={{ minHeight: hitSlop, justifyContent: 'center', paddingHorizontal: space.sm }}>
                <Text variant="label" style={{ color: N.sand, textDecorationLine: 'underline' }}>{t('credits.orPlus')}</Text>
              </Pressable>
            </View>
          )}

          <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.sm }}>
            <Text variant="overline" style={{ color: N.subtle }}>{t('premium.alwaysFreeTitle')}</Text>
            <Text style={{ color: N.muted }}>{t('credits.alwaysFree')}</Text>
          </View>
        </View>
      </ScrollView>

      {!done && cr && !cr.directIncluded ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: space.md, paddingBottom: insets.bottom + space.md, backgroundColor: N.bg, borderTopWidth: 1, borderTopColor: N.line }}>
          <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: space.xl, gap: space.sm }}>
            {PAYMENTS === 'closed' ? (
              <>
                <View accessibilityRole="text" style={{ minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: N.line }}>
                  <Text style={{ color: N.muted, fontFamily: fonts.bodySemibold }}>{t('beta.pay.soon')}</Text>
                </View>
                <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('beta.pay.soonBody')}</Text>
              </>
            ) : (
              <>
                <SandButton label={t('credits.cta', { count: pack.credits, price: money(pack.price) })} loading={buy.isPending}
                  onPress={() => buy.mutate(pack.credits, { onSuccess: () => setDone(true) })} />
                {buy.isError ? <Text variant="caption" style={{ color: '#FF7A6B', textAlign: 'center' }}>{t('premium.error')}</Text> : null}
                <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('credits.demoPayment')}</Text>
              </>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function SandButton({ label, onPress, loading }: { label: string; onPress: () => void; loading?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={loading} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: loading }}
      style={({ pressed }) => ({ minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl,
        backgroundColor: pressed ? N.sandPressed : N.sand })}>
      {loading ? <ActivityIndicator color={N.onSand} /> : <Text style={{ color: N.onSand, fontFamily: fonts.bodySemibold, fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>}
    </Pressable>
  );
}
