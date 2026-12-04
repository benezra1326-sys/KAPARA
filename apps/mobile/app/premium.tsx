import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { APP, FOUNDER_SEATS, ROSE_PACKS } from '@kapara/config';
import { fonts, hitSlop, radius, shadow, space } from '@kapara/design';
import { founderPrice, FOUNDER_DISCOUNT, LIMITS, TERMS, termMonthly, termPrice, termSaving, type PlanId, type Term } from '../src/premium/plans';
import { GIFT_DAYS, shareInvite, useRewards, type Rewards } from '../src/premium/rewards';
import { PAYMENTS, useCancelPlan, usePlan, useSetAdminPreviewFree, useSetDiscreet, useSubscribe, type PaywallReason } from '../src/premium/store';
import { useShopColors } from '../src/premium/shopColors';
import { Icon, Text, useLayout, Wordmark } from '../src/ui';
import { switchThumb } from '../src/ui/switchThumb';

/**
 * The membership page, built like Hinge's (Avishay, 02/12): two paid levels
 * side by side as tabs (Plus, Cercle), what each one gives, then the length
 * (one week, one, three or six months, cheaper per month the longer it is),
 * one action. Roses are sold on their own, below. Cream by day, wine by night,
 * like the rest of the app (« Éclat »). Opens on what the member was trying to do (reason).
 * Payment is simulated in the demo and says so.
 */
type Paid = Exclude<PlanId, 'free'>;
/** The plan line that answers what the member was trying to do: shown first, marked, on each offer. */
const FOCUS: Partial<Record<PaywallReason, string>> = {
  liveFilters: 'premium.f.liveFilters', gender: 'premium.f.liveFilters', otherCity: 'premium.f.otherCity',
  seeLikes: 'premium.f.seeLikes', rewind: 'premium.f.rewind', discreet: 'premium.f.discreet', direct: 'premium.f.direct',
};

export default function Premium() {
  const { t, i18n } = useTranslation();
  const N = useShopColors();
  const insets = useSafeAreaInsets();
  const { isPhone } = useLayout();
  const { reason = 'browse' } = useLocalSearchParams<{ reason?: PaywallReason }>();
  const plan = usePlan();
  const subscribe = useSubscribe();
  const cancel = useCancelPlan();
  const discreet = useSetDiscreet();
  const preview = useSetAdminPreviewFree();
  const rewards = useRewards();
  const rw = rewards.data;
  // Founder price: −50 % for life while seats are left, or for a member who already holds one.
  const founderOn = !!rw && (rw.founder || rw.founderSeatsLeft > 0);
  const pay = (n: number) => (founderOn ? founderPrice(n) : n);
  const suggested: Paid = reason === 'discreet' || plan.data?.subscribed === 'plus' ? 'cercle' : 'plus';
  const [choice, setChoice] = useState<Paid>(suggested);
  const [term, setTerm] = useState<Term>('3m');
  const [done, setDone] = useState(false);

  const money = (n: number) => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'EUR' }).format(n);
  const day = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
  const p = plan.data;
  const current = p?.subscribed ?? 'free';
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const buy = () => subscribe.mutate({ plan: choice, term }, { onSuccess: () => setDone(true) });
  const tiers = (['plus', 'cercle'] as Paid[]).filter((x) => x !== current);

  const headline = p && p.plan === 'free' && reason !== 'browse'
    ? t(`premium.reason.${reason}`, { count: reason === 'like' ? LIMITS.free.likesPerDay ?? 0 : LIMITS.free.picksPerDay })
    : t('premium.title');
  // Opened from a locked feature: a shorter title, so the offers that unlock it show at once.
  const focused = !!FOCUS[reason] && p?.plan === 'free';
  const sub = p && p.plan === 'free' && (reason === 'like' || reason === 'picks')
    ? t('premium.resetsAt') : t('premium.subtitle');

  return (
    <View style={{ flex: 1, backgroundColor: N.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + 230 }} showsVerticalScrollIndicator={false}>
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.sm }}>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('ui.close')}
              style={{ width: hitSlop, height: hitSlop, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={24} color={N.text} />
            </Pressable>
            <Mark />
            <View style={{ width: hitSlop }} />
          </View>

          {!p ? <ActivityIndicator color={N.sand} style={{ marginTop: space.xxxl }} accessibilityLabel={t('common.loading')} /> : done ? (
            <Welcome plan={current === 'free' ? choice : current} until={p.until ? day(p.until) : null} onClose={close} />
          ) : (
            <>
              <Animated.View entering={FadeInDown.duration(500)} style={{ paddingHorizontal: space.xl, paddingTop: space.xxl, gap: space.md }}>
                <Text variant="overline" style={{ color: N.sand }}>{t('premium.overline', { name: APP.name })}</Text>
                <Text variant="hero" accessibilityRole="header" style={{ color: N.text, fontSize: focused ? (isPhone ? 28 : 34) : isPhone ? 34 : 40, lineHeight: focused ? (isPhone ? 34 : 40) : isPhone ? 40 : 46 }}>{headline}</Text>
                <Text style={{ color: N.muted, fontSize: 17, lineHeight: 26 }}>{sub}</Text>
              </Animated.View>

              {p.isAdmin || p.adminPreviewFree ? (
                <AdminPreview on={!!p.adminPreviewFree} busy={preview.isPending} onChange={(v) => preview.mutate(v)} />
              ) : null}
              {p.isAdmin ? null : current !== 'free' ? (
                <Membership plan={current} until={p.until ? day(p.until) : null} discreetOn={p.discreetOn}
                  onDiscreet={(v) => discreet.mutate(v)} onCancel={p.source === 'demo' ? () => cancel.mutate() : undefined} cancelling={cancel.isPending}
                  founder={!!rw?.founder} gifted={p.source !== 'demo' && !!rw?.gifts.length} />
              ) : null}

              {current !== 'cercle' && !p.isAdmin ? (
                <>
                  {tiers.length > 1 ? (
                    <Animated.View entering={FadeIn.delay(100)} accessibilityRole="tablist"
                      style={{ flexDirection: 'row', marginHorizontal: space.lg, marginTop: space.xxl, backgroundColor: N.card, borderRadius: radius.pill, padding: 4, borderWidth: 1, borderColor: N.line }}>
                      {tiers.map((id) => {
                        const on = choice === id;
                        return (
                          <Pressable key={id} onPress={() => setChoice(id)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t(`premium.plan.${id}`)}
                            style={{ flex: 1, minHeight: hitSlop, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? N.sand : 'transparent' }}>
                            <Text style={{ color: on ? N.onSand : N.text, fontFamily: fonts.bodySemibold, fontSize: 16 }}>{t(`premium.plan.${id}`)}</Text>
                          </Pressable>
                        );
                      })}
                    </Animated.View>
                  ) : null}

                  <Animated.View key={choice} entering={FadeInDown.duration(400)} style={{ paddingHorizontal: space.lg, marginTop: space.lg }}>
                    <TierCard id={choice} recommended={choice === suggested && tiers.length > 1} focus={FOCUS[reason]} />
                  </Animated.View>

                  <Animated.View entering={FadeIn.delay(250)} style={{ paddingHorizontal: space.lg, marginTop: space.xl, gap: space.sm }}>
                    <Text variant="overline" style={{ color: N.subtle, marginLeft: space.xs }}>{t('premium.commitment')}</Text>
                    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                      {TERMS.map((x) => (
                        <TermTile key={x} term={x} selected={term === x} onPress={() => setTerm(x)} popular={x === '3m'}
                          price={money(pay(termPrice(choice, x)))} monthly={termMonthly(choice, x) == null ? null : pay(termMonthly(choice, x)!)} off={termSaving(choice, x)} money={money} wide={!isPhone}
                          was={founderOn ? money(termMonthly(choice, x) ?? termPrice(choice, x)) : undefined} />
                      ))}
                    </View>
                    {rw && !rw.founder && rw.founderSeatsLeft > 0 ? (
                      <View accessible style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', marginTop: space.sm, paddingHorizontal: space.xs }}>
                        <Icon name="sparkle" size={16} color={N.sand} />
                        <Text variant="caption" style={{ color: N.muted, flex: 1, fontSize: 13.5, lineHeight: 19 }}>
                          {t('premium.founder.offer', { discount: FOUNDER_DISCOUNT, count: new Intl.NumberFormat(i18n.language).format(FOUNDER_SEATS), left: new Intl.NumberFormat(i18n.language).format(rw.founderSeatsLeft) })}
                        </Text>
                      </View>
                    ) : null}
                  </Animated.View>
                </>
              ) : null}

              {rw && !p.isAdmin ? <Earn rewards={rw} /> : null}

              <Compare current={current} />
              <Text variant="caption" style={{ color: N.muted, marginHorizontal: space.xl, marginTop: space.md, fontSize: 14, lineHeight: 20 }}>{t('premium.liveNote')}</Text>
              <Text variant="caption" style={{ color: N.muted, marginHorizontal: space.xl, marginTop: space.sm, fontSize: 14, lineHeight: 20 }}>{t('premium.directNote')}</Text>

              <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.sm }}>
                <Text variant="overline" style={{ color: N.subtle }}>{t('premium.alwaysFreeTitle')}</Text>
                <Text style={{ color: N.muted }}>{t('premium.alwaysFree')}</Text>
              </View>

              <Roses money={money} />
            </>
          )}
        </View>
      </ScrollView>

      {p && !done && current !== 'cercle' && !p.isAdmin ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: space.md, paddingBottom: insets.bottom + space.md, backgroundColor: N.bg, borderTopWidth: 1, borderTopColor: N.line }}>
          <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: space.xl, gap: space.sm }}>
            {PAYMENTS === 'closed' ? (
              // Production: no purchase can be validated by the server yet, so nothing can be bought or look bought.
              <>
                <View accessibilityRole="text" style={{ minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: N.line }}>
                  <Text style={{ color: N.muted, fontFamily: fonts.bodySemibold }}>{t('beta.pay.soon')}</Text>
                </View>
                <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('beta.pay.soonBody')}</Text>
              </>
            ) : (
              <>
                <SandButton label={t(`premium.ctaTerm.${term}`, { plan: t(`premium.plan.${choice}`), price: money(pay(termPrice(choice, term))) })}
                  onPress={buy} loading={subscribe.isPending} />
                {subscribe.isError ? <Text variant="caption" style={{ color: N.danger, textAlign: 'center' }}>{t('premium.error')}</Text> : null}
                <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('premium.demoPayment')}</Text>
              </>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The wordmark, in the app's theme. */
function Mark() {
  return <Wordmark size={16} />;
}

/** One level, Hinge-style: its name, its promise, what it gives. Cercle lists what it adds to Plus. */
function TierCard({ id, recommended, focus }: { id: Paid; recommended: boolean; focus?: string }) {
  const { t } = useTranslation();
  const N = useShopColors();
  const l = LIMITS[id];
  const plusLines = [
    t('premium.f.likes', { count: LIMITS.plus.likesPerDay ?? 0 }),
    t('premium.f.picks', { count: LIMITS.plus.picksPerDay }),
    t('premium.f.seeLikes'), t('premium.f.direct'), t('premium.f.liveFilters'), t('premium.f.otherCity'),
    t('premium.f.crossed', { count: LIMITS.plus.crossedVisible ?? 0 }), t('premium.f.rewind'), t('premium.f.priority'),
  ];
  const cercleLines = [
    l.likesPerDay == null ? t('premium.f.likesUnlimited') : t('premium.f.likes', { count: l.likesPerDay }),
    t('premium.f.picks', { count: l.picksPerDay }),
    l.crossedVisible == null ? t('premium.f.crossedAll') : t('premium.f.crossed', { count: l.crossedVisible }),
    ...(l.discreet ? [t('premium.f.discreet')] : []),
  ];
  const base = id === 'plus' ? plusLines : cercleLines;
  // Cercle includes all of Plus: the line asked for is shown first even when it comes from Plus.
  const top = focus ? t(focus) : null;
  const lines = top && (base.includes(top) || (id === 'cercle' && plusLines.includes(top))) ? [top, ...base.filter((x) => x !== top)] : base;
  return (
    <View accessible accessibilityLabel={`${t(`premium.plan.${id}`)}. ${t(`premium.tagline.${id}`)}. ${id === 'cercle' ? `${t('premium.allOfPlus')} ` : ''}${lines.join('. ')}`}
      style={{ borderRadius: radius.xl, padding: space.xl, gap: space.lg, borderWidth: 1.5, borderColor: N.sand, backgroundColor: N.cardOn, ...shadow.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md }}>
        <View style={{ gap: 2, flex: 1 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: N.text }}>{t(`premium.plan.${id}`)}</Text>
          <Text variant="caption" style={{ color: N.muted }}>{t(`premium.tagline.${id}`)}</Text>
        </View>
        {recommended ? <Text variant="overline" style={{ color: N.sand }}>{t('premium.recommended')}</Text> : null}
      </View>
      <View style={{ gap: space.sm }}>
        {id === 'cercle' ? <Text variant="label" style={{ color: N.sand, fontFamily: fonts.bodySemibold }}>{t('premium.allOfPlus')}</Text> : null}
        {lines.map((x) => x === top ? (
          <View key={x} style={{ gap: 4, padding: space.md, marginHorizontal: -space.xs, borderRadius: radius.md, backgroundColor: N.wash, borderWidth: 1, borderColor: N.sand }}>
            <Text variant="overline" style={{ color: N.sand }}>{t('premium.forThis')}</Text>
            <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
              <Icon name="check" size={16} color={N.sand} />
              <Text style={{ color: N.text, flex: 1, fontSize: 15, lineHeight: 21, fontFamily: fonts.bodySemibold }}>{x}</Text>
            </View>
          </View>
        ) : (
          <View key={x} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <Icon name="check" size={16} color={N.sand} />
            <Text variant="caption" style={{ color: N.text, flex: 1, fontSize: 14.5, lineHeight: 20 }}>{x}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** One length: its name, the price per month (or per week), the total, and the saving. */
function TermTile({ term, selected, onPress, price, monthly, off, money, popular, wide, was }: {
  term: Term; selected: boolean; onPress: () => void; price: string; monthly: number | null; off: number; money: (n: number) => string; popular: boolean; wide: boolean;
  /** Founder price: the usual price, struck through above the founder one. */
  was?: string;
}) {
  const { t } = useTranslation();
  const N = useShopColors();
  const per = monthly == null ? t('premium.perWeekShort', { price }) : t('premium.perMonthShort', { price: money(monthly) });
  const totalLine = term === '1w' ? t('premium.weekNote') : term === '1m' ? t('premium.monthNote') : t('premium.totalLine', { price });
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }}
      accessibilityLabel={`${t(`premium.term.${term}`)}, ${was ? `${t('premium.founder.was', { price: was })}, ` : ''}${per}, ${totalLine}${off ? `, −${off} %` : ''}${popular ? `, ${t('premium.popular')}` : ''}`}
      style={({ pressed }) => ({
        width: wide ? '23.5%' : '48.5%', flexGrow: 1, minHeight: 112, borderRadius: radius.lg, padding: space.md, gap: 4, justifyContent: 'space-between',
        borderWidth: selected ? 1.5 : 1, borderColor: selected ? N.sand : N.line, backgroundColor: selected ? N.cardOn : N.card,
        transform: [{ scale: pressed ? 0.98 : 1 }],
        ...(Platform.OS === 'web' ? { transitionDuration: '180ms', transitionProperty: 'border-color, background-color, transform' } as object : {}),
      })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.xs }}>
        <Text style={{ color: N.text, fontFamily: fonts.bodySemibold, fontSize: 16 }}>{t(`premium.term.${term}`)}</Text>
        {off ? (
          <View style={{ borderRadius: radius.pill, backgroundColor: selected ? N.sand : N.line, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text variant="caption" style={{ color: selected ? N.onSand : N.text, fontSize: 12, lineHeight: 16, fontFamily: fonts.bodySemibold }}>−{off} %</Text>
          </View>
        ) : null}
      </View>
      {was ? <Text variant="caption" style={{ color: N.subtle, fontSize: 12.5, lineHeight: 16, textDecorationLine: 'line-through' }}>{was}</Text> : null}
      <Text style={{ color: N.text, fontFamily: fonts.bodySemibold, fontSize: 19, lineHeight: 24 }}>{per}</Text>
      <Text variant="caption" style={{ color: N.muted, fontSize: 12.5, lineHeight: 16 }}>{totalLine}</Text>
      {popular ? <Text variant="overline" style={{ color: N.sand, fontSize: 10.5 }}>{t('premium.popular')}</Text> : null}
    </Pressable>
  );
}

/** Roses, sold on their own on top of any plan (as on Hinge). */
function Roses({ money }: { money: (n: number) => string }) {
  const { t } = useTranslation();
  const N = useShopColors();
  return (
    <Pressable onPress={() => router.push('/roses')} accessibilityRole="button" accessibilityLabel={`${t('premium.rosesTitle')}. ${t('premium.rosesBody')}`}
      style={({ pressed }) => ({ marginHorizontal: space.lg, marginTop: space.xl, borderRadius: radius.xl, padding: space.lg, gap: space.md,
        backgroundColor: N.card, opacity: pressed ? 0.85 : 1, ...shadow.card })}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <Icon name="rose" size={24} color={N.sand} filled />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: N.text, fontFamily: fonts.bodySemibold, fontSize: 16 }}>{t('premium.rosesTitle')}</Text>
          <Text variant="caption" style={{ color: N.muted }}>{t('premium.rosesBody')}</Text>
        </View>
        <Icon name="chevron" size={18} color={N.subtle} />
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {ROSE_PACKS.map((r) => (
          <View key={r.quantity} style={{ flex: 1, borderRadius: radius.md, backgroundColor: N.bg, paddingVertical: space.sm, alignItems: 'center', gap: 2 }}>
            <Text variant="label" style={{ color: N.text, fontFamily: fonts.bodySemibold }}>{t('roses.count', { count: r.quantity })}</Text>
            <Text variant="caption" style={{ color: N.muted, fontSize: 12.5 }}>{money(r.price)}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

/** Free / Plus / Cercle side by side: the whole offer in one table. */
function Compare({ current }: { current: PlanId }) {
  const { t } = useTranslation();
  const N = useShopColors();
  const cell = (v: number | null | boolean) => (v === true ? '✓' : v === false ? '—' : v == null ? '∞' : String(v));
  const rows: [string, (id: PlanId) => number | null | boolean][] = [
    [t('premium.row.likes'), (id) => LIMITS[id].likesPerDay],
    [t('premium.row.picks'), (id) => LIMITS[id].picksPerDay],
    [t('premium.row.crossed'), (id) => LIMITS[id].crossedVisible],
    [t('premium.row.liveFilters'), (id) => LIMITS[id].liveFilters],
    [t('premium.row.seeLikes'), (id) => LIMITS[id].seeLikes],
    [t('premium.row.priority'), (id) => id !== 'free'],
    [t('premium.row.rewind'), (id) => LIMITS[id].rewind],
    [t('premium.row.discreet'), (id) => LIMITS[id].discreet],
    [t('premium.row.city'), (id) => LIMITS[id].otherCity],
    [t('premium.row.direct'), (id) => LIMITS[id].directMessages],
    [t('premium.row.messages'), () => true],
  ];
  const ids: PlanId[] = ['free', 'plus', 'cercle'];
  return (
    <Animated.View entering={FadeIn.delay(380)} style={{ marginHorizontal: space.lg, marginTop: space.xxl, borderRadius: radius.xl, backgroundColor: N.card, overflow: 'hidden', ...shadow.card }}>
      <View style={{ flexDirection: 'row', paddingVertical: space.md, paddingHorizontal: space.lg, backgroundColor: N.card }}>
        <Text variant="overline" style={{ color: N.subtle, flex: 1.6 }}>{t('premium.compare')}</Text>
        {ids.map((id) => (
          <Text key={id} variant="label" style={{ flex: 1, textAlign: 'center', color: id === current ? N.sand : N.text, fontFamily: fonts.bodySemibold }}>{t(`premium.plan.${id}`)}</Text>
        ))}
      </View>
      {rows.map(([label, get]) => (
        <View key={label} accessible accessibilityLabel={`${label} : ${ids.map((id) => `${t(`premium.plan.${id}`)} ${cell(get(id))}`).join(', ')}`}
          style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, paddingHorizontal: space.lg, borderTopWidth: 1, borderTopColor: N.line }}>
          <Text variant="caption" style={{ color: N.muted, flex: 1.6, fontSize: 14, lineHeight: 20 }}>{label}</Text>
          {ids.map((id) => {
            const v = cell(get(id));
            return <Text key={id} style={{ flex: 1, textAlign: 'center', color: v === '—' ? N.subtle : v === '✓' || v === '∞' ? N.sand : N.text, fontFamily: fonts.bodyMedium, fontSize: 15 }}>{v}</Text>;
          })}
        </View>
      ))}
    </Animated.View>
  );
}

/**
 * Earned, not bought: one week of Plus for a verified profile, and one for
 * each invited friend who gets verified. The same for everyone.
 */
function Earn({ rewards }: { rewards: Rewards }) {
  const { t } = useTranslation();
  const N = useShopColors();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selfDone = rewards.verified || rewards.gifts.some((g) => g.reason === 'verified');
  const invite = async () => {
    setBusy(true); setNote(null);
    try {
      const r = await shareInvite((url) => t('premium.earn.inviteMessage', { name: APP.name, url }).trim());
      if (r === 'copied') setNote(t('premium.earn.copied'));
    } catch { setNote(t('premium.earn.inviteError')); } finally { setBusy(false); }
  };
  const Row = ({ done, title, body }: { done: boolean; title: string; body: string }) => (
    <View accessible accessibilityLabel={`${title}. ${body}${done ? `. ${t('premium.earn.done')}` : ''}`} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: N.sand, backgroundColor: done ? N.sand : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
        {done ? <Icon name="check" size={14} color={N.onSand} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: N.text, fontFamily: fonts.bodySemibold }}>{title}</Text>
        <Text variant="caption" style={{ color: N.muted, fontSize: 13.5, lineHeight: 19 }}>{body}</Text>
      </View>
    </View>
  );
  return (
    <Animated.View entering={FadeIn.delay(320)} style={{ marginHorizontal: space.lg, marginTop: space.xxl, borderRadius: radius.xl, backgroundColor: N.card, padding: space.xl, gap: space.lg, ...shadow.card }}>
      <View style={{ gap: 4 }}>
        <Text variant="overline" style={{ color: N.sand }}>{t('premium.earn.overline')}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 23, lineHeight: 29, color: N.text }}>{t('premium.earn.title')}</Text>
      </View>
      <Row done={selfDone} title={t('premium.earn.verifyTitle')} body={t(selfDone ? 'premium.earn.verifyDone' : 'premium.earn.verifyBody')} />
      <Row done={rewards.friendsVerified > 0} title={t('premium.earn.inviteTitle')}
        body={rewards.friendsInvited > 0 ? t('premium.earn.inviteCount', { count: rewards.friendsInvited, verified: rewards.friendsVerified }) : t('premium.earn.inviteBody')} />
      <Pressable onPress={invite} disabled={busy} accessibilityRole="button" accessibilityLabel={t('premium.earn.inviteCta')}
        style={({ pressed }) => ({ minHeight: hitSlop, borderRadius: radius.pill, borderWidth: 1, borderColor: N.sand, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm,
          backgroundColor: pressed ? N.cardOn : 'transparent' })}>
        {busy ? <ActivityIndicator color={N.sand} /> : <><Icon name="share" size={18} color={N.sand} /><Text style={{ color: N.text, fontFamily: fonts.bodySemibold }}>{t('premium.earn.inviteCta')}</Text></>}
      </Pressable>
      {note ? <Text variant="caption" accessibilityLiveRegion="polite" style={{ color: N.muted, textAlign: 'center' }}>{note}</Text> : null}
      <Text variant="caption" style={{ color: N.subtle, fontSize: 12.5, lineHeight: 17 }}>{rewards.demo ? t('premium.earn.demo') : t('premium.earn.rule')}</Text>
    </Animated.View>
  );
}

function Membership({ plan, until, discreetOn, onDiscreet, onCancel, cancelling, founder, gifted }: {
  plan: PlanId; until: string | null; discreetOn: boolean; onDiscreet: (v: boolean) => void; onCancel?: () => void; cancelling: boolean;
  founder: boolean; gifted: boolean;
}) {
  const { t } = useTranslation();
  const N = useShopColors();
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.xxl, borderRadius: radius.xl, backgroundColor: N.cardOn, borderWidth: 1, borderColor: N.sand, padding: space.xl, gap: space.lg, ...shadow.card }}>
      <View style={{ gap: 2 }}>
        <Text variant="overline" style={{ color: N.sand }}>{t('premium.yourPlan')}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 32, color: N.text }}>{t(`premium.plan.${plan}`)}</Text>
        {until ? <Text variant="caption" style={{ color: N.muted }}>{t('premium.until', { date: until })}</Text> : null}
        {gifted ? <Text variant="caption" style={{ color: N.sand }}>{t('premium.earn.gifted')}</Text> : null}
        {founder ? <Text variant="caption" style={{ color: N.sand }}>{t('premium.founder.yours')}</Text> : null}
      </View>
      {LIMITS[plan].discreet ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: N.text }}>{t('premium.discreetTitle')}</Text>
            <Text variant="caption" style={{ color: N.muted }}>{t('premium.discreetBody')}</Text>
          </View>
          <Switch value={discreetOn} onValueChange={onDiscreet} trackColor={{ true: N.sand, false: N.line }} {...switchThumb('#fff')} accessibilityLabel={t('premium.discreetTitle')} />
        </View>
      ) : null}
      {onCancel ? (
        <Pressable onPress={onCancel} disabled={cancelling} accessibilityRole="button" style={{ minHeight: hitSlop, justifyContent: 'center' }}>
          {cancelling ? <ActivityIndicator color={N.sand} /> : <Text variant="label" style={{ color: N.muted, textDecorationLine: 'underline' }}>{t('premium.cancel')}</Text>}
        </Pressable>
      ) : null}
    </View>
  );
}

function Welcome({ plan, until, onClose }: { plan: PlanId; until: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const N = useShopColors();
  return (
    <Animated.View entering={FadeInDown.duration(600)} style={{ paddingHorizontal: space.xl, paddingTop: space.xxxl * 1.5, gap: space.lg, alignItems: 'center' }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: N.sand, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={28} color={N.sand} />
      </View>
      <Text variant="hero" accessibilityRole="header" style={{ color: N.text, textAlign: 'center' }}>{t('premium.welcome', { plan: t(`premium.plan.${plan}`) })}</Text>
      <Text style={{ color: N.muted, textAlign: 'center', fontSize: 17, lineHeight: 26 }}>{until ? t('premium.welcomeBody', { date: until }) : t('premium.welcomeBodyNoDate')}</Text>
      <View style={{ alignSelf: 'stretch', marginTop: space.lg }}><SandButton label={t('premium.continue')} onPress={onClose} /></View>
      <Text variant="caption" style={{ color: N.subtle, textAlign: 'center' }}>{t('premium.demoPayment')}</Text>
    </Animated.View>
  );
}

/** Administrator: everything is open; one switch shows the app as a free member sees it. */
function AdminPreview({ on, busy, onChange }: { on: boolean; busy: boolean; onChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const N = useShopColors();
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.xxl, borderRadius: radius.lg, backgroundColor: N.card, padding: space.lg, gap: space.md, ...shadow.card }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <Icon name="shield" size={20} color={N.sand} />
        <Text style={{ color: N.text, flex: 1 }}>{t(on ? 'premium.adminPreviewOn' : 'premium.admin')}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', minHeight: hitSlop }}>
        <Text style={{ color: N.text, flex: 1, fontFamily: fonts.bodySemibold }}>{t('premium.adminPreview')}</Text>
        <Switch value={on} disabled={busy} onValueChange={onChange} accessibilityLabel={t('premium.adminPreview')}
          trackColor={{ true: N.sand, false: N.line }} {...switchThumb('#fff')} />
      </View>
    </View>
  );
}

function SandButton({ label, onPress, loading }: { label: string; onPress: () => void; loading?: boolean }) {
  const N = useShopColors();
  return (
    <Pressable onPress={onPress} disabled={loading} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: loading }}
      style={({ pressed }) => ({ minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl,
        backgroundColor: pressed ? N.btnPressed : N.btn, transform: [{ scale: pressed ? 0.985 : 1 }] })}>
      {loading ? <ActivityIndicator color={N.onBtn} /> : <Text style={{ color: N.onBtn, fontFamily: fonts.bodySemibold, fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>}
    </Pressable>
  );
}
