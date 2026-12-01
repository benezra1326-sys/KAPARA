import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ROSE_PACKS, roseSaving, type RosePack } from '@kapara/config';
import { fonts, hitSlop, palette, radius, space } from '@kapara/design';
import { rosesLeft, useBuyRoses, useRoses } from '../src/premium/roses';
import { PAYMENTS } from '../src/premium/store';
import { Icon, Text, useLayout } from '../src/ui';

/**
 * Roses: what they do, how many are left, and packs to buy. Same night page
 * as the membership. One free rose every month for everyone; buying is
 * simulated in the demo and says so, closed in production until Apple
 * purchases are checked by the server.
 */
const N = {
  bg: palette.night, card: palette.plum, cardOn: palette.grenatNight, line: palette.plumLine, text: palette.cream, muted: palette.creamSoft,
  subtle: palette.mauve, sand: palette.grenatRose, sandPressed: '#F5C4D0', onSand: palette.aubergine,
};

export default function Roses() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isPhone } = useLayout();
  const roses = useRoses();
  const buy = useBuyRoses();
  const [pack, setPack] = useState<RosePack>(3);
  const [bought, setBought] = useState<number | null>(null);
  const r = roses.data;
  const left = rosesLeft(r);
  const money = (n: number) => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'EUR' }).format(n);
  const day = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }).format(new Date(iso));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const price = ROSE_PACKS.find((p) => p.quantity === pack)!.price;

  return (
    <View style={{ flex: 1, backgroundColor: N.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + 200 }} showsVerticalScrollIndicator={false}>
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', paddingHorizontal: space.sm }}>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('ui.close')}
              style={{ width: hitSlop, height: hitSlop, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={24} color={N.text} />
            </Pressable>
          </View>

          <Animated.View entering={FadeInDown.duration(500)} style={{ paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.md }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: N.sand, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="rose" size={32} color={N.sand} filled />
            </View>
            <Text variant="hero" accessibilityRole="header" style={{ color: N.text, fontSize: isPhone ? 40 : 48, lineHeight: isPhone ? 44 : 54 }}>{t('roses.title')}</Text>
            <Text style={{ color: N.muted, fontSize: 17, lineHeight: 26 }}>{t('roses.body')}</Text>
          </Animated.View>

          {!r ? <ActivityIndicator color={N.sand} style={{ marginTop: space.xxxl }} accessibilityLabel={t('common.loading')} /> : (
            <>
              <View accessible style={{ marginHorizontal: space.lg, marginTop: space.xxl, borderRadius: radius.xl, backgroundColor: N.cardOn, borderWidth: 1, borderColor: N.sand, padding: space.xl, gap: space.xs }}>
                <Text variant="overline" style={{ color: N.sand }}>{t('roses.balance')}</Text>
                <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: N.text }}>{t('roses.count', { count: left })}</Text>
                <Text variant="caption" style={{ color: N.muted, fontSize: 14, lineHeight: 20 }}>
                  {r.free > 0 ? t('roses.freeAvailable') : t('roses.freeNext', { date: day(r.nextFreeAt) })}
                  {r.bought > 0 ? ` ${t('roses.boughtLeft', { count: r.bought })}` : ''}
                </Text>
                {bought ? <Text variant="label" style={{ color: N.sand, marginTop: space.sm }} accessibilityLiveRegion="polite">{t('roses.thanks', { count: bought })}</Text> : null}
              </View>

              <View style={{ paddingHorizontal: space.xl, marginTop: space.xxl, gap: space.sm }}>
                <Text variant="overline" style={{ color: N.subtle }}>{t('roses.buyTitle')}</Text>
              </View>
              <View accessibilityRole="radiogroup" style={{ flexDirection: isPhone ? 'column' : 'row', gap: space.md, paddingHorizontal: space.lg, marginTop: space.sm }}>
                {ROSE_PACKS.map((p, i) => {
                  const on = pack === p.quantity;
                  const off = roseSaving(p.quantity);
                  return (
                    <Animated.View key={p.quantity} entering={FadeInDown.delay(100 + i * 80).duration(450)} style={{ flex: isPhone ? undefined : 1 }}>
                      <Pressable onPress={() => setPack(p.quantity)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                        accessibilityLabel={`${t('roses.count', { count: p.quantity })}, ${money(p.price)}${off ? `, −${off} %` : ''}`}
                        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, paddingVertical: space.md,
                          borderRadius: radius.lg, borderWidth: on ? 1.5 : 1, borderColor: on ? N.sand : N.line, backgroundColor: on ? N.cardOn : N.card, transform: [{ scale: pressed ? 0.99 : 1 }] })}>
                        <View style={{ flexDirection: 'row' }}>
                          {Array.from({ length: Math.min(p.quantity, 3) }).map((_, k) => (
                            <View key={k} style={{ marginLeft: k ? -8 : 0 }}><Icon name="rose" size={22} color={N.sand} filled /></View>
                          ))}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: N.text, fontFamily: fonts.bodySemibold }}>{t('roses.count', { count: p.quantity })}</Text>
                          {off ? <Text variant="caption" style={{ color: N.sand }}>−{off} %</Text> : null}
                        </View>
                        <Text style={{ color: N.text, fontFamily: fonts.bodySemibold }}>{money(p.price)}</Text>
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>

              <Animated.View entering={FadeIn.delay(300)} style={{ paddingHorizontal: space.xl, marginTop: space.xxl, gap: space.md }}>
                <Text variant="overline" style={{ color: N.subtle }}>{t('roses.howTitle')}</Text>
                {(['how1', 'how2', 'how3', 'how4'] as const).map((k) => (
                  <View key={k} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
                    <View style={{ marginTop: 3 }}><Icon name="check" size={16} color={N.sand} /></View>
                    <Text style={{ color: N.muted, flex: 1, fontSize: 15, lineHeight: 22 }}>{t(`roses.${k}`)}</Text>
                  </View>
                ))}
              </Animated.View>
            </>
          )}
        </View>
      </ScrollView>

      {r ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: space.md, paddingBottom: insets.bottom + space.md, backgroundColor: N.bg, borderTopWidth: 1, borderTopColor: N.line }}>
          <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: space.xl, gap: space.sm }}>
            {PAYMENTS === 'closed' ? (
              <>
                <View accessibilityRole="text" style={{ minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: N.line }}>
                  <Text style={{ color: N.muted, fontFamily: fonts.bodySemibold }}>{t('beta.pay.soon')}</Text>
                </View>
                <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('roses.soonBody')}</Text>
              </>
            ) : (
              <>
                <Pressable disabled={buy.isPending} accessibilityRole="button" accessibilityState={{ busy: buy.isPending }}
                  onPress={() => buy.mutate(pack, { onSuccess: () => setBought(pack) })}
                  accessibilityLabel={t('roses.cta', { count: pack, price: money(price) })}
                  style={({ pressed }) => ({ minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, backgroundColor: pressed ? N.sandPressed : N.sand })}>
                  {buy.isPending ? <ActivityIndicator color={N.onSand} /> : (
                    <Text style={{ color: N.onSand, fontFamily: fonts.bodySemibold, fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit>{t('roses.cta', { count: pack, price: money(price) })}</Text>
                  )}
                </Pressable>
                {buy.isError ? <Text variant="caption" style={{ color: '#FF7A6B', textAlign: 'center' }}>{t('premium.error')}</Text> : null}
                <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('roses.demoPayment')}</Text>
              </>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}
